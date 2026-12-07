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
  const [supported] = useState(() => typeof window !== 'undefined' && webOtpSupported(window));

  useEffect(() => {
    if (!enabled || !supported) return;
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
