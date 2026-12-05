import { config } from './config';
import {
  normalizeAuthor, parseCanReopen,
  type SupportRequest, type SupportReply, type SupportCategory, type SupportGroup,
} from './support-domain';

/**
 * Server-side HELP & SUPPORT client over the shared New-App react-api (ported from the New App source
 * of truth, src/api/legacy/support.ts + services/support.ts @ 4f408f7). Phase 1 covers the READ side:
 * the inbox (requests + categories + groups) from `api-support-requests`. Create / follow-up / reopen
 * land in later phases.
 *
 * CONTRACT (verified from New-App source + a live staging read 2026-12-05):
 *   api-support-requests  POST (empty body) + raw token
 *     → {status, limit, requests[], categories[], groups[]}
 *   requests[]:  { ref, category, status, date, message, order, attachments[],
 *                  replies[{author, by, message, at}], can_reopen, reopen_count }
 *   categories[]: { code, label, type('enquiry'|'complaint'), order_required(0/1) }
 *   groups[]:     { title, subtitle, icon, codes[] }
 *
 * OWNERSHIP: token-bound and server-scoped — NO identity in the body (AKT-IDOR). The BFF forwards only
 * the validated session token; the server matches tickets by the token's email. Categories/groups are
 * ALWAYS read from the server, never hardcoded.
 */

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(str(v));
  return Number.isFinite(n) ? n : 0;
};

export class SupportUnavailableError extends Error {
  constructor(message = 'Support is temporarily unavailable.') {
    super(message);
    this.name = 'SupportUnavailableError';
  }
}

async function call(
  path: string,
  body: Record<string, string | number | undefined>,
  opts: { token?: string; auth?: boolean } = {},
): Promise<{ status: boolean; message: string; raw: Record<string, unknown> }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded' };
  if (opts.auth !== false && opts.token) headers.Authorization = opts.token; // RAW — no "Bearer"
  const form = new URLSearchParams();
  for (const [k, v] of Object.entries(body)) if (v !== undefined && v !== '') form.append(k, String(v));
  let json: { status?: unknown; message?: unknown };
  try {
    const res = await fetch(`${config.apiBase}/${path}`, { method: 'POST', headers, body: form.toString(), cache: 'no-store' });
    json = await res.json();
  } catch (err) {
    console.error(`[support-api] ${path} → fetch failed:`, err instanceof Error ? err.message : err);
    throw new SupportUnavailableError();
  }
  const message = typeof json?.message === 'string' ? json.message : '';
  const raw = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  return { status: json?.status === true, message, raw };
}

/* --------------------------------- adapters (raw → UI model) --------------------------------- */

export function toReply(r: Record<string, unknown>): SupportReply {
  return {
    author: normalizeAuthor(r.author),
    by: str(r.by),
    message: str(r.message),
    date: str(r.at ?? r.date),
  };
}

export function toRequest(r: Record<string, unknown>): SupportRequest {
  const replies = Array.isArray(r.replies) ? (r.replies as Record<string, unknown>[]) : [];
  const attachments = Array.isArray(r.attachments) ? (r.attachments as unknown[]).map(str).filter(Boolean) : [];
  return {
    ref: str(r.ref),
    category: str(r.category),
    status: str(r.status),
    date: str(r.date),
    message: str(r.message),
    orderId: str(r.order) ? str(r.order) : null,
    attachments,
    replies: replies.map(toReply),
    canReopen: parseCanReopen(r.can_reopen),
    reopenCount: num(r.reopen_count),
  };
}

export function toCategory(c: Record<string, unknown>): SupportCategory {
  return {
    code: str(c.code),
    label: str(c.label),
    complaint: str(c.type) === 'complaint',
    orderRequired: num(c.order_required) === 1,
  };
}

export function toGroup(g: Record<string, unknown>): SupportGroup {
  return {
    title: str(g.title),
    subtitle: str(g.subtitle),
    icon: str(g.icon),
    codes: Array.isArray(g.codes) ? (g.codes as unknown[]).map(str).filter(Boolean) : [],
  };
}

export interface SupportInbox {
  requests: SupportRequest[];
  categories: SupportCategory[];
  groups: SupportGroup[];
}

/**
 * api-support-requests — the token owner's support inbox (up to 20 most recent, no paging) plus the
 * server-owned category + group catalogue. A `status:false` answer is treated as empty (never hardcode
 * a fallback catalogue); a network failure throws.
 */
export async function getSupportInbox(token: string): Promise<SupportInbox> {
  const r = await call('api-support-requests', {}, { token });
  if (!r.status) return { requests: [], categories: [], groups: [] };
  const requests = Array.isArray(r.raw.requests) ? (r.raw.requests as Record<string, unknown>[]) : [];
  const categories = Array.isArray(r.raw.categories) ? (r.raw.categories as Record<string, unknown>[]) : [];
  const groups = Array.isArray(r.raw.groups) ? (r.raw.groups as Record<string, unknown>[]) : [];
  return {
    requests: requests.map(toRequest),
    categories: categories.map(toCategory),
    groups: groups.map(toGroup),
  };
}

