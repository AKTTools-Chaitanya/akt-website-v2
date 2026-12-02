'use client';

import { OPEN_CONSENT_EVENT } from './ConsentBanner';

/** Re-opens the consent banner so the customer can change their analytics/advertising choice later. */
export function CookieSettingsButton({ className }: { className?: string }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))} className={className}>
      Cookie settings
    </button>
  );
}
