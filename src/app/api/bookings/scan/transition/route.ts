import { NextRequest, NextResponse } from 'next/server';
import {
  applyBookingScanTransition,
  isBookingScanError,
  type BookingScanAction,
} from '@/lib/booking-scan';
import { requireAuthUser } from '@/lib/route-auth';

const parseAction = (value: unknown): BookingScanAction | null => {
  if (value === 'checkin' || value === 'checkout') return value;
  return null;
};

export async function POST(request: NextRequest) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const body = await request.json().catch(() => ({}));
    const action = parseAction(body?.action);
    const bookingId = Number(body?.bookingId);
    const barcode = typeof body?.barcode === 'string' ? body.barcode.trim() : null;

    if (!Number.isInteger(bookingId)) {
      return NextResponse.json({ error: 'bookingId must be a valid integer' }, { status: 400 });
    }
    if (!action) {
      return NextResponse.json(
        { error: 'action must be checkin or checkout' },
        { status: 400 }
      );
    }

    const payload = await applyBookingScanTransition({
      bookingId,
      action,
      actorUserId: authCheck.currentUser.id,
      barcode,
    });
    return NextResponse.json(payload, { status: 200 });
  } catch (error) {
    if (isBookingScanError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('POST /api/bookings/scan/transition error:', error);
    return NextResponse.json(
      { error: 'Failed to process booking scan transition' },
      { status: 500 }
    );
  }
}
