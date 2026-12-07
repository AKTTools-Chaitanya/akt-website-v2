'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AUTH_NOTICE_COOKIE, readAuthNoticeFromCookieString, type AuthNoticeReason } from './auth-notice';

/** Tiny global controller for the login modal (open/close + the one-shot signed-out reason, L3). */
interface AuthModalValue {
  open: boolean;
  /** 'expired' | 'deleted' to surface on the sign-in step, or null. One-shot: cleared on close. */
  reason: AuthNoticeReason | null;
  /** Parameterless so it drops straight into `onClick`; the reason is read from the server-set cookie. */
  openLogin: () => void;
  closeLogin: () => void;
  clearReason: () => void;
}

const AuthModalContext = createContext<AuthModalValue | null>(null);

/** Read the server-set notice cookie and clear it, so a reason banner is shown exactly once. */
function readAndClearNoticeCookie(): AuthNoticeReason | null {
  if (typeof document === 'undefined') return null;
  const r = readAuthNoticeFromCookieString(document.cookie);
  if (r) {
    try { document.cookie = `${AUTH_NOTICE_COOKIE}=; Max-Age=0; path=/`; } catch { /* ignore */ }
  }
  return r;
}

export function AuthModalProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<AuthNoticeReason | null>(null);

  // Pick up a server-set "signed out" reason on load (a session found dead sets `expired`; the
  // account-deletion teardown — Phase 3 — will set `deleted`). Shown next time the modal opens.
  useEffect(() => {
    const r = readAndClearNoticeCookie();
    if (r) setReason(r);
  }, []);

  const openLogin = useCallback(() => {
    // Re-check the cookie in case expiry/deletion was detected after mount (e.g. by an authed fetch).
    const next = readAndClearNoticeCookie();
    if (next) setReason(next);
    setOpen(true);
  }, []);
  const closeLogin = useCallback(() => setOpen(false), []);
  const clearReason = useCallback(() => setReason(null), []);

  return (
    <AuthModalContext.Provider value={{ open, reason, openLogin, closeLogin, clearReason }}>
      {children}
    </AuthModalContext.Provider>
  );
}

export function useAuthModal(): AuthModalValue {
  const ctx = useContext(AuthModalContext);
  if (!ctx) throw new Error('useAuthModal must be used within <AuthModalProvider>');
  return ctx;
}
