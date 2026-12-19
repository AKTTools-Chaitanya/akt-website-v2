/**
 * AK Info — the New App's closing card (home/blocks.tsx CommunityCta, copy in shellContent.ts
 * COMMUNITY), pointing at AKT's training institute on akinfo.in. This is the one Home block that
 * leaves the site (an external link), exactly as it is the one app block that opens a browser.
 *
 * Owner-supplied copy, kept VERBATIM, the Hindi sentence included — it is a claim about AKT's own
 * business, not ours to paraphrase or translate. Structure mirrors the app: a tinted head band with
 * the mark + eyebrow, the headline with the brand set in red and the claim in ink, the promise, the
 * four pillars as pills, and one solid-red action.
 */
const COMMUNITY = {
  eyebrow: 'Training institute',
  brand: 'AK Info',
  title: 'AK Info - India’s Trusted Mobile Laptop Repair Institute',
  sub: 'हमारा वादा है – Quality Training, Practical Learning and Career Growth. हम सिर्फ कोर्स नहीं देते, हम आपको रोजगार और उन्नति का रास्ता दिखाते हैं।',
  pillars: ['Skill', 'Upgrade', 'Earn', 'Succeed'],
  cta: 'Learn more',
  href: 'https://akinfo.in/',
} as const;

export function AkInfoCta() {
  return (
    <section className="container-x mt-10 sm:mt-12">
      <a
        href={COMMUNITY.href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`${COMMUNITY.title}. ${COMMUNITY.cta}`}
        className="block overflow-hidden rounded-2xl border border-surface-border bg-surface transition hover:border-ink-muted"
      >
        <div className="flex items-center gap-2.5 border-b border-surface-border bg-surface-alt px-4 py-3 sm:px-5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white">
            <svg className="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M3 9l9-4 9 4-9 4-9-4z" /><path d="M7 11v4.5c0 1 2.2 2 5 2s5-1 5-2V11" /><path d="M21 9v4" />
            </svg>
          </span>
          <span className="text-eyebrow font-bold uppercase tracking-wide text-brand">{COMMUNITY.eyebrow}</span>
        </div>

        <div className="p-4 sm:p-5">
          {/* One sentence, two colours — brand in red, the rest in ink, like the hero headline. */}
          <h2 className="font-display text-xl font-bold leading-snug tracking-[-0.01em] text-ink sm:text-2xl">
            <span className="text-brand">{COMMUNITY.brand}</span>{COMMUNITY.title.slice(COMMUNITY.brand.length)}
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{COMMUNITY.sub}</p>

          <div className="mt-3.5 flex flex-wrap gap-2">
            {COMMUNITY.pillars.map((p) => (
              <span key={p} className="rounded-full bg-brand/[0.08] px-3 py-1 text-[12px] font-bold text-brand">{p}</span>
            ))}
          </div>

          <span className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-white">
            {COMMUNITY.cta}
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </span>
        </div>
      </a>
    </section>
  );
}
