'use client';

import { useEffect, useRef, useState } from 'react';
import { requestWebOtp, webOtpSupported, type NavigatorLike } from '@/lib/otp';

/**
 * WebOTP progressive enhancement (G3 Login L2). While `enabled`, listens for ONE SMS OTP and hands the
 * code to `onCode` (which fills the cells and auto-verifies). Every teardown — disable (modal close,
 * number change, success, verifying), unmount, or a `rearmKey` bump (resend) — aborts the pending
 * `navigator.credentials.get()`, so no stale listener can fire a dead code. Unsupported browsers just
 * report `supported:false` and the flow relies on manual entry + the one-time-code keyboard heuristic.
 *
 * The code is passed to `onCode` only; it is never logged, stored, or sent to analytics here.
 */
/**
 * AKT-WEBOTP-OFF (2026-12-24): WebOTP automatic SMS reading is TEMPORARILY DISABLED for the first V2
 * production release. The live OTP SMS template does not carry the origin-bound final line
 * `@<host> #<otp>` that WebOTP requires (see lib/otp.ts and the side-session notes
 * webotp-existing-template-compat / webotp-website-template-plan), so navigator.credentials.get()
 * could only ever fail or leave a misleading "fills in automatically" hint on screen.
 *
 * While this is `false` the hook: never calls navigator.credentials.get(), registers and re-arms NO
 * SMS-reading listener, never requests the WebOTP permission, and reports `supported: false` so the
 * LoginModal hides the auto-read hint. Manual six-digit entry, auto-verify on completion, paste,
 * `autocomplete="one-time-code"`, and resend are all unaffected — they do not depend on this hook.
 *
 * The full implementation below is intentionally retained. To re-enable WebOTP once a DLT-approved
 * website template with the origin line is live and tested on real Android Chrome, flip this to `true`
 * (no other change required).
 */
const WEBOTP_ENABLED = false;

export function useWebOtp({
  enabled,
  rearmKey = 0,
  onCode,
}: {
  enabled: boolean;
  /** Bump to re-arm the listener for a freshly re-sent SMS (WebOTP is one-shot per request). */
  rearmKey?: number;
  onCode: (code: string) => void;
}): { supported: boolean } {
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const [supported] = useState(() => WEBOTP_ENABLED && typeof window !== 'undefined' && webOtpSupported(window));

  useEffect(() => {
    if (!WEBOTP_ENABLED || !enabled || !supported) return;
    const nav: NavigatorLike | undefined = typeof navigator !== 'undefined' ? (navigator as NavigatorLike) : undefined;
    const controller = new AbortController();
    let cancelled = false;
    void requestWebOtp(nav, controller.signal).then((code) => {
      if (!cancelled && code) onCodeRef.current(code);
    });
    return () => {
      cancelled = true;
      controller.abort(); // cancels the outstanding WebOTP request on close/resend/number-change/unmount
    };
  }, [enabled, supported, rearmKey]);

  return { supported };
}
