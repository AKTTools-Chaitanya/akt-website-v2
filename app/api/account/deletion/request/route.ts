import { NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { requestAccountDeletion, DeletionUnavailableError } from '@/lib/account-deletion-api';

/**
 * POST /api/account/deletion/request (G3.7 Phase 1) — ask to delete the signed-in customer's account
 * (api-request-account-deletion). Token-bound: the validated session token is forwarded and the
 * browser NEVER sends identity; the backend owns the feature flag and every eligibility gate.
 *
 * Every MODELLED backend outcome (sent / already / blocked / unavailable / rate_limited) is a business
 * answer, not a failure, so it is returned as 200 `{ ok:true, data:<outcome> }` for the UI to render.
 * No session → 401 (normal signed-out behaviour). A transport fault or unmodelled response → 502.
 *
 * This phase issues the OTP only; it performs NO verification, deletion or session teardown.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST() {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });

  try {
    const result = await requestAccountDeletion(session.token);
    return NextResponse.json({ ok: true, data: result }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof DeletionUnavailableError) return NextResponse.json({ ok: false, code: 'deletion_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[account-deletion request]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'deletion_unavailable', message: 'Your request could not be sent right now.' }, { status: 502, headers: NO_STORE });
  }
}