/* ============================= create (api-customer-support) ============================= */

export interface CreateSupportInput {
  subject: string;             // the issue LABEL (server requires a subject; never a user-typed field)
  message: string;
  category: string;            // category CODE
  orderId?: string | null;     // only sent when set
  photos?: File[];             // ≤3 images, ≤5 MB each — sent as img0/img1/img2 (multipart)
}
export type CreateSupportResult =
  | { ok: true; reference: string }
  | { ok: false; code?: string; message: string };

/**
 * api-customer-support — raise a ticket. Token-bound; the body carries ONLY subject/message/category
 * (+ order_id when set) and the photos — NEVER name/email/mobile/user_id (server derives identity from
 * the token). Multipart with `img0/img1/img2` (filenames preserved) when photos are present, else
 * urlencoded (matching the New App). The server independently re-validates images and ownership; its
 * message (e.g. ORDER_REQUIRED) is surfaced verbatim so the UI can show it and NOT fabricate success.
 */
export async function createSupport(token: string, input: CreateSupportInput): Promise<CreateSupportResult> {
  if (config.readOnly) {
    throw new Error('[read-only guard] Blocked wallet/support write "api-customer-support" — API_READ_ONLY is on. Point at staging.');
  }
  const photos = (input.photos ?? []).slice(0, 3);
  const fields: Record<string, string> = {
    subject: input.subject,
    message: input.message,
    category: input.category,
    ...(input.orderId ? { order_id: input.orderId } : {}),
  };

  const headers: Record<string, string> = { Authorization: token }; // RAW token; no identity in the body
  let body: BodyInit;
  if (photos.length > 0) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    photos.forEach((f, i) => fd.append(`img${i}`, f, f.name || `photo-${i}.jpg`)); // filename required or PHP drops it
    body = fd; // do NOT set Content-Type — fetch sets the multipart boundary
  } else {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    const form = new URLSearchParams();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    body = form.toString();
  }

  let json: Record<string, unknown>;
  try {
    const res = await fetch(`${config.apiBase}/api-customer-support`, { method: 'POST', headers, body, cache: 'no-store' });
    json = (await res.json()) as Record<string, unknown>;
  } catch (err) {
    console.error('[support-api] api-customer-support → fetch failed:', err instanceof Error ? err.message : err);
    throw new SupportUnavailableError();
  }
  if (json?.status === true) {
    const reference = str((json.reference ?? (json.data as Record<string, unknown> | undefined)?.reference));
    return { ok: true, reference };
  }
  const message = str(json?.message) || 'Your request could not be sent. Please try again.';
  const code = str(json?.code) || undefined;
  return { ok: false, code, message };
}

/* ===================== follow-up & reopen (api-support-follow-up / api-support-reopen) ===================== */

export type SupportMutationResult =
  | { ok: true }
  | { ok: false; code?: string; message: string };

/**
 * api-support-follow-up — add a follow-up message to a ticket the TOKEN OWNER already raised. Writes
 * akt_ticket_reply_tbl only: it creates no ticket, changes no status and sends no mail. The server
 * scopes it to the token's email, so it can never reach another account's ticket. Body carries only
 * ref + message (no identity). The server's own wording is surfaced verbatim.
 */
export async function followUpSupport(token: string, input: { ref: string; message: string }): Promise<SupportMutationResult> {
  if (config.readOnly) {
    throw new Error('[read-only guard] Blocked support write "api-support-follow-up" — API_READ_ONLY is on. Point at staging.');
  }
  const r = await call('api-support-follow-up', { ref: input.ref, message: input.message }, { token, auth: true });
  if (r.status) return { ok: true };
  return { ok: false, code: str(r.raw.code) || undefined, message: r.message || 'Your message could not be sent. Please try again.' };
}

export type ReopenSupportResult =
  | { ok: true; reopened: boolean; status: string }
  | { ok: false; code?: string; message: string };

/**
 * api-support-reopen — reopen an ENDED request and file the customer's comment, in one call. On success
 * `data.reopened` is false when the ticket turned out to be live already (a stale screen, not an error),
 * and `data.wf_status` is the new workflow status. WINDOW_PASSED is surfaced as its own code so the UI
 * can point the customer at a new request. Token-bound (the server matches by the token's email); the
 * body carries only ref + message. The server's wording is surfaced verbatim.
 */
export async function reopenSupport(token: string, input: { ref: string; message: string }): Promise<ReopenSupportResult> {
  if (config.readOnly) {
    throw new Error('[read-only guard] Blocked support write "api-support-reopen" — API_READ_ONLY is on. Point at staging.');
  }
  const r = await call('api-support-reopen', { ref: input.ref, message: input.message }, { token, auth: true });
  if (r.status) {
    const data = (r.raw.data && typeof r.raw.data === 'object' ? r.raw.data : {}) as Record<string, unknown>;
    return { ok: true, reopened: data.reopened === true, status: str(data.wf_status) };
  }
  return { ok: false, code: str(r.raw.code) || undefined, message: r.message || 'This request could not be reopened. Please try again.' };
}
