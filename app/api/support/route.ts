import { NextRequest, NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { getSupportInbox, createSupport, SupportUnavailableError } from '@/lib/support-api';
import { parse, supportCreateFields } from '@/lib/validate';
import { MAX_PHOTOS, MAX_PHOTO_BYTES, validatePhoto } from '@/lib/support-domain';

/**
 * GET /api/support → the token owner's support inbox (api-support-requests): requests (up to 20 most
 * recent) + the server-owned categories + groups. Token-bound and server-scoped — the browser never
 * sends identity. The request detail reads from this same inbox by ref (no per-ticket endpoint).
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });
  try {
    const { requests, categories, groups } = await getSupportInbox(session.token);
    return NextResponse.json({ ok: true, data: { requests, categories, groups } }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof SupportUnavailableError) return NextResponse.json({ ok: false, code: 'support_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[support]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'support_unavailable', message: 'Support is temporarily unavailable.' }, { status: 502, headers: NO_STORE });
  }
}

/**
 * POST /api/support — raise a support request (api-customer-support). Accepts multipart/form-data:
 * text fields (category, subject, message, order_id?) + up to 3 image files (img0/img1/img2). The BFF
 * re-validates file count/size/type (defence in depth with the UI and the server), forwards the
 * validated session token (no identity in the body), and never logs file contents. The backend's own
 * validation message (e.g. ORDER_REQUIRED) is surfaced verbatim.
 */
export async function POST(req: NextRequest) {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in to raise a request.' }, { status: 401, headers: NO_STORE });

  let fd: FormData;
  try {
    fd = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, code: 'invalid_input', message: 'Could not read the form.' }, { status: 422, headers: NO_STORE });
  }

  const parsed = parse(supportCreateFields, {
    category: fd.get('category'),
    subject: fd.get('subject'),
    message: fd.get('message'),
    order_id: fd.get('order_id') ?? undefined,
  });
  if (!parsed.ok) return parsed.response;

  // Collect up to 3 image parts (img0/img1/img2); validate count/size/type before forwarding.
  const photos: File[] = [];
  for (let i = 0; i < MAX_PHOTOS; i++) {
    const v = fd.get(`img${i}`);
    if (v && typeof v === 'object' && 'arrayBuffer' in v) photos.push(v as File);
  }
  // Reject any extra image parts beyond the cap (e.g. img3).
  if (fd.get(`img${MAX_PHOTOS}`)) return NextResponse.json({ ok: false, code: 'too_many_photos', message: `You can attach up to ${MAX_PHOTOS} photos.` }, { status: 422, headers: NO_STORE });
  for (const f of photos) {
    const err = validatePhoto({ type: f.type, size: f.size });
    if (err) return NextResponse.json({ ok: false, code: 'invalid_photo', message: err }, { status: 422, headers: NO_STORE });
    if (f.size > MAX_PHOTO_BYTES) return NextResponse.json({ ok: false, code: 'invalid_photo', message: 'That photo is over 5 MB.' }, { status: 422, headers: NO_STORE });
  }

  try {
    const r = await createSupport(session.token, {
      subject: parsed.value.subject,
      message: parsed.value.message,
      category: parsed.value.category,
      orderId: parsed.value.order_id ?? null,
      photos,
    });
    if (!r.ok) {
      // Server-side validation (incl. ORDER_REQUIRED) → 422 with the server message verbatim.
      return NextResponse.json({ ok: false, code: r.code ?? 'support_create_failed', message: r.message }, { status: 422, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true, data: { reference: r.reference } }, { headers: NO_STORE });
  } catch (err) {
    if (err instanceof SupportUnavailableError) return NextResponse.json({ ok: false, code: 'support_unavailable', message: err.message }, { status: 502, headers: NO_STORE });
    console.error('[support POST]', err instanceof Error ? err.message : err);
    return NextResponse.json({ ok: false, code: 'support_unavailable', message: 'Your request could not be sent right now.' }, { status: 502, headers: NO_STORE });
  }
}
