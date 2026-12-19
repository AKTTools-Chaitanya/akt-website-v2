/**
 * Why Shop with AKT — the New App's closing trust row (home/blocks.tsx WhyShopBlock, copy in
 * shellContent.ts WHY_SHOP), ported so the website's Home closes on the same quiet reassurance the
 * app does instead of ending on newsletter/SEO chrome. Three supportable benefits, no fourth:
 * the app deliberately dropped a "WhatsApp support" tile ("AKT does not run WhatsApp support"),
 * so we do not invent one here either.
 */
const ITEMS = [
  {
    title: 'Genuine Products', sub: 'Sourced direct',
    icon: <path d="M12 3l7 3v5c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6l7-3z M9 12l2 2 4-4" />,
  },
  {
    title: 'Secure Payments', sub: 'Every order',
    icon: <><path d="M7 10V7a5 5 0 0110 0v3" /><rect x="5" y="10" width="14" height="10" rx="2" /></>,
  },
  {
    title: 'Fast Delivery', sub: 'Across India',
    icon: <><path d="M3 7h11v8H3zM14 10h4l3 3v2h-7z" /><circle cx="7.5" cy="17.5" r="1.6" /><circle cx="17.5" cy="17.5" r="1.6" /></>,
  },
] as const;

export function WhyShop() {
  return (
    <section className="container-x mt-10 sm:mt-12">
      <div className="mb-4">
        <div className="text-eyebrow font-bold uppercase text-ink-soft">Our promise</div>
        <h2 className="font-display text-[22px] font-bold leading-7 tracking-[-0.01em] text-ink sm:text-2xl">Why Shop with AKT</h2>
      </div>
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        {ITEMS.map((it) => (
          <div key={it.title} className="flex flex-col items-center gap-2 rounded-2xl border border-surface-border bg-surface p-4 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand/[0.08] text-brand">
              <svg className="h-[22px] w-[22px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{it.icon}</svg>
            </span>
            <span className="text-[12.5px] font-semibold leading-tight text-ink sm:text-[13px]">{it.title}</span>
            <span className="text-[11px] text-ink-muted sm:text-[11.5px]">{it.sub}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
