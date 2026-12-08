'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuthModal } from '@/lib/auth-modal';
import { useCart } from '@/lib/cart';
import { Sheet } from '@/components/ui/Sheet';
import { OtpInput } from '@/components/OtpInput';
import { useWebOtp } from '@/lib/useWebOtp';
import { OTP_LENGTH, RESEND_AFTER_SEC, sanitizeOtp, shouldSubmitOtp } from '@/lib/otp';
import { formatSigninPhone } from '@/lib/login-success';
import { readResumableEmailGate, rememberEmailGate, clearEmailGate } from '@/lib/email-gate';

type Step = 'phone' | 'otp' | 'email' | 'success';

/**
 * OTP login modal — on the shared New-App auth (Phase 4B.2; G3 Login Redesign L1). Phone → OTP →
 * (email, new customers) → success → session. On success the BFF sets the httpOnly cookie; we then
 * refresh() the cart, which flips it to server mode and shows the backend-merged account cart, THEN
 * confirm with a short success state before closing back onto the page the customer came from. No
 * password, no token in JS: the raw app_access_token never touches the browser. All OTP security
 * (rate limit, cooldown, expiry, attempt cap, single-use) is enforced by the backend — the client
 * adds none.
 *
 * L1 is presentation + the success state: the flow, endpoints and raw-token contract are unchanged.
 * The layout is responsive in three tiers — a two-panel modal at >=1024px (brand / illustration panel
 * + form), a compact single-panel fallback at 768-1023px, and the single-column sheet below 768px.
 *
 * L2 adds here: six individually visible OTP cells (components/OtpInput), WebOTP auto-read as
 * progressive enhancement (lib/useWebOtp) that fills the cells and auto-verifies, a duplicate-safe
 * single verification path (inFlight/lastSubmitted, shouldSubmitOtp), and a resend countdown driven by
 * the backend's cooldown (resendAfterSec on success, retryAfterSec when the server throttles) — never a
 * hardcoded value. Manual entry + full-code paste always work; WebOTP is best-effort and never blocks.
 *
 * L3 adds here: the signed-out reason notices (session-expired / account-deleted, from `reason`), and
 * email-gate resume — a new customer who abandoned the email step resumes straight to it within the
 * server's hold window, never re-sending an OTP (see lib/email-gate).
 */
