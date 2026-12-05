'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuthModal } from '@/lib/auth-modal';
import { useCart } from '@/lib/cart';
import { Sheet } from '@/components/ui/Sheet';

type Step = 'phone' | 'otp' | 'email';

/**
 * OTP login modal — on the shared New-App auth (Phase 4B.2). Phone → OTP → (email, new customers)
 * → session. On success the BFF sets the httpOnly cookie; we then refresh() the cart, which flips it
 * to server mode and shows the backend-merged account cart. No password, no token in JS: the raw
 * app_access_token never touches the browser. All OTP security (rate limit, cooldown, expiry,
 * attempt cap, single-use) is enforced by the backend — the client adds none.
 */
export function LoginModal() {
  const { open, closeLogin } = useAuthModal();
  const { refresh } = useCart();

  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [email, setEmail] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0); // seconds until resend is allowed (backend 30s cooldown)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const cleanPhone = () => phone.replace(/\D+/g, '').slice(-10);

  function startCooldown(secs = 30) {
    setResendIn(secs);
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => {
      setResendIn((s) => {
        if (s <= 1 && timer.current) { clearInterval(timer.current); timer.current = null; return 0; }
        return s - 1;
      });
    }, 1000);
  }

  // Reset when the modal closes.
  useEffect(() => {
    if (!open) {
      setStep('phone'); setOtp(''); setEmail(''); setErr(''); setBusy(false); setResendIn(0);
      if (timer.current) { clearInterval(timer.current); timer.current = null; }
    }
  }, [open]);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  async function post(path: string, body: Record<string, string>) {
    const r = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { r, j: await r.json().catch(() => ({})) };
  }

  async function sendOtp(e?: React.FormEvent) {
    e?.preventDefault();
    setErr('');
    const clean = cleanPhone();
    if (!/^[6-9]\d{9}$/.test(clean)) { setErr('Enter a valid 10-digit mobile number.'); return; }
    setBusy(true);
    try {
      const { r, j } = await post('/api/auth/send-otp', { phone: clean });
      if (!r.ok || !j.ok) { setErr(j.message || 'Could not send OTP. Please try again.'); return; }
      setStep('otp');
      startCooldown(30);
    } catch { setErr('Network error. Please try again.'); }
    finally { setBusy(false); }
  }

  async function resend() {
    if (resendIn > 0 || busy) return;
    setErr('');
    setBusy(true);
    try {
      const { r, j } = await post('/api/auth/resend-otp', { phone: cleanPhone() });
      if (!r.ok || !j.ok) { setErr(j.message || 'Could not resend OTP.'); return; }
      startCooldown(30);
    } catch { setErr('Network error. Please try again.'); }
    finally { setBusy(false); }
  }

  async function verify(e?: React.FormEvent) {
    e?.preventDefault();
    setErr('');
    if (!/^\d{4,8}$/.test(otp)) { setErr('Enter the OTP sent to your phone.'); return; }
    setBusy(true);
    try {
      const { r, j } = await post('/api/auth/verify-otp', { phone: cleanPhone(), otp });
      if (r.ok && j.ok && j.email_required) { setStep('email'); return; } // new customer → collect email
      if (!r.ok || !j.ok) { setErr(j.message || 'Incorrect OTP. Please try again.'); return; }
      await refresh(); // guest → server + backend-merged cart
      closeLogin();
    } catch { setErr('Network error. Please try again.'); }
    finally { setBusy(false); }
  }

  async function completeEmail(e?: React.FormEvent) {
    e?.preventDefault();
    setErr('');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) { setErr('Enter a valid email address.'); return; }
    setBusy(true);
    try {
      const { r, j } = await post('/api/auth/complete-email', { phone: cleanPhone(), email: email.trim() });
      if (!r.ok || !j.ok) { setErr(j.message || 'Could not complete sign-in. Please try again.'); return; }
      await refresh();
      closeLogin();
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
      await refresh();
      closeLogin();
    } catch { setErr('Network error. Please try again.'); }
    finally { setBusy(false); }
  }
  const devLoginEnabled = process.env.NEXT_PUBLIC_AKT_DEV_LOGIN === '1';

  const title = step === 'phone' ? 'Sign in' : step === 'otp' ? 'Enter OTP' : 'One last step';
  const sub =
    step === 'phone' ? 'We’ll text a one-time code to verify your number.'
    : step === 'otp' ? `Sent to +91 ${cleanPhone()}`
    : 'Add your email to finish creating your account (used for order invoices).';

  return (
    <Sheet open={open} onClose={closeLogin} variant="sheet" labelledBy="login-title" panelClassName="p-6">
      <button onClick={closeLogin} aria-label="Close" className="absolute right-4 top-4 text-ink-muted hover:text-ink">
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>

      <h2 id="login-title" className="text-lg font-semibold text-ink">{title}</h2>
      <p className="mt-1 text-[13px] text-ink-muted">{sub}</p>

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
        <form onSubmit={verify} className="mt-5 space-y-3">
          <input
            autoFocus inputMode="numeric" value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D+/g, ''))}
            aria-label="One-time code (OTP)"
            placeholder="Enter OTP"
            className="w-full rounded-lg border border-surface-border bg-transparent py-3 px-3 text-center text-lg tracking-[0.3em] text-ink outline-none focus:border-brand"
          />
          {err && <p className="text-[13px] text-danger" role="alert">{err}</p>}
          <button type="submit" disabled={busy} className="w-full rounded-lg bg-brand py-3 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
            {busy ? 'Verifying…' : 'Verify & continue'}
          </button>
          <div className="flex items-center justify-between text-[13px]">
            <button type="button" onClick={() => { setStep('phone'); setErr(''); }} className="text-ink-muted hover:text-ink">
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
        </form>
      )}
    </Sheet>
  );
}
