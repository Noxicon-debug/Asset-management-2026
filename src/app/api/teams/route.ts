import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { teams, user } from '@/db/schema';
import { eq, like, and } from 'drizzle-orm';
import { getCurrentUser } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const currentUser = await getCurrentUser(request);
    if (!currentUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    // Single record by ID
    if (id) {
      if (!id || isNaN(parseInt(id))) {
        return NextResponse.json({ 
          error: 'Valid ID is required',
          code: 'INVALID_ID' 
        }, { status: 400 });
      }

      const result = await db.select({
        id: teams.id,
        name: teams.name,
        description: teams.description,
        createdBy: teams.createdBy,
        createdAt: teams.createdAt,
        updatedAt: teams.updatedAt,
        creator: {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
        }
      })
        .from(teams)
        .leftJoin(user, eq(teams.createdBy, user.id))
        .where(eq(teams.id, parseInt(id)))
        .limit(1);

      if (result.length === 0) {
        return NextResponse.json({ 
          error: 'Team not found',
          code: 'TEAM_NOT_FOUND' 
        }, { status: 404 });
      }

      return NextResponse.json(result[0]);
    }

    // List with pagination and search
    const limit = Math.min(parseInt(searchParams.get('limit') ?? '10'), 100);
    const offset = parseInt(searchParams.get('offset') ?? '0');
    const search = searchParams.get('search');

    let query = db.select({
      id: teams.id,
      name: teams.name,
      description: teams.description,
      createdBy: teams.createdBy,
      createdAt: teams.createdAt,
      updatedAt: teams.updatedAt,
      creator: {
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
      }
    })
      .from(teams)
      .leftJoin(user, eq(teams.createdBy, user.id));

    if (search) {
      query = query.where(like(teams.name, `%${search}%`));
    }

    const results = await query.limit(limit).offset(offset);

    return NextResponse.json(results);
  } catch (error) {
    console.error('GET error:', error);
    return NextResponse.json({ 
      error: 'Internal server error: ' + (error as Error).message 
    }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const currentUser = await getCurrentUser(request);
    if (!currentUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const body = await request.json();
    
    // Security check: reject if createdBy provided in body
    if ('createdBy' in body || 'created_by' in body) {
      return NextResponse.json({ 
        error: "Creator ID cannot be provided in request body",
        code: "CREATOR_ID_NOT_ALLOWED" 
      }, { status: 400 });
    }

    const { name, description } = body;

    // Validate required fields
    if (!name || typeof name !== 'string' || name.trim() === '') {
      return NextResponse.json({ 
        error: 'Name is required and must be a non-empty string',
        code: 'MISSING_NAME' 
      }, { status: 400 });
    }

    // Sanitize inputs
    const trimmedName = name.trim();
    const trimmedDescription = description ? description.trim() : null;

    // Insert new team
    const newTeam = await db.insert(teams)
      .values({
        name: trimmedName,
        description: trimmedDescription,
        createdBy: currentUser.id,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();

    return NextResponse.json(newTeam[0], { status: 201 });
  } catch (error) {
    console.error('POST error:', error);
    return NextResponse.json({ 
      error: 'Internal server error: ' + (error as Error).message 
    }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const currentUser = await getCurrentUser(request);
    if (!currentUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json({ 
        error: 'Valid ID is required',
        code: 'INVALID_ID' 
      }, { status: 400 });
    }

    const body = await request.json();

    // Security check: reject if createdBy provided in body
    if ('createdBy' in body || 'created_by' in body) {
      return NextResponse.json({ 
        error: "Creator ID cannot be provided in request body",
        code: "CREATOR_ID_NOT_ALLOWED" 
      }, { status: 400 });
    }

    // Check if team exists and belongs to current user
    const existingTeam = await db.select()
      .from(teams)
      .where(and(
        eq(teams.id, parseInt(id)),
        eq(teams.createdBy, currentUser.id)
      ))
      .limit(1);

    if (existingTeam.length === 0) {
      return NextResponse.json({ 
        error: 'Team not found or you do not have permission to update it',
        code: 'TEAM_NOT_FOUND' 
      }, { status: 404 });
    }

    const { name, description } = body;

    // Validate name if provided
    if (name !== undefined && (typeof name !== 'string' || name.trim() === '')) {
      return NextResponse.json({ 
        error: 'Name must be a non-empty string',
        code: 'INVALID_NAME' 
      }, { status: 400 });
    }

    // Prepare update object
    const updates: any = {
      updatedAt: new Date(),
    };

    if (name !== undefined) {
      updates.name = name.trim();
    }

    if (description !== undefined) {
      updates.description = description ? description.trim() : null;
    }

    // Update team
    const updatedTeam = await db.update(teams)
      .set(updates)
      .where(and(
        eq(teams.id, parseInt(id)),
        eq(teams.createdBy, currentUser.id)
      ))
      .returning();

    if (updatedTeam.length === 0) {
      return NextResponse.json({ 
        error: 'Team not found or you do not have permission to update it',
        code: 'TEAM_NOT_FOUND' 
      }, { status: 404 });
    }

    return NextResponse.json(updatedTeam[0]);
  } catch (error) {
    console.error('PUT error:', error);
    return NextResponse.json({ 
      error: 'Internal server error: ' + (error as Error).message 
    }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const currentUser = await getCurrentUser(request);
    if (!currentUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id || isNaN(parseInt(id))) {
      return NextResponse.json({ 
        error: 'Valid ID is required',
        code: 'INVALID_ID' 
      }, { status: 400 });
    }

    // Check if team exists and belongs to current user
    const existingTeam = await db.select()
      .from(teams)
      .where(and(
        eq(teams.id, parseInt(id)),
        eq(teams.createdBy, currentUser.id)
      ))
      .limit(1);

    if (existingTeam.length === 0) {
      return NextResponse.json({ 
        error: 'Team not found or you do not have permission to delete it',
        code: 'TEAM_NOT_FOUND' 
      }, { status: 404 });
    }

    // Delete team
    const deletedTeam = await db.delete(teams)
      .where(and(
        eq(teams.id, parseInt(id)),
        eq(teams.createdBy, currentUser.id)
      ))
      .returning();

    if (deletedTeam.length === 0) {
      return NextResponse.json({ 
        error: 'Team not found or you do not have permission to delete it',
        code: 'TEAM_NOT_FOUND' 
      }, { status: 404 });
    }

    return NextResponse.json({
      message: 'Team deleted successfully',
      team: deletedTeam[0]
    });
  } catch (error) {
    console.error('DELETE error:', error);
    return NextResponse.json({ 
      error: 'Internal server error: ' + (error as Error).message 
    }, { status: 500 });
  }
}