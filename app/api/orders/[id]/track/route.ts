import { NextResponse } from 'next/server';
import { trackOrder } from '@/lib/orders-api';
import { validatedSession } from '@/lib/session';

/** GET /api/orders/[id]/track → tracking (api-track-order). Tracking is a degradation, never a hard
 *  failure: on any upstream error we return empty tracking so the order detail still renders. */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized' }, { status: 401, headers: NO_STORE });
  const id = String(params.id ?? '').trim();
  try {
    const tracking = await trackOrder(session.token, id);
    return NextResponse.json({ ok: true, data: { tracking } }, { status: 200, headers: NO_STORE });
  } catch {
    return NextResponse.json({ ok: true, data: { tracking: { trackingUrl: null, shipment: null } } }, { status: 200, headers: NO_STORE });
  }
}
