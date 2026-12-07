import { NextRequest, NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { confirmAccountDeletion, DeletionUnavailableError } from '@/lib/account-deletion-api';
import { parse, accountDeletionConfirmBody } from '@/lib/validate';
import { setAuthNotice } from '@/lib/auth';

/**
 * POST /api/account/deletion/confirm (G3.7 Phase 2) — verify the OTP for a prior deletion request and,
 * on success, let the backend revoke access + start the purge (api-confirm-account-deletion).
 *
 * Token-bound: the validated session token is forwarded; the body carries ONLY `deletion_ref` + `otp`
 * (the typed "DELETE" safeguard is client-only and is NEVER accepted here; identity is derived from the
 * token server-side). Every MODELLED outcome (deleted / blocked / bad_code / restart) is a business
 * answer → 200 `{ ok:true, data:<outcome> }`. No session → 401. Transport/unmodelled fault → 502.
 *
 * Same-origin/CSRF is enforced by middleware for all /api mutating methods. This route performs the
 * verification only; the completion screen + session teardown belong to Phase 3.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(req: NextRequest) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });

  const parsed = parse(accountDeletionConfirmBody, await req.json().catch(() => ({})));
  if (!parsed.ok) return parsed.response;

  try {
    const result = await confirmAccountDeletion(session.token, { ref: parsed.value.deletion_ref, otp: parsed.value.otp });
    // L3: the ONLY place a genuine, backend-confirmed deletion is known server-side. Raise the one-shot
    // 'deleted' login notice so the next sign-in explains the account is gone (the completion screen +
    // the client-driven logout teardown are unchanged). Never set for bad_code / blocked / restart, nor
    // on a transport/unmodelled fault (that throws below and never reaches here) — so an OTP failure,
    // eligibility block, incomplete deletion or network error can never produce the deleted notice.
    if (result.kind === 'deleted') setAuthNotice('deleted');
    return NextResponse.json({ ok: true, data: result }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof DeletionUnavailableError) return NextResponse.json({ ok: false, code: 'deletion_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[account-deletion confirm]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'deletion_unavailable', message: 'Your request could not be completed right now.' }, { status: 502, headers: NO_STORE });
  }
}
