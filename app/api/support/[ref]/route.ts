import { NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { followUpSupport, reopenSupport, SupportUnavailableError } from '@/lib/support-api';
import { parse, supportMutationBody } from '@/lib/validate';

/**
 * POST /api/support/[ref] — act on one of the TOKEN OWNER's support requests:
 *   { action: 'follow-up', message }  → api-support-follow-up (append a message; no status change)
 *   { action: 'reopen',    message }  → api-support-reopen     (reopen an ended request + comment)
 *
 * Token-bound: the validated session token is forwarded and the browser NEVER sends identity — the
 * backend matches the ticket by the token's email, so neither call can reach another account's ticket.
 * The backend's own messages (e.g. WINDOW_PASSED, reopened=false) are surfaced verbatim so the UI
 * never fabricates an outcome. There is no per-ticket GET: the detail reads the inbox (GET /api/support)
 * by ref, and re-reads it after a successful mutation to pick up the new status/conversation.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function POST(req: Request, { params }: { params: { ref: string } }) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });

  const ref = decodeURIComponent(params.ref ?? '').trim();
  if (!ref) return NextResponse.json({ ok: false, code: 'invalid_input', message: 'Which request is this about?' }, { status: 422, headers: NO_STORE });

  const parsed = parse(supportMutationBody, await req.json().catch(() => ({})));
  if (!parsed.ok) return parsed.response;
  const { action, message } = parsed.value;

  try {
    if (action === 'reopen') {
      const r = await reopenSupport(session.token, { ref, message });
      if (!r.ok) return NextResponse.json({ ok: false, code: r.code ?? 'reopen_failed', message: r.message }, { status: 422, headers: NO_STORE });
      return NextResponse.json({ ok: true, data: { reopened: r.reopened, status: r.status } }, { headers: NO_STORE });
    }
    const r = await followUpSupport(session.token, { ref, message });
    if (!r.ok) return NextResponse.json({ ok: false, code: r.code ?? 'follow_up_failed', message: r.message }, { status: 422, headers: NO_STORE });
    return NextResponse.json({ ok: true, data: {} }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof SupportUnavailableError) return NextResponse.json({ ok: false, code: 'support_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[support mutate]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'support_unavailable', message: 'Your request could not be sent right now.' }, { status: 502, headers: NO_STORE });
  }
}
