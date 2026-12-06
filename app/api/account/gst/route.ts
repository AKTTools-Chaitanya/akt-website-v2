import { NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { getSavedGst, saveGst, GstUnavailableError } from '@/lib/gst-api';
import { gstPairReady, normaliseGstin, type GstDetails } from '@/lib/gst-domain';

/**
 * Saved GST profile BFF (G1).
 *   GET  /api/account/gst  -> { ok, data: {orgName,gstin} | null }   the token owner's saved profile
 *   POST /api/account/gst  { orgName, gstin } -> { ok, message }      save/update the profile
 *
 * Identity comes ONLY from the httpOnly session cookie resolved by `validatedSession` and forwarded
 * as the raw token (AKT-IDOR: the backend scopes to the token, no user id is sent or trusted). A
 * browser-supplied customer id is never accepted as authority — there is no id field on the wire.
 * Mutations are same-origin-guarded by middleware.ts. No GST business logic is duplicated here; the
 * structural pair check only mirrors the client so an obviously-empty/invalid save never reaches the
 * backend (and can never blank an existing saved profile).
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });
  // getSavedGst never throws — null covers both "nothing saved" and "could not load".
  const data = await getSavedGst(session.token);
  return NextResponse.json({ ok: true, data }, { headers: NO_STORE });
}

export async function POST(req: Request) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });

  let body: { orgName?: unknown; gstin?: unknown };
  try { body = await req.json(); } catch { body = {}; }
  const orgName = typeof body.orgName === 'string' ? body.orgName.trim() : '';
  const gstin = typeof body.gstin === 'string' ? normaliseGstin(body.gstin) : '';

  // Never overwrite a saved profile with empty/invalid values: refuse a half-filled or malformed pair
  // before it reaches the backend. (The backend applies the same structural check as a backstop.)
  if (!gstPairReady(orgName, gstin)) {
    return NextResponse.json({ ok: false, code: 'invalid', message: 'Enter a business name and a valid 15-character GSTIN.' }, { status: 400, headers: NO_STORE });
  }

  const details: GstDetails = { orgName, gstin };
  try {
    const r = await saveGst(session.token, details);
    if (!r.ok) return NextResponse.json({ ok: false, code: 'rejected', message: r.message }, { status: 422, headers: NO_STORE });
    return NextResponse.json({ ok: true, data: details, message: r.message }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof GstUnavailableError) return NextResponse.json({ ok: false, code: 'gst_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[account/gst] POST', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'gst_unavailable', message: 'Could not save your GST details right now.' }, { status: 502, headers: NO_STORE });
  }
}
