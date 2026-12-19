/**
 * Saved GST profile (G1) — domain logic, ported 1:1 from the New App source of truth
 * (akt-nextgen-app `src/lib/gst.ts` + `src/api/domain/gst.ts` + `src/api/legacy/gst.ts`
 * @ release/akt-v53-five-workstreams 4f408f7). Pure + framework-free so it is unit-tested.
 *
 * The GSTIN pattern is DELIBERATELY identical to the New App's and to the backend's
 * `User.php::savegst_post()` structural check (AKT-GSTFMT) — a stricter client would reject a GSTIN
 * the backend would store, a looser one would promise a save the backend then refuses. If one
 * changes, change all three. This is a STRUCTURAL check only — never "verified with the GST portal".
 */

/** Saved GST invoice details, as the UI sees them. Wire shape is `org_name` / `gst_number`. */
export interface GstDetails {
  orgName: string;
  gstin: string;
}

/**
 * 2 digits state · 5 letters PAN entity · 4 digits PAN serial · 1 letter PAN check · 1 entity (1-9/A-Z)
 * · Z fixed · 1 checksum (0-9/A-Z).
 */
export const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const GSTIN_LENGTH = 15;

/** Uppercase and strip spaces — what we validate, send and display. */
export function normaliseGstin(raw: string): string {
  return (raw ?? '').replace(/\s+/g, '').toUpperCase();
}

export function isValidGstin(raw: string): boolean {
  return GSTIN_PATTERN.test(normaliseGstin(raw));
}

/** Message to show under the GSTIN field, or null. An empty value is NOT an error — GST is optional. */
export function gstinError(raw: string): string | null {
  const v = normaliseGstin(raw);
  if (v === '') return null;
  if (v.length !== GSTIN_LENGTH) return `GSTIN must be ${GSTIN_LENGTH} characters`;
  if (!GSTIN_PATTERN.test(v)) return 'Please check this GSTIN';
  return null;
}

export function orgNameError(raw: string): string | null {
  const v = (raw ?? '').trim();
  if (v === '') return null;
  if (v.length < 3) return 'Organisation name looks too short';
  return null;
}

/** Both fields are required TOGETHER or not at all — the backend stores them as one record. */
export function gstPairReady(org: string, gstin: string): boolean {
  return (org ?? '').trim() !== '' && isValidGstin(gstin) && orgNameError(org) === null;
}

/**
 * The GST invoice to attach to the price quote AND the order — the SINGLE gate both paths use, so
 * they can never disagree (AKT-GSTAPPLY). A valid (org + GSTIN) pair means GST is applied, whether or
 * not the checkout accordion happens to be open or collapsed; returns the normalised wire fields
 * (`gst_number` / `gst_company`), or null when no valid pair has been entered. Previously the two
 * paths keyed off whether the accordion was expanded, so collapsing it dropped the GSTIN from the
 * order even though the UI still showed "GST invoice added".
 */
export function gstPayload(org: string, gstin: string): { gst_number: string; gst_company: string } | null {
  if (!gstPairReady(org, gstin)) return null;
  return { gst_number: normaliseGstin(gstin), gst_company: (org ?? '').trim() };
}

/** The last four characters of a GSTIN, for the applied/saved summary (a GSTIN embeds a PAN). */
export function gstinTail(raw: string): string {
  const v = normaliseGstin(raw);
  return v.length <= 4 ? v : v.slice(-4);
}

/**
 * Normalise the backend `api-get-gst-details` payload (`{ org_name, gst_number } | null`) to the
 * domain shape. `null` means "nothing saved" — a SUCCESS, not a failure (most customers have none).
 * Mirrors legacyGst.get: trim org, upper+trim gstin, and collapse an all-empty record to null.
 */
export function normaliseSavedGst(raw: unknown): GstDetails | null {
  if (raw == null || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const orgName = typeof o.org_name === 'string' ? o.org_name.trim() : '';
  const gstin = typeof o.gst_number === 'string' ? o.gst_number.trim().toUpperCase() : '';
  if (orgName === '' && gstin === '') return null;
  return { orgName, gstin };
}

/** True when `a` and `b` are the same saved profile (used for the "Saved for next time" indicator). */
export function sameGst(a: GstDetails | null, b: GstDetails | null): boolean {
  if (!a || !b) return a === b;
  return a.orgName === b.orgName && normaliseGstin(a.gstin) === normaliseGstin(b.gstin);
}

/**
 * A stable key for a GST pair, used to tell "already saved this exact pair" from "changed". Trimmed
 * org + normalised GSTIN, so trailing spaces / case never read as a change.
 */
export function gstSaveMarker(org: string, gstin: string): string {
  return (org ?? '').trim() + '|' + normaliseGstin(gstin);
}

/**
 * The single source of truth for WHETHER to persist the GST profile (G1-1). Every trigger — a field
 * blur, enabling "Save for next time", or submitting checkout — asks this one predicate, so the three
 * paths can never disagree. A save is attempted only when: signed in, the customer wants a GST invoice
 * (`needGst`), the "remember" toggle is on, the pair is valid, AND it differs from what is already
 * saved (so an unchanged/prefilled pair is never re-sent and a saved profile is never blanked). The
 * actual duplicate-request guard is the caller's single-flight latch; this just decides intent.
 */
export function shouldAttemptGstSave(args: {
  signedIn: boolean;
  needGst: boolean;
  remember: boolean;
  org: string;
  gstin: string;
  lastSavedMarker: string;
}): boolean {
  const { signedIn, needGst, remember, org, gstin, lastSavedMarker } = args;
  if (!signedIn || !needGst || !remember) return false;
  if (!gstPairReady(org, gstin)) return false;
  return gstSaveMarker(org, gstin) !== lastSavedMarker;
}
