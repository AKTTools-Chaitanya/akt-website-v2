import { config } from './config';
import { normaliseSavedGst, type GstDetails } from './gst-domain';

/**
 * Server-side client for the saved GST profile, over the EXISTING shared New-App react-api. BFF routes
 * call these; they never build the requests themselves. Mirrors the New App contract
 * (akt-nextgen-app `src/api/legacy/gst.ts` @ 4f408f7):
 *
 *   api-get-gst-details   POST [auth]  {}                        -> { status, data: {org_name,gst_number}|null }
 *   api-save-gst-details  POST [auth]  { org_name, gst_number }  -> { status, message }
 *
 * Two load-bearing rules, identical to the New App:
 *  - "Nothing saved" is a SUCCESS: the server answers status:true, data:null. `getSavedGst` reads
 *    `data` itself and NEVER throws for absence — a missing profile is the common case.
 *  - The server decides WHOSE details these are, from the raw token alone (AKT-IDOR). No user id is
 *    sent; sending one would be ignored. There is nothing here to get wrong about identity.
 *
 * Token is forwarded RAW in the Authorization header (no Bearer) — the single contract used across
 * this codebase (see lib/auth-api.ts).
 */

export class GstUnavailableError extends Error {
  constructor(message = 'GST details are temporarily unavailable.') {
    super(message);
    this.name = 'GstUnavailableError';
  }
}

type RawJson = Record<string, unknown> & { status?: boolean; data?: unknown; message?: unknown };

async function post(path: string, body: Record<string, string>, token: string): Promise<RawJson | { __networkError: true }> {
  if (config.readOnly) {
    throw new Error(`[read-only guard] Blocked GST write "${path}" — API_READ_ONLY is on. Point at staging.`);
  }
  const form = new URLSearchParams();
  for (const [k, v] of Object.entries(body)) if (v !== undefined) form.append(k, v);
  try {
    const res = await fetch(`${config.apiBase}/${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Authorization: token, // RAW token — matched verbatim by the backend. Never "Bearer".
      },
      body: form.toString(),
      cache: 'no-store',
    });
    const j = (await res.json().catch(() => ({}))) as RawJson;
    return j && typeof j === 'object' ? j : {};
  } catch {
    return { __networkError: true };
  }
}

const isNetErr = (j: RawJson | { __networkError: true }): j is { __networkError: true } =>
  (j as { __networkError?: true }).__networkError === true;

/**
 * api-get-gst-details — the token owner's saved GST profile, or null when none is saved. Returns
 * null (never throws) for absence AND for a transport/parse fault: GST is optional, so a customer who
 * cannot load it should still be able to type details and order. The caller treats both the same.
 */
export async function getSavedGst(token: string): Promise<GstDetails | null> {
  const j = await post('api-get-gst-details', {}, token);
  if (isNetErr(j)) return null;
  if (j.status !== true) return null;
  return normaliseSavedGst(j.data);
}

export type SaveGstResult = { ok: true; message: string } | { ok: false; message: string };

/**
 * api-save-gst-details — persists the profile for the token owner. Returns the server's own message
 * verbatim (e.g. a rejected GSTIN or "All fields are required.") so the UI shows what the server
 * actually said; `ok:false` keeps a refused save out of the error/throw path. A transport fault
 * throws GstUnavailableError so the BFF can report a fault distinctly.
 */
export async function saveGst(token: string, details: GstDetails): Promise<SaveGstResult> {
  const j = await post('api-save-gst-details', { org_name: details.orgName, gst_number: details.gstin }, token);
  if (isNetErr(j)) throw new GstUnavailableError();
  const message = typeof j.message === 'string' && j.message !== '' ? j.message : '';
  if (j.status === true) return { ok: true, message: message || 'GST details saved.' };
  return { ok: false, message: message || 'Could not save your GST details. Please try again.' };
}
