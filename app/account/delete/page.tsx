'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';
import { formatINR } from '@/lib/price';
import { makeSingleFlight } from '@/lib/support-domain';
import { SetMobileTitle } from '@/lib/mobile-header';
import {
  deletionBlockedTitle, isTypedConfirmationValid, DELETE_WORD,
  type DeletionRequestResult, type DeletionConfirmResult,
} from '@/lib/account-deletion-domain';
import { submitConfirmDeletion } from '@/lib/account-deletion-client';
import { runAccountDeletionTeardown, markAccountDeleted, readAccountDeleted } from '@/lib/account-deletion-teardown';
import { useRevalidateOnRestore } from '@/lib/useRevalidateOnRestore';

/**
 * Delete account — G3.7 Phase 1 + 2 + 3. Mirrors the New App DeleteAccountScreen:
 *   explain → (blocked | otp → confirm) → done
 * Phase 3 adds the completion lifecycle: on a confirmed deletion (or one already underway) the session
 * is torn down locally — the website auth cookie is cleared and the cart flips back to the guest device
 * cart — and a completion screen is shown. The confirm fires only on an explicit Delete press, never on
 * mount; a success is never re-sent; the dead token is never reused. Once the account is gone the
 * completion screen is frozen — a revoked session re-gates to guest on refresh/navigation and is never
 * mistaken for an ordinary login failure.
 *
 * Eligibility, OTP validity and revocation are ALL backend-decided; this screen only renders the answer.
 */
type Load = 'loading' | 'guest' | 'ready';
type View = 'explain' | 'blocked' | 'otp' | 'confirm' | 'done';

const RETAINED = 'orders, invoices, GST records and payment history';

