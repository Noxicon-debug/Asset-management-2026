import { NextRequest, NextResponse } from 'next/server';
import {
  isBookingScanError,
  resolveBookingScanCandidates,
  type BookingScanAction,
} from '@/lib/booking-scan';
import { requireAuthUser } from '@/lib/route-auth';

const parseAction = (value: string | null): BookingScanAction =>
  value === 'checkout' ? 'checkout' : 'checkin';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ barcode: string }> }
) {
  try {
    const authCheck = await requireAuthUser(request);
    if (!authCheck.ok) return authCheck.response;

    const { barcode } = await params;
    const action = parseAction(request.nextUrl.searchParams.get('action'));
    const result = await resolveBookingScanCandidates({ barcode, action });

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (isBookingScanError(error)) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('GET /api/bookings/scan/:barcode error:', error);
    return NextResponse.json(
      { error: 'Failed to resolve booking scan candidates' },
      { status: 500 }
    );
  }
}
