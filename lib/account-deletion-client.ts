import type { DeletionConfirmResult } from './account-deletion-domain';

/**
 * Browser → BFF confirm lifecycle for account deletion (G3.7 Phase 2), kept out of the React component
 * so it is unit-tested without a DOM. POSTs `deletion_ref` + `otp` to /api/account/deletion/confirm
 * and returns the modelled outcome (deleted / blocked / bad_code / restart) or a transport error.
 *
 * It performs the call EXACTLY ONCE — there is no retry here. A successful `deleted` must never be
 * re-sent (the backend revokes access inside the call and is idempotent on the ref, but the client
 * still must not fire again on a refresh/remount/navigation). The caller owns the single-flight latch.
 */
export type ConfirmOutcome = DeletionConfirmResult | { kind: 'error'; message: string };

const GENERIC = 'Your request could not be completed right now. Please try again.';

export async function submitConfirmDeletion(args: {
  ref: string;
  otp: string;
  fetchImpl?: typeof fetch;
}): Promise<ConfirmOutcome> {
  const doFetch = args.fetchImpl ?? fetch;
  let res: Response;
  let json: { ok?: boolean; message?: string; data?: DeletionConfirmResult };
  try {
    res = await doFetch('/api/account/deletion/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deletion_ref: args.ref, otp: args.otp }), // only ref + otp; never the typed word
    });
    json = (await res.json().catch(() => ({}))) as typeof json;
  } catch {
    return { kind: 'error', message: GENERIC };
  }
  if (!res.ok || !json?.ok || !json.data) {
    return { kind: 'error', message: typeof json?.message === 'string' && json.message ? json.message : GENERIC };
  }
  return json.data; // deleted | blocked | bad_code | restart
}