export default function DeleteAccountPage() {
  const { mode, ready, refresh } = useCart();
  const { openLogin } = useAuthModal();
  const router = useRouter();

  const [load, setLoad] = useState<Load>('loading');
  const [view, setView] = useState<View>('explain');

  // request side
  const [requesting, setRequesting] = useState(false);
  const reqInFlight = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);   // unavailable / rate_limited / restart — a plain answer
  const [error, setError] = useState<string | null>(null);     // transport / unexpected — recoverable
  const [blocked, setBlocked] = useState<Extract<DeletionRequestResult, { kind: 'blocked' }> | null>(null);

  // otp / confirm side
  const [ref, setRef] = useState('');
  const [masked, setMasked] = useState('');
  const [expiresIn, setExpiresIn] = useState(0);
  const [otp, setOtp] = useState('');
  const [typed, setTyped] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);   // bad_code (retry in place)
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const confirmFlight = useRef(makeSingleFlight()).current;       // synchronous single-flight (unit-tested)
  const [deletedRef, setDeletedRef] = useState('');
  const [completed, setCompleted] = useState(false);             // the account is gone — freeze the screen
  const toreDown = useRef(false);                                 // run the local teardown exactly once

  // Once the account is gone, the completion screen stays put: don't re-gate when the cart flips to
  // guest (which the teardown itself causes) or on any later mode change.
  // Gate on the LIVE server session, not the cart's `mode` (which can freeze at 'guest' after a sign-in
  // on another screen and wrongly show the sign-in prompt on this sensitive screen). `mode` stays a dep
  // so a login/logout re-checks immediately.
  useEffect(() => {
    if (!ready || completed) return;
    let alive = true;
    fetch('/api/auth/session', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => { if (alive) setLoad(j?.authenticated ? 'ready' : 'guest'); })
      .catch(() => { if (alive) setLoad('guest'); });
    return () => { alive = false; };
  }, [ready, mode, completed]);

  // Local session teardown after a confirmed / already-underway deletion. The backend has already
  // revoked access; mirror it here — clear the website auth cookie and flip the cart to the guest
  // device cart — exactly once, then show completion. Best-effort, non-reentrant; the dead token is
  // never reused and the request is never retried.
  const completeDeletion = useCallback(async (finalRef: string) => {
    setDeletedRef(finalRef);
    setCompleted(true);
    setView('done');
    // Persist the completion so a refresh or a hard Back/Forward re-shows it — never authed content
    // or a misleading sign-in prompt (req 6/7). Written only here, after a confirmed deletion.
    markAccountDeleted(finalRef);
    if (toreDown.current) return;
    toreDown.current = true;
    // logout (clears the auth cookie + checkout identity) then flip the cart to guest — best-effort,
    // order-fixed; the backend already revoked the token so a failed leg self-heals (req 1/2/8).
    await runAccountDeletionTeardown({
      logout: () => fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' } }),
      refreshCart: refresh,
    });
  }, [refresh]);

  // Re-assert the completion screen from the marker on mount (refresh) and on a bfcache Back/Forward
  // restore, so a revoked session is never revealed as the authed flow or a "sign in" card (req 6/7).
  const restoreCompletion = useCallback(() => {
    const mark = readAccountDeleted();
    if (mark) { setDeletedRef(mark.ref); setCompleted(true); setView('done'); setLoad('ready'); }
  }, []);
  useEffect(() => { restoreCompletion(); }, [restoreCompletion]);
  useRevalidateOnRestore(restoreCompletion);

  // Request an OTP — only on an explicit Continue / Resend, never on mount.
  const requestOtp = useCallback(async () => {
    if (reqInFlight.current || requesting) return;
    reqInFlight.current = true;
    setRequesting(true);
    setNotice(null);
    setError(null);
    setOtpError(null);
    try {
      const res = await fetch('/api/account/deletion/request', { method: 'POST', headers: { 'Content-Type': 'application/json' } });
      if (res.status === 401) { setLoad('guest'); return; }
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j?.ok) {
        setError(typeof j?.message === 'string' && j.message ? j.message : 'Your request could not be sent right now. Please try again.');
        return;
      }
      const d = j.data as DeletionRequestResult;
      if (d.kind === 'blocked') { setBlocked(d); setView('blocked'); return; }
      if (d.kind === 'unavailable' || d.kind === 'rate_limited') { setNotice(d.message || 'Account deletion is not available right now.'); setView('explain'); return; }
      if (d.kind === 'already') {
        // A deletion is already underway for this account — tear down this session and show completion.
        await completeDeletion(d.ref); return;
      }
      // sent — carry the ref forward to the OTP step.
      setRef(d.ref); setMasked(d.maskedPhone); setExpiresIn(d.expiresIn);
      setOtp(''); setTyped(''); setView('otp');
    } catch {
      setError('Your request could not be sent right now. Please try again.');
    } finally {
      reqInFlight.current = false;
      setRequesting(false);
    }
  }, [requesting, ref, completeDeletion]);

  // Confirm — only on an explicit Delete press, both OTP and typed DELETE satisfied. Single-flight; a
  // successful deletion is never re-sent (the latch stays taken on success).
  const confirm = useCallback(async () => {
    if (otp.length !== 6 || !isTypedConfirmationValid(typed) || confirmFlight.busy) return;
    setConfirming(true);
    setConfirmError(null);
    const outcome = await confirmFlight.run(() => submitConfirmDeletion({ ref, otp }));
    if (!outcome) { setConfirming(false); return; } // concurrent press dropped
    if (outcome.kind === 'deleted') {
      // Backend confirmed + revoked access. Tear down the local session and show completion. The latch
      // stays taken and `confirming` stays set — nothing else may fire and the deletion is never re-sent.
      await completeDeletion(outcome.ref || ref);
      return;
    }
    setConfirming(false);
    if (outcome.kind === 'blocked') { setBlocked(outcome as Extract<DeletionConfirmResult, { kind: 'blocked' }>); setView('blocked'); return; }
    if (outcome.kind === 'bad_code') { setOtpError(outcome.message || 'That code is not correct.'); setOtp(''); setTyped(''); setView('otp'); return; }
    if (outcome.kind === 'restart') { restart(outcome.message || 'That request has expired. Please start again.'); return; }
    setConfirmError(outcome.message); // transport / unexpected — composer stays, draft kept
  }, [otp, typed, ref, confirmFlight, completeDeletion]);

  const restart = (message: string) => {
    setRef(''); setOtp(''); setTyped(''); setMasked(''); setExpiresIn(0);
    setOtpError(null); setConfirmError(null); setBlocked(null);
    setNotice(message);
    setView('explain');
  };

  const minutes = expiresIn > 0 ? Math.max(1, Math.round(expiresIn / 60)) : 10;
  const confirmReady = otp.length === 6 && isTypedConfirmationValid(typed) && !confirming;

  return (
    <div className="container-x pb-24 pt-4 sm:pb-8 sm:pt-8">
      <SetMobileTitle title="Delete account" />
      <nav className="mb-3 hidden items-center gap-1.5 text-xs text-ink-muted sm:flex" aria-label="Breadcrumb">
        <Link href="/account" className="hover:text-brand-700">My Account</Link>
        <span>/</span>
        <span className="text-ink-soft">Delete account</span>
      </nav>

      {load === 'loading' && <div className="mt-2 h-40 animate-pulse rounded-card border border-surface-border bg-surface-alt" />}

      {load === 'guest' && (
        <div className="rounded-card border border-surface-border bg-surface p-8 text-center">
          <p className="text-ink-soft">Sign in to manage your account.</p>
          <button onClick={openLogin} className="mt-4 inline-flex rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">Sign in</button>
        </div>
      )}

      {load === 'ready' && (
        <div className="max-w-xl">
          <h1 className="hidden font-display text-2xl font-bold tracking-[-0.01em] text-ink sm:block">Delete account</h1>

          {/* explain */}
          {view === 'explain' && (
            <div className="mt-4 space-y-4">
              {notice && (
                <div className="rounded-card border border-surface-border bg-surface-alt p-4" data-testid="delete-notice">
                  <p className="text-sm text-ink-soft">{notice}</p>
                </div>
              )}
              <section className="rounded-card border border-surface-border bg-surface p-5">
                <p className="text-sm text-ink">
                  This permanently deletes your profile, addresses, cart and wishlist. It cannot be undone,
                  and signing up again with the same number creates a new, empty account.
                </p>
                <p className="mt-3 text-xs text-ink-muted">
                  We keep {RETAINED}, because we are required to. Our privacy policy explains for how long.
                </p>
              </section>
              {error && <p className="text-sm text-danger" role="alert" data-testid="delete-error">{error}</p>}
              <div className="flex items-center gap-2">
                <button onClick={() => void requestOtp()} disabled={requesting} data-testid="btn-delete-continue"
                  className="inline-flex items-center rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50">
                  {requesting ? 'Please wait…' : 'Continue'}
                </button>
                <Link href="/account" className="inline-flex items-center rounded-xl px-4 py-3 text-sm font-semibold text-ink-soft transition hover:text-ink" data-testid="btn-delete-cancel">Cancel</Link>
              </div>
            </div>
          )}

          {/* blocked — from request OR confirm re-check */}
          {view === 'blocked' && blocked && (
            <div className="mt-4 space-y-4" data-testid="delete-blocked">
              <section className="rounded-card border border-signal/30 bg-signal-soft/40 p-5">
                <div className="flex items-start gap-3">
                  <svg className="mt-0.5 h-5 w-5 shrink-0 text-signal" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">{deletionBlockedTitle(blocked.reason)}</p>
                    {typeof blocked.walletBalance === 'number' && blocked.walletBalance > 0 && (
                      <p className="mt-1 text-xl font-bold text-ink" data-testid="delete-blocked-amount">{formatINR(blocked.walletBalance)}</p>
                    )}
                    {blocked.message && <p className="mt-1 text-sm text-ink-soft">{blocked.message}</p>}
                    {blocked.orderIds && blocked.orderIds.length > 0 && (
                      <p className="mt-2 text-xs text-ink-muted">Order{blocked.orderIds.length > 1 ? 's' : ''}: {blocked.orderIds.join(', ')}</p>
                    )}
                  </div>
                </div>
              </section>
              <div className="flex items-center gap-2">
                <Link href="/account" className="inline-flex items-center rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold text-ink transition hover:border-ink" data-testid="btn-delete-blocked-dismiss">Not now</Link>
                <Link href="/contact-us" className="inline-flex items-center rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700" data-testid="btn-delete-support">Get help</Link>
              </div>
            </div>
          )}

          {/* otp */}
          {view === 'otp' && (
            <div className="mt-4 space-y-4" data-testid="delete-otp">
              <section className="rounded-card border border-surface-border bg-surface p-5">
                <p className="text-sm font-semibold text-ink">Enter the code</p>
                <p className="mt-1 text-sm text-ink-soft">
                  We&apos;ve sent a 6-digit code{masked ? ` to ${masked}` : ' to your registered number'}. It expires in about {minutes} minute{minutes === 1 ? '' : 's'}.
                </p>
                <input
                  value={otp}
                  onChange={(e) => { setOtp(e.target.value.replace(/\D/g, '').slice(0, 6)); setOtpError(null); }}
                  inputMode="numeric" autoComplete="one-time-code" maxLength={6}
                  placeholder="------"
                  aria-label="6-digit code"
                  data-testid="delete-otp-input"
                  className="mt-3 w-40 rounded-xl border border-surface-border bg-surface px-3.5 py-2.5 text-center text-lg tracking-[0.3em] text-ink outline-none transition placeholder:text-ink-muted focus:border-ink/40"
                />
                {otpError && <p className="mt-2 text-sm text-danger" role="alert" data-testid="delete-otp-error">{otpError}</p>}
              </section>
              <div className="flex items-center gap-2">
                <button onClick={() => { setView('confirm'); setConfirmError(null); }} disabled={otp.length !== 6} data-testid="btn-delete-otp-next"
                  className="inline-flex items-center rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50">Continue</button>
                <button onClick={() => void requestOtp()} disabled={requesting} data-testid="btn-delete-resend"
                  className="inline-flex items-center rounded-xl px-4 py-3 text-sm font-semibold text-ink-soft transition hover:text-ink disabled:opacity-50">{requesting ? 'Sending…' : 'Resend code'}</button>
              </div>
            </div>
          )}

          {/* confirm — typed DELETE */}
          {view === 'confirm' && (
            <div className="mt-4 space-y-4" data-testid="delete-confirm">
              <section className="rounded-card border border-surface-border bg-surface p-5">
                <p className="text-sm font-semibold text-ink">Type {DELETE_WORD} to confirm</p>
                <p className="mt-1 text-sm text-ink-soft">This permanently deletes your account and cannot be undone.</p>
                <p className="mt-1 text-xs text-ink-muted">We keep {RETAINED}, because we are required to.</p>
                <input
                  value={typed}
                  onChange={(e) => { setTyped(e.target.value); setConfirmError(null); }}
                  autoCapitalize="characters" autoCorrect="off" spellCheck={false}
                  placeholder={DELETE_WORD}
                  aria-label={`Type ${DELETE_WORD} to confirm`}
                  data-testid="delete-typed-input"
                  className="mt-3 w-48 rounded-xl border border-surface-border bg-surface px-3.5 py-2.5 text-sm tracking-wide text-ink outline-none transition placeholder:text-ink-muted focus:border-ink/40"
                />
                {confirmError && <p className="mt-2 text-sm text-danger" role="alert" data-testid="delete-confirm-error">{confirmError}</p>}
              </section>
              <div className="flex items-center gap-2">
                <button onClick={() => void confirm()} disabled={!confirmReady} data-testid="btn-delete-final"
                  className="inline-flex items-center rounded-xl bg-danger px-5 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
                  {confirming ? 'Deleting…' : 'Delete my account'}
                </button>
                <button onClick={() => { setView('otp'); setConfirmError(null); }} disabled={confirming} data-testid="btn-delete-confirm-back"
                  className="inline-flex items-center rounded-xl px-4 py-3 text-sm font-semibold text-ink-soft transition hover:text-ink disabled:opacity-50">Back</button>
              </div>
            </div>
          )}

          {/* done — the account is gone; session torn down, completion shown */}
          {view === 'done' && (
            <div className="mt-4 space-y-4" data-testid="delete-done">
              <section className="rounded-card border border-surface-border bg-surface p-6 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-soft text-success">
                  <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M20 6 9 17l-5-5" /></svg>
                </div>
                <h2 className="mt-3 text-lg font-bold text-ink">Your account has been deleted</h2>
                <p className="mx-auto mt-1 max-w-sm text-sm text-ink-soft">You&apos;ve been signed out on this device and cannot sign in to this account again.</p>
                <p className="mx-auto mt-2 max-w-sm text-xs text-ink-muted">We have kept {RETAINED} — records we are required to retain.</p>
                {deletedRef && <p className="mt-1 text-xs text-ink-muted" data-testid="delete-ref">Reference: {deletedRef}</p>}
                <button onClick={() => router.push('/')} data-testid="btn-delete-home" className="mt-5 inline-flex rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">Back to home</button>
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
