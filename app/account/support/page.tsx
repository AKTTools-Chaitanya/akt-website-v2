import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Help & Support',
  robots: { index: false, follow: false },
};

/**
 * Help & Support landing (Option A) — mirrors the New App HelpScreen: three entry cards and nothing
 * fetched. Track an order reuses the existing orders/tracking. "Get support" is disabled ("Coming
 * soon") until Phase 2 ships the create flow, so no broken action is exposed.
 */
const icon = (d: string) => (
  <svg className="h-[21px] w-[21px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
const D = {
  truck: 'M3 7h11v8H3zM14 10h4l3 3v2h-7zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-5.4A8 8 0 1 1 21 12z',
  doc: 'M8 3h6l4 4v14H6V5a2 2 0 0 1 2-2zM14 3v4h4M9 13h6M9 17h6',
};

export default function SupportLandingPage() {
  return (
    <div className="container-x py-8">
      <nav className="mb-3 flex items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
        <Link href="/account" className="hover:text-brand-700">My Account</Link>
        <span>/</span>
        <span className="text-ink-soft">Help &amp; Support</span>
      </nav>
      <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">Help &amp; Support</h1>
      <p className="mt-1.5 text-sm text-ink-muted">Track an order or raise a support request about a product, order or payment.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* Track an order — reuses the existing orders + tracking */}
        <Link href="/account/orders" className="group flex items-start gap-3.5 rounded-2xl border border-surface-border bg-surface p-5 transition hover:border-ink/20 hover:shadow-card">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-alt text-brand">{icon(D.truck)}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-ink">Track an order</span>
            <span className="mt-0.5 block text-xs text-ink-muted">Follow the status of your shipment</span>
          </span>
          <span aria-hidden className="text-ink-muted transition group-hover:translate-x-0.5">›</span>
        </Link>

        {/* Get support — disabled until Phase 2 */}
        <div className="flex items-start gap-3.5 rounded-2xl border border-surface-border bg-surface p-5 opacity-80" aria-disabled title="Coming soon">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-alt text-ink-muted">{icon(D.chat)}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-ink-soft">Get support</span>
            <span className="mt-0.5 block text-xs text-ink-muted">Tell us about a product, order or payment issue</span>
          </span>
          <span className="rounded-full bg-surface-strong px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-ink-muted">Soon</span>
        </div>

        {/* My support requests */}
        <Link href="/account/support/requests" className="group flex items-start gap-3.5 rounded-2xl border border-surface-border bg-surface p-5 transition hover:border-ink/20 hover:shadow-card">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-alt text-brand">{icon(D.doc)}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-ink">My support requests</span>
            <span className="mt-0.5 block text-xs text-ink-muted">View requests you&apos;ve already raised</span>
          </span>
          <span aria-hidden className="text-ink-muted transition group-hover:translate-x-0.5">›</span>
        </Link>
      </div>
    </div>
  );
}
