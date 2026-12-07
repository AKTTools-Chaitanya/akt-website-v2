'use client';

import { useEffect, useRef } from 'react';

/**
 * Run `onRestore` when the page is shown from the browser's back/forward cache (bfcache) — a
 * cross-document Back/Forward restores the whole page, including frozen React state, WITHOUT
 * re-running mount effects. Authenticated account surfaces must re-check the session on such a
 * restore, so a revoked session (e.g. after account deletion) can never be revealed as stale
 * authenticated content (G3.7 Phase 3, req 6). No-op during SSR.
 */
export function useRevalidateOnRestore(onRestore: () => void): void {
  const cb = useRef(onRestore);
  cb.current = onRestore;
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = (e: PageTransitionEvent) => { if (e.persisted) cb.current(); };
    window.addEventListener('pageshow', handler);
    return () => window.removeEventListener('pageshow', handler);
  }, []);
}
