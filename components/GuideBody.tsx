'use client';

import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';

const OURS = /^\/(blog\/[\w-]+|product\/details\/.+|product-category\/.+|categories|brands)?$/;

/** Is there such a place on this page? Without this the router goes to the top of the article. */
function hasPlace(hash: string): boolean {
  try {
    const name = decodeURIComponent(hash.slice(1));
    return name === 'top' || !!document.getElementById(name) || document.getElementsByName(name).length > 0;
  } catch {
    return false;
  }
}

/**
 * Around an article's own HTML. Links to this website's pages open like all others here, so Back returns to the same
 * place; a picture that cannot be loaded is taken away instead of showing a broken sign.
 */
export function GuideBody({ className, children }: { className?: string; children: ReactNode }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const drop = (e: Event) => { if (e.target instanceof HTMLImageElement) e.target.hidden = true; };
    // Failed before this ran: ask once more, because a picture still waiting for its turn can look the same.
    el.querySelectorAll('img').forEach((img) => {
      if (!img.complete || img.naturalWidth) return;
      const again = new window.Image();
      again.onerror = () => { img.hidden = true; };
      again.src = img.currentSrc || img.src;
    });
    el.addEventListener('error', drop, true);
    return () => el.removeEventListener('error', drop, true);
  }, []);

  const onClick = (e: MouseEvent) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target) return;
    const url = new URL(a.href, location.href);
    if (!/^https?:$/.test(url.protocol)) return; // an e-mail or a phone number: the customer stays here
    if (url.hash && url.href.split('#')[0] === location.href.split('#')[0]) {
      // A place on this page: through the router too, because it ignores Back to an entry the browser made itself.
      e.preventDefault();
      if (hasPlace(url.hash)) router.push(url.pathname + url.search + url.hash);
      return;
    }
    if (url.origin === location.origin && OURS.test(url.pathname)) {
      e.preventDefault();
      router.push(url.pathname + url.search + url.hash);
      return;
    }
    // Any other page loads fully; ScrollRestorer forgets this one then, so the browser keeps the place itself.
    history.scrollRestoration = 'auto';
    window.addEventListener('pageshow', () => { history.scrollRestoration = 'manual'; }, { once: true });
  };

  return <div ref={box} className={className} onClick={onClick}>{children}</div>;
}
