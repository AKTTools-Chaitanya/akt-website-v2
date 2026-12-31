'use client';

import type { AnchorHTMLAttributes } from 'react';

/**
 * A link to a page of the shop's older site. Back from there loads our page again, so ScrollRestorer has no
 * memory of it: for this one step the browser keeps the place itself.
 */
export function OldSiteLink(props: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a
      {...props}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return; // a new tab: this page stays
        history.scrollRestoration = 'auto';
        window.addEventListener('pageshow', () => { history.scrollRestoration = 'manual'; }, { once: true });
      }}
    />
  );
}
