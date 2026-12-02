'use client';

import { useEffect, useState } from 'react';
import { updateConsent, type ConsentState } from '@/lib/gtm';
import { readStoredConsent, applyStoredConsent } from '@/lib/analytics';

/** Dispatch this to re-open the banner after the first decision (e.g. a footer "Cookie settings" link). */
export const OPEN_CONSENT_EVENT = 'akt:open-consent';

/**
 * Consent Mode v2 decision UI. Consent DEFAULTS to denied (set beforeInteractive in Analytics.tsx);
 * this banner is the ONLY place it can be granted — never automatically.
 *
 * Analytics and advertising are SEPARATE choices: "Analytics only" grants analytics_storage and
 * leaves all ad signals denied; "Accept all" grants both; "Decline" grants neither. Accepting
 * analytics never silently grants advertising. A stored choice is re-applied on load and the banner
 * stays hidden; it can be reopened any time via the OPEN_CONSENT_EVENT (so a choice is changeable).
 * The privacy-policy link points at AKT's live policy (the V2 page lands in Phase 3).
 */
const PRIVACY_POLICY_URL = 'https://akinfotools.com/privacy-policy';

export function ConsentBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    applyStoredConsent(); // re-apply a prior choice (persist across visits)
    if (readStoredConsent() === null) setVisible(true); // no choice yet → ask
    const reopen = () => setVisible(true);
    window.addEventListener(OPEN_CONSENT_EVENT, reopen);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, reopen);
  }, []);

  if (!visible) return null;

  const decide = (choice: ConsentState) => {
    updateConsent(choice); // pushes consent_update + gtag update + persists {analytics, ads}
    setVisible(false);
  };

  return (
    <div role="dialog" aria-label="Cookie consent" className="fixed inset-x-0 bottom-0 z-50 border-t border-surface-border bg-surface/95 backdrop-blur">
      <div className="container-x flex flex-col gap-3 py-3.5 lg:flex-row lg:items-center lg:justify-between">
        <p className="text-[13px] leading-relaxed text-ink-soft">
          We use cookies to measure how the store is used (analytics) and, if you allow it, for advertising. You choose which.{' '}
          <a href={PRIVACY_POLICY_URL} target="_blank" rel="noopener noreferrer" className="font-medium text-ink underline hover:text-brand">
            Privacy policy
          </a>
        </p>
        <div className="flex shrink-0 flex-wrap gap-2.5">
          <button
            onClick={() => decide({ analytics: false, ads: false })}
            className="rounded-lg border border-surface-border px-4 py-2 text-[13px] font-semibold text-ink-soft transition hover:text-ink"
          >
            Decline
          </button>
          <button
            onClick={() => decide({ analytics: true, ads: false })}
            className="rounded-lg border border-surface-border px-4 py-2 text-[13px] font-semibold text-ink transition hover:border-brand hover:text-brand"
          >
            Analytics only
          </button>
          <button
            onClick={() => decide({ analytics: true, ads: true })}
            className="rounded-lg bg-brand px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-brand-700"
          >
            Accept all
          </button>
        </div>
      </div>
    </div>
  );
}
