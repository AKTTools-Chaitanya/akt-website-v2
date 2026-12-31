import type { Metadata } from 'next';
import Link from 'next/link';
import { SearchSheet } from '@/components/SearchSheet';

export const metadata: Metadata = { title: 'Page not found' };

const LINKS = [
  { label: 'All categories', href: '/categories' },
  { label: 'Shop by brand', href: '/brands' },
  { label: 'Best sellers', href: '/collections/best-sellers' },
  { label: 'New arrivals', href: '/collections/new-arrivals' },
];

/** Every wrong address (still a real 404). Plain links only: Next sends this page's content along with every page. */
export default function NotFound() {
  return (
    <div className="container-x py-10 sm:py-16">
      <div className="mx-auto max-w-xl sm:text-center">
        <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">We could not find this page</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">
          It may have moved, or the address may have a mistake. Try a search, or start here.
        </p>
        <div className="mt-5 sm:hidden"><SearchSheet variant="pill" /></div>
        <ul className="mt-5 grid grid-cols-2 gap-3">
          {LINKS.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="flex min-h-14 items-center justify-center rounded-2xl border border-surface-border bg-surface px-3 text-center text-[15px] font-bold text-ink transition hover:text-brand">{l.label}</Link>
            </li>
          ))}
        </ul>
        <Link href="/" className="mt-5 flex min-h-12 items-center justify-center rounded-xl bg-brand px-5 text-[15px] font-bold text-white transition hover:bg-brand-700">Go to the home page</Link>
      </div>
    </div>
  );
}