export function LoginModal() {
  const { open, closeLogin, reason, clearReason } = useAuthModal();
  const { refresh } = useCart();

  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [email, setEmail] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0); // seconds until resend is allowed (backend-driven, L2)
  const [rearmKey, setRearmKey] = useState(0); // bump to re-arm WebOTP for a re-sent SMS
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const deadline = useRef(0);                  // absolute resend deadline (robust to a backgrounded tab)
  const inFlight = useRef(false);              // ONE complete OTP → ONE verify request, whatever fires it
  const lastSubmitted = useRef<string | null>(null);
  const lastRetryable = useRef(false);         // a transport/server failure lets the same code be retried
  const closeRef = useRef(closeLogin);
  closeRef.current = closeLogin;

  const cleanPhone = () => phone.replace(/\D+/g, '').slice(-10);

  // Deadline-based so a backgrounded tab cannot stretch or freeze the countdown. `secs` is always the
  // backend's number (resendAfterSec on success, retryAfterSec on a throttle) — never a client default.
  function startCooldown(secs: number) {
    const s = Math.max(0, Math.floor(secs || 0));
    deadline.current = Date.now() + s * 1000;
    setResendIn(s);
    if (timer.current) { clearInterval(timer.current); timer.current = null; }
    if (s <= 0) return;
    timer.current = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setResendIn(left);
      if (left <= 0 && timer.current) { clearInterval(timer.current); timer.current = null; }
    }, 1000);
  }

  function resetOtpState() {
    setOtp(''); lastSubmitted.current = null; lastRetryable.current = false;
  }

  // On open: resume to the email step when a verified-but-unfinished sign-up is still inside the
  // server's hold window (L3 email-gate resume — never re-send an OTP); otherwise start at phone.
  // On close: clear transient state and the one-shot signed-out reason.
  useEffect(() => {
    if (open) {
      setErr(''); setBusy(false);
      const gate = readResumableEmailGate();
      if (gate) { setPhone(gate.phone); setStep('email'); } else { setStep('phone'); }
    } else {
      setStep('phone'); setOtp(''); setEmail(''); setErr(''); setBusy(false); setResendIn(0);
      lastSubmitted.current = null; lastRetryable.current = false; inFlight.current = false; deadline.current = 0;
      if (timer.current) { clearInterval(timer.current); timer.current = null; }
      clearReason();
    }
  }, [open, clearReason]);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  // Success auto-dismiss: the cart is already synced before we land here, so after a brief
  // confirmation we close back onto whatever page opened the modal. `closeRef` keeps this armed once
  // (depends on `step` only), so an unrelated re-render never re-arms or delays it. The customer can
  // also press Continue to close immediately.
  useEffect(() => {
    if (step !== 'success') return;
    const t = setTimeout(() => closeRef.current(), 1800);
    return () => clearTimeout(t);
  }, [step]);

  // WebOTP auto-read (L2): armed only on the OTP step and while not verifying. It fills the cells; the
  // OtpInput's once-per-value onComplete then auto-verifies. Re-armed on resend (rearmKey); aborted on
  // close, number change, success, verify or unmount (enabled flips false / the hook tears down).
  const { supported: webOtpSupported } = useWebOtp({
    enabled: step === 'otp' && !busy,
    rearmKey,
    onCode: (code) => { setOtp(code); setErr(''); },
  });

  async function post(path: string, body: Record<string, string>) {
    const r = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { r, j: await r.json().catch(() => ({})) };
  }

  /** Shared tail for every path that ends signed in: sync the cart (guest → server, backend-merged),
   *  then show the success confirmation. The refresh is awaited so the page behind is already
   *  signed-in by the time we close. */
  async function finishSignedIn() {
    clearEmailGate(); // the sign-up completed — forget the resumable email-gate
    await refresh();
    setStep('success');
  }

  async function sendOtp(e?: React.FormEvent) {
    e?.preventDefault();
    setErr('');
    const clean = cleanPhone();
    if (!/^[6-9]\d{9}$/.test(clean)) { setErr('Enter a valid 10-digit mobile number.'); return; }
    setBusy(true);
    try {
      const { r, j } = await post('/api/auth/send-otp', { phone: clean });
      if (!r.ok || !j.ok) {
        if (typeof j.retryAfterSec === 'number') startCooldown(j.retryAfterSec); // a server throttle wins
        setErr(j.message || 'Could not send OTP. Please try again.');
        return;
      }
      resetOtpState();
      setStep('otp');
      startCooldown(j.resendAfterSec ?? RESEND_AFTER_SEC);
    } catch { setErr('Network error. Please try again.'); }
    finally { setBusy(false); }
  }

  async function resend() {
    if (resendIn > 0 || busy) return; // duplicate-resend prevention (server cooldown stays authoritative)
    setErr('');
    resetOtpState();
    setBusy(true);
    try {
      const { r, j } = await post('/api/auth/resend-otp', { phone: cleanPhone() });
      if (!r.ok || !j.ok) {
        if (typeof j.retryAfterSec === 'number') startCooldown(j.retryAfterSec); // "Please wait N seconds" wins
        setErr(j.message || 'Could not resend OTP.');
        return;
      }
      startCooldown(j.resendAfterSec ?? RESEND_AFTER_SEC);
      setRearmKey((k) => k + 1); // WebOTP is one-shot per request — listen again for the re-sent SMS
    } catch { setErr('Network error. Please try again.'); }
    finally { setBusy(false); }
  }

  // The ONE verification path for every code source — typed, pasted, `one-time-code` autofill and
  // WebOTP. inFlight + lastSubmitted (shouldSubmitOtp) guarantee one request per complete value and
  // block a duplicate; a spent/wrong code (401) clears the cells, a transport/server blip (502/throw)
  // keeps them so the same code may be retried.
  async function submitOtp(code: string) {
    const clean = sanitizeOtp(code);
    if (!shouldSubmitOtp({ code: clean, inFlight: inFlight.current, lastSubmitted: lastSubmitted.current, lastWasRetryable: lastRetryable.current })) return;
    inFlight.current = true; lastSubmitted.current = clean; lastRetryable.current = false;
    setErr(''); setBusy(true);
    try {
      const { r, j } = await post('/api/auth/verify-otp', { phone: cleanPhone(), otp: clean });
      // new customer → collect email; remember it so a reopen resumes here (no fresh OTP) within the window
      if (r.ok && j.ok && j.email_required) { rememberEmailGate(cleanPhone()); setStep('email'); return; }
      if (!r.ok || !j.ok) {
        const retryable = r.status >= 500; // 502 transport/server → keep code; 401 wrong/expired → clear cells
        lastRetryable.current = retryable;
        if (!retryable) { setOtp(''); lastSubmitted.current = null; }
        setErr(j.message || 'Incorrect OTP. Please try again.');
        return;
      }
      await finishSignedIn(); // guest → server + backend-merged cart, then confirm
    } catch {
      lastRetryable.current = true; // a network throw is retryable with the same code
      setErr('Network error. Please try again.');
    } finally {
      inFlight.current = false; setBusy(false);
    }
  }

  function changeNumber() {
    resetOtpState();
    setErr('');
    setStep('phone'); // leaving the OTP step flips WebOTP `enabled` false → the pending request aborts
  }

  async function completeEmail(e?: React.FormEvent) {
    e?.preventDefault();
    setErr('');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) { setErr('Enter a valid email address.'); return; }
    setBusy(true);
    try {
      const { r, j } = await post('/api/auth/complete-email', { phone: cleanPhone(), email: email.trim() });
      if (!r.ok || !j.ok) { setErr(j.message || 'Could not complete sign-in. Please try again.'); return; }
      await finishSignedIn();
    } catch { setErr('Network error. Please try again.'); }
    finally { setBusy(false); }
  }

  // DEV / STAGING ONLY — one-click sign-in with no SMS (see /api/auth/dev-login). The button below is
  // rendered only when NEXT_PUBLIC_AKT_DEV_LOGIN === '1'; the route is additionally server-gated.
  async function devLogin() {
    setErr('');
    setBusy(true);
    try {
      const { r, j } = await post('/api/auth/dev-login', {});
      if (!r.ok || !j.ok) { setErr(j.message || 'Dev sign-in is unavailable here.'); return; }
      await finishSignedIn();
    } catch { setErr('Network error. Please try again.'); }
    finally { setBusy(false); }
  }
  const devLoginEnabled = process.env.NEXT_PUBLIC_AKT_DEV_LOGIN === '1';

  const title = step === 'phone' ? 'Sign in' : step === 'otp' ? 'Enter OTP' : step === 'email' ? 'One last step' : 'You’re signed in';
  const sub =
    step === 'phone' ? 'We’ll text a one-time code to verify your number.'
    : step === 'otp' ? `Sent to +91 ${cleanPhone()}`
    : step === 'email' ? 'Add your email to finish creating your account (used for order invoices).'
    : 'Your cart and saved details are ready.';

  return (
    <Sheet
      open={open}
      onClose={closeLogin}
      variant="sheet"
      anchor="top"
      labelledBy="login-title"
      panelClassName="max-w-sm md:max-w-[480px] lg:max-w-[880px]"
    >
      <div className="relative lg:grid lg:grid-cols-[minmax(0,0.88fr)_minmax(0,1.12fr)]">
        <button
          onClick={closeLogin}
          aria-label="Close"
          className="absolute right-4 top-4 z-10 rounded-full p-1 text-ink-muted hover:bg-surface-strong hover:text-ink"
        >
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>

        {/* LEFT brand / illustration panel — desktop only (>=1024px). Decorative + reassurance. */}
        <aside
          aria-hidden
          className="hidden flex-col gap-5 border-r border-surface-border bg-gradient-to-br from-surface to-brand-50 p-8 lg:flex"
        >
          <img src="/akt-mark.png" alt="" className="h-7 w-auto self-start" />
          <img
            src="/illustrations/auth-otp.webp"
            alt=""
            className="w-full max-w-[290px] self-center"
            width={1568}
            height={1003}
          />
          <p className="font-display text-xl font-black leading-tight tracking-tight text-ink">
            Sign in to AKT&nbsp;Tools in seconds
          </p>
          <ul className="flex flex-col gap-3">
            {[
              'No password — just your number and a one-time code.',
              'Your cart, orders and wallet travel with you.',
              'GST invoices and order updates on every purchase.',
            ].map((t) => (
              <li key={t} className="flex items-start gap-2.5 text-[13px] leading-snug text-ink-soft">
                <svg className="mt-0.5 h-4 w-4 flex-none text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </aside>

        {/* RIGHT form panel. Below 1024px this is the whole modal; below 768px it matches the
            pre-redesign single-column sheet (no mark / illustration). The 768-1023px tier adds a
            compact mark + slim illustration above the form. */}
        <section className="min-h-[268px] p-6 sm:p-8 lg:min-h-0">
          {/* Compact header for the tablet tier only (768-1023px). */}
          <div className="mb-5 hidden md:block lg:hidden">
            <img src="/akt-mark.png" alt="AK Info Tools" className="mx-auto h-6 w-auto" />
            {step !== 'success' && (
              <img src="/illustrations/auth-otp.webp" alt="" className="mx-auto mt-4 w-full max-w-[260px]" width={1568} height={1003} />
            )}
          </div>

          {step !== 'success' ? (
            <>
              <h2 id="login-title" className="text-lg font-semibold text-ink md:text-center lg:text-left">{title}</h2>
              <p id="login-sub" className="mt-1 text-[13px] text-ink-muted md:text-center lg:text-left">{sub}</p>
            </>
          ) : null}

          {/* L3 signed-out reason — shown once on the sign-in step. Expired is an alert; deleted is a
              calm statement (the number still works, so signing in starts a fresh account). */}
          {step === 'phone' && reason === 'expired' && (
            <p role="alert" className="mt-3 rounded-lg border border-danger/30 bg-danger/5 px-3 py-2.5 text-[13px] leading-snug text-danger md:text-left">
              Your session has expired (you may have signed in on another device). Please sign in again.
            </p>
          )}
          {step === 'phone' && reason === 'deleted' && (
            <p role="status" className="mt-3 flex items-start gap-2 rounded-lg border border-surface-border bg-surface-alt px-3 py-2.5 text-[13px] leading-snug text-ink-soft md:text-left">
              <svg className="mt-0.5 h-4 w-4 flex-none text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M12 11v4M12 8h.01" /></svg>
              <span>Your account has been deleted. You can still sign in with this number, but it will create a new, empty account — the deleted one cannot be recovered.</span>
            </p>
          )}

          {step === 'phone' && (
            <form onSubmit={sendOtp} className="mt-5 space-y-3">
              <div className="flex items-center rounded-lg border border-surface-border focus-within:border-brand">
                <span className="pl-3 pr-2 text-sm text-ink-muted" aria-hidden>+91</span>
                <input
                  autoFocus inputMode="numeric" type="tel" value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  aria-label="Mobile number"
                  placeholder="10-digit mobile number"
                  className="w-full rounded-r-lg bg-transparent py-3 pr-3 text-sm text-ink outline-none placeholder:text-ink-muted"
                />
              </div>
              {err && <p className="text-[13px] text-danger" role="alert">{err}</p>}
              <button type="submit" disabled={busy} className="w-full rounded-lg bg-brand py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
                {busy ? 'Sending…' : 'Send OTP'}
              </button>
              {devLoginEnabled && (
                <button
                  type="button"
                  onClick={devLogin}
                  disabled={busy}
                  className="w-full rounded-lg border border-dashed border-brand-400 py-2.5 text-xs font-semibold text-brand hover:bg-brand/5 disabled:opacity-60"
                >
                  Dev sign-in · staging, no SMS
                </button>
              )}
            </form>
          )}

          {step === 'otp' && (
            <form onSubmit={(e) => { e.preventDefault(); submitOtp(otp); }} className="mt-5 space-y-3">
              <OtpInput
                value={otp}
                onChange={(v) => { setOtp(v); if (err) setErr(''); }}
                onComplete={submitOtp}
                disabled={busy}
                error={err || null}
                autoFocus
                describedBy="login-sub"
              />
              {webOtpSupported && otp.length === 0 && !err && (
                <p role="status" className="text-[12px] text-ink-muted">Waiting for the SMS — the code fills in automatically.</p>
              )}
              <button type="submit" disabled={busy || otp.length !== OTP_LENGTH} className="w-full rounded-lg bg-brand py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
                {busy ? 'Verifying…' : 'Verify & continue'}
              </button>
              <div className="flex items-center justify-between text-[13px]">
                <button type="button" onClick={changeNumber} className="text-ink-muted hover:text-ink">
                  Change number
                </button>
                <button type="button" onClick={resend} disabled={resendIn > 0 || busy} className="text-brand disabled:text-ink-muted">
                  {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend OTP'}
                </button>
              </div>
            </form>
          )}

          {step === 'email' && (
            <form onSubmit={completeEmail} className="mt-5 space-y-3">
              <input
                autoFocus type="email" inputMode="email" value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-label="Email address"
                placeholder="you@example.com"
                className="w-full rounded-lg border border-surface-border bg-transparent py-3 px-3 text-sm text-ink outline-none focus:border-brand"
              />
              {err && <p className="text-[13px] text-danger" role="alert">{err}</p>}
              <button type="submit" disabled={busy} className="w-full rounded-lg bg-brand py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
                {busy ? 'Finishing…' : 'Finish sign-in'}
              </button>
              {/* Escape hatch from a resumed email step: drop the gate and start over with a new number. */}
              <button type="button" onClick={() => { clearEmailGate(); setEmail(''); setErr(''); setStep('phone'); }} disabled={busy} className="w-full py-1 text-[13px] text-ink-muted hover:text-ink disabled:opacity-60">
                Use a different number
              </button>
            </form>
          )}

          {step === 'success' && (
            <div aria-live="polite" className="pt-1 md:text-center lg:text-left">
              <div className="mb-4 inline-grid h-14 w-14 place-items-center rounded-full bg-success-soft text-success md:mx-auto lg:mx-0">
                <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
              </div>
              <h2 id="login-title" className="text-lg font-semibold text-ink">You’re signed in</h2>
              <p className="mt-1 text-[13px] text-ink-muted">Welcome back — {sub.toLowerCase()}</p>

              <div className="mt-4 flex items-center gap-3 rounded-xl border border-surface-border bg-surface-alt px-3.5 py-3 md:justify-center lg:justify-start">
                <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-brand text-base font-black text-white" aria-hidden>
                  <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21a8 8 0 0 0-16 0" /><circle cx="12" cy="7" r="4" /></svg>
                </span>
                <span className="min-w-0 text-left">
                  <span className="block text-sm font-bold text-ink">Signed in</span>
                  <span className="block text-xs text-ink-muted">{formatSigninPhone(phone)}</span>
                </span>
              </div>

              <button
                type="button"
                onClick={closeLogin}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-brand py-3 text-sm font-semibold text-white hover:bg-brand-700"
              >
                Continue
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </button>

              <p className="mt-3 flex items-center gap-2 text-[12px] text-ink-muted md:justify-center lg:justify-start">
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-surface-border border-t-brand motion-reduce:animate-none" aria-hidden />
                Taking you back…
              </p>
            </div>
          )}
        </section>
      </div>
    </Sheet>
  );
}
