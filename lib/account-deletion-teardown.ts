/**
 * Account-deletion Phase 3 — the post-deletion completion lifecycle, as pure/injectable helpers so the
 * teardown and the completion-persistence are unit-tested without a DOM (V2's harness is node-only).
 *
 * These run ONLY after the backend has CONFIRMED a deletion (`api-confirm-account-deletion` →
 * `kind:'deleted'`, or a deletion already underway). They never decide whether a deletion happened —
 * the backend does — they only mirror a confirmed deletion into the local client.
 */

export interface DeletionTeardownIo {
  /** Invalidate the server-side + cookie session (the existing POST /api/auth/logout). */
  logout: () => unknown;
  /** Flip the cart back to the guest device cart (the existing cart `refresh`; sync or async). */
  refreshCart: () => unknown;
}

/**
 * Invalidate the local session after a confirmed deletion: clear the auth cookie + checkout identity
 * (server-side, via the logout route) FIRST, then flip the cart to guest. Order is fixed and each leg
 * is best-effort, so a failure in one never blocks the other or the completion screen. The backend has
 * already revoked the token, so even a failed client logout self-heals on the next validated read —
 * which is why an incomplete teardown can never leave a usable authenticated session.
 */
export async function runAccountDeletionTeardown(io: DeletionTeardownIo): Promise<void> {
  try { await io.logout(); } catch { /* token already revoked server-side; next validated read clears it */ }
  try { await io.refreshCart(); } catch { /* cart resync is best-effort; mode reconciles on next read */ }
}

/* -------------------------- completion marker (refresh / Back safety) -------------------------- */

/**
 * A short-lived, per-tab marker written ONLY after a confirmed deletion. It lets the completion screen
 * survive a refresh and guarantees a hard Back/Forward lands on the "account deleted" completion — never
 * on stale authenticated content or a misleading "sign in" prompt (req 6/7). It carries no identity,
 * only the deletion reference and when it was set.
 */
export const ACCOUNT_DELETED_KEY = 'akt_account_deleted';
export const ACCOUNT_DELETED_TTL_MS = 10 * 60 * 1000; // completion is only relevant briefly after deletion

export interface AccountDeletedMark { ref: string; at: number; }

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
function resolveStore(s: Store | null | undefined): Store | null {
  if (s !== undefined) return s; // tests inject a fake store (or null to force "no storage")
  try { return typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch { return null; }
}

export function markAccountDeleted(ref: string, now: number = Date.now(), store?: Store | null): void {
  try { resolveStore(store)?.setItem(ACCOUNT_DELETED_KEY, JSON.stringify({ ref, at: now })); } catch { /* storage unavailable */ }
}

/** The live completion marker, or null when absent/expired/malformed. A lapsed mark is pruned. */
export function readAccountDeleted(now: number = Date.now(), store?: Store | null): AccountDeletedMark | null {
  const st = resolveStore(store);
  try {
    const raw = st?.getItem(ACCOUNT_DELETED_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as Record<string, unknown>;
    const ref = typeof o.ref === 'string' ? o.ref : '';
    const at = Number(o.at);
    const age = now - at;
    if (!Number.isFinite(at) || age < 0 || age >= ACCOUNT_DELETED_TTL_MS) {
      try { st?.removeItem(ACCOUNT_DELETED_KEY); } catch { /* ignore */ }
      return null;
    }
    return { ref, at };
  } catch {
    return null;
  }
}

export function clearAccountDeleted(store?: Store | null): void {
  try { resolveStore(store)?.removeItem(ACCOUNT_DELETED_KEY); } catch { /* ignore */ }
}
