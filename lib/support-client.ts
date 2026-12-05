import type { SupportComposerMode } from './support-domain';

/**
 * Client-side (browser → BFF) support mutation lifecycle, kept out of the React component so it can be
 * unit-tested without a DOM. It POSTs a follow-up or reopen to `/api/support/[ref]` and, on success,
 * re-reads the ticket through the injected `refresh`.
 *
 * Two rules that must not drift (both are tested):
 *  - The REFRESH is best-effort. A mutation that succeeded on the server but whose follow-up re-read
 *    then fails is still a SUCCESS — the message/reopen landed, and reporting failure would be the lie.
 *    The ticket simply shows stale until the next load.
 *  - The returned `kind` is the SERVER's: a reopen is only reported as 'reopened' when the server said
 *    `reopened:true`; `reopened:false` (the ticket was already live) reports 'sent'. No status is
 *    inferred locally.
 */
export type SupportMutationOutcome =
  | { ok: true; kind: 'sent' | 'reopened' }
  | { ok: false; error: string };

const GENERIC_ERROR = 'Your message could not be sent. Please try again.';

export async function submitSupportMutation(args: {
  ref: string;
  mode: Exclude<SupportComposerMode, 'closed'>;
  message: string;
  refresh: () => Promise<void>;
  fetchImpl?: typeof fetch;
}): Promise<SupportMutationOutcome> {
  const doFetch = args.fetchImpl ?? fetch;
  const action = args.mode === 'reopen' ? 'reopen' : 'follow-up';

  let res: Response;
  let json: { ok?: boolean; message?: string; data?: { reopened?: boolean } };
  try {
    res = await doFetch(`/api/support/${encodeURIComponent(args.ref)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, message: args.message }),
    });
    json = (await res.json().catch(() => ({}))) as typeof json;
  } catch {
    return { ok: false, error: GENERIC_ERROR };
  }

  if (!res.ok || !json?.ok) {
    // The server's own wording where it gave one (e.g. WINDOW_PASSED); the caller keeps the draft.
    return { ok: false, error: typeof json?.message === 'string' && json.message ? json.message : GENERIC_ERROR };
  }

  const kind: 'sent' | 'reopened' = args.mode === 'reopen' && json.data?.reopened === true ? 'reopened' : 'sent';
  // Best-effort re-read: a refresh failure must never turn a real success into a reported failure.
  try { await args.refresh(); } catch { /* keep the success; the ticket shows stale until the next load */ }
  return { ok: true, kind };
}
