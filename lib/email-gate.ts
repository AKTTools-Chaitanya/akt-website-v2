/**
 * Email-gate resume (G3 Login L3) — mirrors the New App's AKT-EMAILRESUME.
 *
 * The defect this closes (reported by a real New-App customer, and present on the website too): a new
 * customer verifies an OTP, lands on the email step, closes the modal (or refreshes / taps Back), then
 * reopens sign-in — and the modal restarts from the phone step, sending a FRESH OTP every lap while the
 * verification the server is still holding is thrown away.
 *
 * Two facts make resume safe (both from the New App source of truth, services/auth.ts):
 *   - `api-verify-email-phone-otp` carries {phone, email, device_id} and NO code — the backend keeps a
 *     successful verify for 10 minutes (`app_email_step_otp_gate` = 1 on prod and staging).
 *   - So the client only needs to remember "mid email-gate for phone X since T" and, on reopen within
 *     the window, resume straight to the email step (which calls complete-email — never a new OTP).
 *
 * State is per-tab in sessionStorage; it survives a refresh and in-tab navigation. Pure helpers are
 * exported for unit testing without a DOM; the DOM wrappers inject the store + clock so they test too.
 */
export const EMAIL_GATE_MS = 10 * 60 * 1000;                         // the backend hold
export const EMAIL_GATE_MARGIN_MS = 30 * 1000;                       // stop resuming 30s early so we never race the server close
export const EMAIL_GATE_RESUMABLE_MS = EMAIL_GATE_MS - EMAIL_GATE_MARGIN_MS; // 9m30s
export const EMAIL_GATE_KEY = 'akt_email_gate';

export interface EmailGate {
  /** The 10-digit phone whose verify the server is holding. */
  phone: string;
  /** Epoch ms when the email step was reached. */
  at: number;
}

/** True while a saved gate is a valid 10-digit phone still inside the resumable window. Pure. */
export function emailGateResumable(gate: EmailGate | null, now: number): gate is EmailGate {
  if (!gate || !/^\d{10}$/.test(gate.phone)) return false;
  const age = now - gate.at;
  return age >= 0 && age < EMAIL_GATE_RESUMABLE_MS;
}

export function encodeEmailGate(phone: string, at: number): string {
  return JSON.stringify({ phone, at });
}

export function parseEmailGate(raw: string | null | undefined): EmailGate | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    const phone = typeof o.phone === 'string' ? o.phone : '';
    const at = Number(o.at);
    if (!/^\d{10}$/.test(phone) || !Number.isFinite(at)) return null;
    return { phone, at };
  } catch {
    return null;
  }
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
function defaultStore(): Store | null {
  try {
    return typeof window !== 'undefined' && window.sessionStorage ? window.sessionStorage : null;
  } catch {
    return null; // private mode / blocked storage
  }
}

/** Remember that the email step was reached for `phone` (called when verify-otp returns email_required). */
export function rememberEmailGate(phone: string, now: number = Date.now(), store: Store | null = defaultStore()): void {
  try { store?.setItem(EMAIL_GATE_KEY, encodeEmailGate(phone, now)); } catch { /* storage unavailable */ }
}

/** The gate to resume to, or null when none/expired. A lapsed gate is dropped so it never resurfaces. */
export function readResumableEmailGate(now: number = Date.now(), store: Store | null = defaultStore()): EmailGate | null {
  try {
    const gate = parseEmailGate(store?.getItem(EMAIL_GATE_KEY) ?? null);
    if (emailGateResumable(gate, now)) return gate;
    if (gate) store?.removeItem(EMAIL_GATE_KEY);
    return null;
  } catch {
    return null;
  }
}

/** Forget the gate (on successful sign-in, or when the customer deliberately changes number). */
export function clearEmailGate(store: Store | null = defaultStore()): void {
  try { store?.removeItem(EMAIL_GATE_KEY); } catch { /* ignore */ }
}
