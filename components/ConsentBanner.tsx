'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { updateConsent } from '@/lib/gtm';
import { readStoredConsent, applyStoredConsent } from '@/lib/analytics';

/**
 * Consent Mode v2 decision UI. Consent DEFAULTS to denied (set beforeInteractive in Analytics.tsx);
 * this banner is the ONLY place it can be granted — never automatically. A stored choice is re-applied
 * on load and the banner stays hidden. Analytics events still flow to GTM regardless (Consent Mode
 * gates GA4 storage at the tag level); accepting flips analytics_storage to granted.
 *
 * It never blocks commerce — it's a dismissible bottom bar, not a modal, and carries no commerce state.
 * Copy is factual (no invented legal/privacy commitments); the privacy policy link resolves once the
 * Phase 3 page ships.
 */
export function ConsentBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    applyStoredConsent(); // re-apply a prior choice (persist across visits)
    if (readStoredConsent() === null) setVisible(true); // no choice yet → ask
  }, []);

  if (!visible) return null;

  const decide = (granted: boolean) => {
    updateConsent(granted); // pushes consent_update + gtag update + persists 'akt_consent'
    setVisible(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Cookie consent"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-surface-border bg-surface/95 backdrop-blur"
    >
      <div className="container-x flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[13px] leading-relaxed text-ink-soft">
          We use cookies to measure how the store is used and to improve it. You can accept or decline analytics cookies.{' '}
          <Link href="/privacy-policy" className="font-medium text-ink underline hover:text-brand">
            Privacy policy
          </Link>
        </p>
        <div className="flex shrink-0 gap-2.5">
          <button
            onClick={() => decide(false)}
            className="rounded-lg border border-surface-border px-4 py-2 text-[13px] font-semibold text-ink-soft transition hover:text-ink"
          >
            Decline
          </button>
          <button
            onClick={() => decide(true)}
            className="rounded-lg bg-brand px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-brand-700"
          >
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}
