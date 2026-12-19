import Link from 'next/link';
import { SetMobileTitle } from '@/lib/mobile-header';

/**
 * Shared account-page header — the New App's compact account chrome, applied consistently.
 *
 * On phones (<sm) this renders nothing visible: the global MobileTopBar already shows a single
 * back + page-title row (exactly like the New App's account screens), so a breadcrumb and a hero
 * heading here would just restack the same words and eat the top of the screen. It still PUBLISHES
 * the title via <SetMobileTitle>, so account routes that aren't in MobileTopBar's static title map
 * (wishlist, wallet, support, delete, …) show their real name in the top bar instead of falling back
 * to "AKTTOOLS".
 *
 * On tablet / desktop (≥sm) it renders the familiar breadcrumb + heading (+ optional subtitle),
 * unchanged from before — desktop was already right.
 *
 * `crumb` defaults to `title`; pass it only where the breadcrumb's last label differs from the
 * heading (e.g. "Wishlist" crumb under a "My Wishlist" heading), so desktop text stays identical.
 */
export function AccountPageHeader({
  title,
  subtitle,
  crumb,
}: {
  title: string;
  subtitle?: string;
  crumb?: string;
}) {
  return (
    <>
      <SetMobileTitle title={title} />
      <div className="hidden sm:block">
        <nav className="mb-3 flex items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
          <Link href="/account" className="hover:text-brand-700">My Account</Link>
          <span>/</span>
          <span className="text-ink-soft">{crumb ?? title}</span>
        </nav>
        <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">{title}</h1>
        {subtitle ? <p className="mt-1.5 text-sm text-ink-muted">{subtitle}</p> : null}
      </div>
    </>
  );
}
