/**
 * Help & Support domain logic — ported from the New App source of truth
 * (src/features/support/parts.tsx + src/api/services/support.ts @ release/akt-v53-five-workstreams
 * 4f408f7). Pure + framework-free so it is unit-tested. NO support rule is invented, and the category/
 * group lists are NEVER hardcoded here — they are always read from the server (api-support-requests).
 *
 * Phase 1 (read side) uses: the request/reply/category/group shapes + adapters, the status TONE map,
 * and the reply-author normalisation. Create validation (Phase 2) and reopen eligibility (Phase 3)
 * live in their own phases, but `canReopen`/`reopenCount` are parsed here so the data is correct.
 */

/** The ledger of server-sent status LABELS (the app renders `status` verbatim — it never infers it). */
export type SupportTone = 'success' | 'neutral' | 'warning' | 'primary';

/**
 * Tone for a server status string (New App `statusTone`): Resolved → green, Closed → neutral,
 * "in progress"/"in review" → amber, everything else (Open, Reopened, …) → brand. Case-insensitive.
 */
export function statusTone(status: string): SupportTone {
  const s = (status ?? '').trim().toLowerCase();
  if (s === 'resolved') return 'success';
  if (s === 'closed') return 'neutral';
  if (s === 'in progress' || s === 'in review') return 'warning';
  return 'primary';
}

/** Tailwind classes per tone — same tokens as the order/wallet status badges. */
export const SUPPORT_TONE_CLASS: Record<SupportTone, string> = {
  success: 'bg-success-soft text-success',
  warning: 'bg-signal-soft text-signal',
  neutral: 'bg-surface-strong text-ink-soft',
  primary: 'bg-brand-50 text-brand',
};

/** A reply is ended-status aware (Phase 3), but author normalisation is needed to render the thread. */
export type SupportAuthor = 'customer' | 'agent';
export interface SupportReply {
  author: SupportAuthor; // anything not 'customer' normalises to 'agent'
  by: string;            // display name (agent/team name); '' for customer
  message: string;
  date: string;
}

export interface SupportRequest {
  ref: string;
  category: string;        // category LABEL (server)
  status: string;          // server label, rendered verbatim
  date: string;
  message: string;
  orderId: string | null;
  attachments: string[];   // absolute asset URLs
  replies: SupportReply[]; // oldest-first (server order preserved)
  canReopen: boolean;
  reopenCount: number;
}

/** Category (from the inbox response) — used by the Phase-2 wizard; carried through now, not rendered. */
export interface SupportCategory {
  code: string;
  label: string;
  complaint: boolean;    // type === 'complaint'
  orderRequired: boolean; // order_required === 1
}
export interface SupportGroup {
  title: string;
  subtitle: string;
  icon: string;
  codes: string[];
}

/** Ended = closed | resolved (used by the Phase-3 composer; exported now for completeness). */
export function isEndedStatus(status: string): boolean {
  const s = (status ?? '').trim().toLowerCase();
  return s === 'closed' || s === 'resolved';
}

/**
 * STRICT can_reopen parse (New App): only true|1|'1'|'true' is permission; a string "false" must NOT
 * read as true (so `z.coerce.boolean` is wrong). Defaults false so an un-patched server offers no reopen.
 */
export function parseCanReopen(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true';
}

/** Normalise a raw reply author: only 'customer' stays customer; everything else is an agent/team reply. */
export function normalizeAuthor(raw: unknown): SupportAuthor {
  return String(raw ?? '').trim().toLowerCase() === 'customer' ? 'customer' : 'agent';
}
