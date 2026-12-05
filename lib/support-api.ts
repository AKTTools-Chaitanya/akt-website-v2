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
