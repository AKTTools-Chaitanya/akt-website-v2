import { normaliseSavedGst, type GstDetails } from './gst-domain';

/**
 * Browser → BFF client for the saved GST profile (G1), kept out of the React component so it is
 * unit-tested without a DOM. It talks ONLY to the same-origin BFF (/api/account/gst), never to the
 * backend directly, and carries no identity — the httpOnly session cookie travels automatically and
 * the server resolves the owner from it.
 */

/** Fetch the signed-in customer's saved profile. `null` = none saved OR could not load (treated the
 *  same: GST is optional, so the customer can still type details and order). Never throws. */
export async function fetchSavedGst(fetchImpl: typeof fetch = fetch): Promise<GstDetails | null> {
  try {
    const res = await fetchImpl('/api/account/gst', { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; data?: unknown };
    if (!j.ok || j.data == null) return null;
    // data arrives already in domain shape {orgName,gstin}; re-normalise defensively.
    const d = j.data as { orgName?: unknown; gstin?: unknown };
    return normaliseSavedGst({ org_name: d.orgName, gst_number: d.gstin });
  } catch {
    return null;
  }
}

export type SaveGstOutcome =
  | { ok: true; message: string; saved: GstDetails }
  | { ok: false; message: string };

const GENERIC = 'Could not save your GST details. Please try again.';

/**
 * Save/update the profile. Resolves with the server's own message on refusal (not a throw) so a
 * rejected GSTIN stays out of the error path. The caller owns the single-flight latch so a double
 * press cannot fire two saves (see makeGstSaveFlight).
 */
export async function submitSaveGst(details: GstDetails, fetchImpl: typeof fetch = fetch): Promise<SaveGstOutcome> {
  let res: Response;
  let j: { ok?: boolean; message?: string; data?: GstDetails };
  try {
    res = await fetchImpl('/api/account/gst', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orgName: details.orgName, gstin: details.gstin }),
    });
    j = (await res.json().catch(() => ({}))) as typeof j;
  } catch {
    return { ok: false, message: GENERIC };
  }
  if (!res.ok || !j?.ok) {
    return { ok: false, message: typeof j?.message === 'string' && j.message ? j.message : GENERIC };
  }
  return { ok: true, message: j.message || 'GST details saved.', saved: j.data ?? details };
}

/**
 * A one-at-a-time latch for the save: a second call while one is in flight is dropped (returns
 * undefined), so a double-tap or re-render can never send two saves. One latch per checkout session.
 */
export function makeGstSaveFlight() {
  let inFlight = false;
  return {
    async run(fn: () => Promise<SaveGstOutcome>): Promise<SaveGstOutcome | undefined> {
      if (inFlight) return undefined;
      inFlight = true;
      try { return await fn(); } finally { inFlight = false; }
    },
  };
}
