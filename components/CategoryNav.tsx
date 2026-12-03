'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Sheet } from '@/components/ui/Sheet';
import type { NavCategory } from '@/lib/catalog';

/**
 * ONE responsive category navigator over the shared taxonomy (`getCategoryNav`) — not two surfaces.
 *   - Desktop (≥lg): a horizontal bar of top categories; hover OR keyboard-focus opens a mega-panel of
 *     that category's subcategories (+ "All of <category>").
 *   - Mobile/tablet (<lg): a compact "Shop by category" button opening a progressive drill-down in the
 *     shared Sheet (categories → subcategories → navigate), with Back.
 * It surfaces the TWO levels the product API can actually filter (category/subcategory); ordering is the
 * API's. The 3rd level is intentionally not a browse target here (see lib/catalog `getCategoryNav`).
 */
export function CategoryNav({ items }: { items: NavCategory[] }) {
  if (!items.length) return null;
  return (
    <div className="border-b border-surface-border bg-surface">
      <DesktopBar items={items} />
      <MobileTrigger items={items} />
    </div>
  );
}

// ─── Desktop mega-menu ──────────────────────────────────────────────────────────────────────────
function DesktopBar({ items }: { items: NavCategory[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const close = () => setOpenId(null);
  // The header (and this client component) persists across navigations, so the open mega-panel would
  // otherwise linger over the destination page. Close it whenever the route changes.
  const pathname = usePathname();
  useEffect(() => setOpenId(null), [pathname]);

  return (
    <nav
      aria-label="Product categories"
      className="container-x relative hidden lg:block"
      onMouseLeave={close}
      onBlur={(e) => {
        // Close when focus leaves the whole nav (keyboard tab-out).
        if (!e.currentTarget.contains(e.relatedTarget as Node)) close();
      }}
    >
      <ul className="flex flex-wrap items-center gap-x-1">
        {items.map((c) => {
          const open = openId === c.id;
          const has = c.subcategories.length > 0;
          return (
            <li key={c.id} onMouseEnter={() => setOpenId(has ? c.id : null)}>
              <Link
                href={c.href}
                aria-haspopup={has || undefined}
                aria-expanded={has ? open : undefined}
                onClick={close}
                onFocus={() => setOpenId(has ? c.id : null)}
                onKeyDown={(e) => e.key === 'Escape' && close()}
                className={`flex items-center gap-1 rounded-md px-3 py-2.5 text-[13px] font-medium transition ${
                  open ? 'text-brand' : 'text-ink-soft hover:text-ink'
                }`}
              >
                {c.name}
                {has && (
                  <svg className={`h-3 w-3 transition ${open ? 'rotate-180 text-brand' : 'text-ink-muted'}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
                )}
              </Link>

              {open && has && (
                <div
                  className="absolute inset-x-0 top-full z-50 rounded-b-2xl border-x border-b border-surface-border bg-surface p-5 shadow-hover"
                  role="group"
                  aria-label={c.name}
                >
                  <Link href={c.href} onClick={close} className="mb-3 inline-block text-sm font-semibold text-brand hover:underline">
                    All of {c.name} →
                  </Link>
                  <ul className="grid grid-cols-2 gap-x-6 gap-y-1.5 md:grid-cols-3 xl:grid-cols-4">
                    {c.subcategories.map((s) => (
                      <li key={s.id}>
                        <Link href={s.href} onClick={close} className="block rounded px-1 py-1 text-[13px] text-ink-soft hover:text-brand">
                          {s.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

// ─── Mobile / tablet drill-down ───────────────────────────────────────────────────────────────────
function MobileTrigger({ items }: { items: NavCategory[] }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<NavCategory | null>(null);
  const closeAll = () => { setOpen(false); setActive(null); };
  // Close the drill-down drawer on any route change (back/forward included), so it never lingers.
  const pathname = usePathname();
  useEffect(() => { setOpen(false); setActive(null); }, [pathname]);

  return (
    <div className="container-x lg:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="flex items-center gap-2 py-2.5 text-[13px] font-semibold text-ink"
      >
        <svg className="h-[18px] w-[18px] text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="4" width="7" height="7" rx="1.6" /><rect x="13" y="4" width="7" height="7" rx="1.6" /><rect x="4" y="13" width="7" height="7" rx="1.6" /><rect x="13" y="13" width="7" height="7" rx="1.6" /></svg>
        Shop by category
        <svg className="h-3 w-3 text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg>
      </button>

      <Sheet open={open} onClose={closeAll} variant="drawer" labelledBy="catnav-title">
        <header className="flex items-center gap-2 border-b border-surface-border px-4 py-4">
          {active ? (
            <button type="button" onClick={() => setActive(null)} aria-label="Back to all categories" className="rounded p-1 text-ink-muted hover:text-ink">
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
            </button>
          ) : null}
          <h2 id="catnav-title" className="flex-1 text-base font-semibold text-ink">{active ? active.name : 'Shop by category'}</h2>
          <button type="button" onClick={closeAll} aria-label="Close" className="rounded p-1 text-ink-muted hover:text-ink">
            <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        <div className="flex-1 overflow-y-auto">
          {active ? (
            <ul className="divide-y divide-surface-border">
              <li>
                <Link href={active.href} onClick={closeAll} className="block px-4 py-3.5 text-sm font-semibold text-brand">
                  All of {active.name}
                </Link>
              </li>
              {active.subcategories.map((s) => (
                <li key={s.id}>
                  <Link href={s.href} onClick={closeAll} className="block px-4 py-3.5 text-sm text-ink active:text-brand">
                    {s.name}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="divide-y divide-surface-border">
              {items.map((c) =>
                c.subcategories.length > 0 ? (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => setActive(c)}
                      className="flex w-full items-center justify-between px-4 py-3.5 text-left text-sm font-medium text-ink active:text-brand"
                    >
                      {c.name}
                      <svg className="h-4 w-4 text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg>
                    </button>
                  </li>
                ) : (
                  <li key={c.id}>
                    <Link href={c.href} onClick={closeAll} className="block px-4 py-3.5 text-sm font-medium text-ink active:text-brand">
                      {c.name}
                    </Link>
                  </li>
                ),
              )}
            </ul>
          )}
        </div>
      </Sheet>
    </div>
  );
}
