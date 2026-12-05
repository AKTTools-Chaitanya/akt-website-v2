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

/* ============================= Phase 2 — Get Support (create) ============================= */

/**
 * Client-side group suppression (New App CategoryScreen): two groups are hidden from the start-point
 * list (handled by the team directly, still reachable via Other Support). Matched on a normalised title
 * and FAILS OPEN — a rename in admin brings them back. The group/category lists themselves are ALWAYS
 * from the server; this only hides two entries from the picker.
 */
export const HIDDEN_GROUPS = ['return & replacement', 'refund & wallet'];
export function normaliseGroupTitle(s: string): string {
  return (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}
export function visibleGroups<T extends { title: string }>(groups: T[]): T[] {
  return groups.filter((g) => !HIDDEN_GROUPS.includes(normaliseGroupTitle(g.title)));
}

/* ----- photos: up to 3, ≤5 MB each, images only (server re-validates independently) ----- */
export const MAX_PHOTOS = 3;
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPE = /^image\/(png|jpe?g|gif|webp)$/i;

/** Validate one selected photo (type + size). Returns an error message, or null when acceptable. */
export function validatePhoto(file: { type?: string; size?: number }): string | null {
  if (!IMAGE_TYPE.test(String(file.type ?? ''))) return 'Please choose an image (PNG, JPG, GIF or WebP).';
  if ((file.size ?? 0) > MAX_PHOTO_BYTES) return 'That photo is over 5 MB. Please choose a smaller one.';
  return null;
}

/* ----- form validation (New App SupportFormScreen): message required; order required per category ----- */
export interface SupportFormState { message: string; orderId: string | null }
export interface SupportFormErrors { ready: boolean; messageError: string | null; orderError: string | null }

/**
 * Validate the support form against the chosen category. `orderRequired` comes from the category's own
 * server flag (never a hardcoded code list). No subject/identity is collected — subject is the issue
 * label at submit time; identity is derived server-side from the token.
 */
export function validateSupportForm(
  category: SupportCategory | null,
  state: SupportFormState,
  touched: boolean,
): SupportFormErrors {
  const needsOrder = !!category?.orderRequired;
  const hasMessage = state.message.trim() !== '';
  const hasOrder = !!state.orderId;
  return {
    ready: !!category && hasMessage && (!needsOrder || hasOrder),
    messageError: touched && !hasMessage ? 'Tell us what happened.' : null,
    orderError: touched && needsOrder && !hasOrder ? 'Pick the order this is about.' : null,
  };
}

/* ----- single-flight latch: block a double-submit from raising two tickets ----- */
export interface SingleFlight { readonly busy: boolean; run<T>(fn: () => Promise<T>): Promise<T | undefined> }
export function makeSingleFlight(): SingleFlight {
  let busy = false;
  return {
    get busy() { return busy; },
    async run<T>(fn: () => Promise<T>): Promise<T | undefined> {
      if (busy) return undefined;
      busy = true;
      try { return await fn(); } finally { busy = false; }
    },
  };
}

/* ============================= Phase 3 — follow-up & reopen ============================= */

/** Server cap on a follow-up / reopen message (api-support-follow-up / api-support-reopen enforce it). */
export const MAX_SUPPORT_MESSAGE = 2000;

/**
 * Which composer a request detail should offer (New App RequestDetailScreen):
 *  - 'reopen'   — an ENDED request the SERVER says can still be reopened (its 14-day window is open).
 *  - 'closed'   — an ENDED request that can NOT be reopened: offer NO composer, just an honest dead-end
 *                 (a message on an ended ticket lands in no caller's worklist, so a button would lie).
 *  - 'followup' — anything still live (Open, In progress, In review, Reopened, …): add a message to it.
 *
 * Reopen is DOUBLY guarded: it needs BOTH `isEndedStatus(status)` AND the server's strict `canReopen`.
 * "In review" is NOT an ended status, so a reopen is never offered there even if the backend (wrongly)
 * returns can_reopen=true — the Lead still holds the ticket and the customer must not fight the review.
 * Eligibility is never inferred from status alone; the server stays authoritative.
 */
export type SupportComposerMode = 'reopen' | 'followup' | 'closed';
export function supportComposerMode(status: string, canReopen: boolean): SupportComposerMode {
  if (isEndedStatus(status)) return canReopen ? 'reopen' : 'closed';
  return 'followup';
}

/** Validate a composer message. `ready` gates Send; `error` surfaces only once the box has content. */
export interface ComposerValidation { ready: boolean; error: string | null }
export function validateComposerMessage(message: string): ComposerValidation {
  const trimmed = (message ?? '').trim();
  if (trimmed.length === 0) return { ready: false, error: null };
  if (trimmed.length > MAX_SUPPORT_MESSAGE) return { ready: false, error: 'Please keep your message under 2000 characters.' };
  return { ready: true, error: null };
}
