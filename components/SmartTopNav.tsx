'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Desktop top navigation (lg+): Home · All Categories · Shop by Brand on the left, Track Order ·
 * Support on the right. The entry for the page you're on is HIDDEN, so the bar always shows where to
 * go next and Home stays one click away. On a category/subcategory page nothing is hidden (you can
 * step up to All Categories or Home). Account + Cart live in the header; on mobile the bottom tab bar
 * handles navigation, so this bar is desktop-only.
 */
type Item = { key: string; label: string; href: string; icon: keyof typeof ICON };

const LEFT: Item[] = [
  { key: 'home', label: 'Home', href: '/', icon: 'home' },
  { key: 'categories', label: 'All Categories', href: '/categories', icon: 'grid' },
  { key: 'brands', label: 'Shop by Brand', href: '/brands', icon: 'tag' },
];
const RIGHT: Item[] = [
  { key: 'orders', label: 'Track Order', href: '/account', icon: 'truck' },
  { key: 'support', label: 'Support', href: '/contact-us', icon: 'help' },
];

/** Which nav entry is "current" (hidden). A category/subcategory listing hides nothing — you can step up. */
function currentKey(path: string): string | null {
  if (path === '/') return 'home';
  if (path.startsWith('/product-category')) return null;
  if (path === '/categories') return 'categories';
  if (path === '/brands') return 'brands';
  if (path === '/contact-us') return 'support';
  return null;
}

export function SmartTopNav() {
  const path = usePathname();
  const cur = currentKey(path);

  const render = (it: Item) =>
    it.key === cur ? null : (
      <Link
        key={it.key}
        href={it.href}
        className={`inline-flex items-center gap-2 whitespace-nowrap px-4 py-3 text-sm font-bold transition ${
          it.key === 'home' ? 'text-brand hover:text-brand-700' : 'text-ink-soft hover:text-brand'
        }`}
      >
        <span className="text-current" aria-hidden>
          {ICON[it.icon]}
        </span>
        {it.label}
      </Link>
    );

  return (
    <nav aria-label="Primary" className="hidden border-y border-surface-border bg-surface lg:block">
      <div className="container-x flex items-center gap-0.5">
        {LEFT.map(render)}
        <span className="ml-auto flex items-center gap-0.5">
          {RIGHT.map((it) =>
            it.key === cur ? null : (
              <Link key={it.key} href={it.href} className="inline-flex items-center gap-2 whitespace-nowrap px-4 py-3 text-[13px] font-semibold text-ink-muted transition hover:text-brand">
                <span aria-hidden>{ICON[it.icon]}</span>
                {it.label}
              </Link>
            ),
          )}
        </span>
      </div>
    </nav>
  );
}

const S = { className: 'h-[18px] w-[18px]', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
const ICON = {
  home: (<svg {...S}><path d="M4 11l8-7 8 7M6 10v9h12v-9" /></svg>),
  grid: (<svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="8" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /><rect x="13" y="13" width="8" height="8" rx="2" /></svg>),
  tag: (<svg {...S}><path d="M20.6 13.3 13.3 20.6a1.9 1.9 0 0 1-2.7 0l-7-7a1.9 1.9 0 0 1-.6-1.4V5a2 2 0 0 1 2-2h7.2c.5 0 1 .2 1.4.6l7 7a1.9 1.9 0 0 1 .6 2.7Z" /><circle cx="7.5" cy="7.5" r="1.1" fill="currentColor" stroke="none" /></svg>),
  truck: (<svg {...S}><path d="M3 6h11v9H3zM14 9h4l3 3v3h-7z" /><circle cx="7" cy="18" r="1.5" /><circle cx="17.5" cy="18" r="1.5" /></svg>),
  help: (<svg {...S}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 0 1 4.5 1.5c0 1.5-2 1.8-2 3" /><path d="M12 17h.01" /></svg>),
} as const;
