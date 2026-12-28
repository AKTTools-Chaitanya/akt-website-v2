import type { ReactNode } from 'react';
import type { PdpSpec, PdpBlock } from '@/lib/product-detail';
import { splitFaq } from '@/lib/product-faq';
import { Prose, SpecTable, BlockList } from '@/components/ProductContent';
import { ProductFeatures } from '@/components/ProductFeatures';

/**
 * The product's own text, full width: one "About this product" card (text, features in two columns, specifications,
 * the rest of the text, then the facts in a row) and, only where the product has them, its questions and answers.
 * Server-rendered and always in the HTML, also what is folded, so Google reads everything. A part without
 * content leaves no heading and no gap.
 */
const CARD = 'rounded-2xl border border-surface-border bg-surface p-4 sm:p-6 lg:p-7';

function Part({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="border-t border-surface-border pt-5 first:border-t-0 first:pt-0">
      {title && <h3 className="mb-3 text-base font-bold text-ink">{title}</h3>}
      {children}
    </div>
  );
}

export function ProductSections({
  description,
  specs,
  features,
  sections,
  attrs,
}: {
  description: string | null;
  specs: PdpSpec[];
  features: string[];
  sections: PdpBlock[];
  attrs: PdpSpec[];
}) {
  const { faq, rest } = splitFaq(sections);
  if (!description && !specs.length && !features.length && !sections.length && !attrs.length) return null;
  const before = !!description || specs.length > 0 || features.length > 0;
  // Two tables side by side from four rows on; the order goes down the left one first.
  const half = specs.length > 3 ? Math.ceil(specs.length / 2) : specs.length;

  return (
    <div className="mt-6 space-y-4 lg:mt-7 lg:space-y-7">
      <section className={CARD}>
        <h2 className="text-xl font-black leading-[26px] text-ink">About this product</h2>
        <div className="mt-4 space-y-5">
          {description && <Part><div className="max-w-[860px]"><Prose text={description} /></div></Part>}
          {features.length > 0 && <Part title="Key features"><ProductFeatures items={features} /></Part>}
          {specs.length > 0 && (
            <Part title="Key specifications">
              <div className="grid items-start gap-x-10 lg:grid-cols-2">
                <SpecTable specs={specs.slice(0, half)} />
                <SpecTable specs={specs.slice(half)} />
              </div>
            </Part>
          )}
          {rest.length > 0 && <Part title={before ? 'Additional details' : undefined}><div className="max-w-[860px]"><BlockList blocks={rest} /></div></Part>}
          {attrs.length > 0 && (
            <Part title="Product information">
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 lg:flex lg:flex-wrap lg:gap-x-14">
                {attrs.map((a) => (
                  <div key={a.label} className={`min-w-0 ${a.value.length > 40 ? 'col-span-2 max-w-[560px]' : ''}`}>
                    <dt className="text-[13px] text-ink-soft">{a.label}</dt>
                    <dd className="mt-1 break-words text-[15px] font-bold text-ink">{a.value}</dd>
                  </div>
                ))}
              </dl>
            </Part>
          )}
        </div>
      </section>

      {faq.length > 0 && (
        <section className={`${CARD} !pb-2`}>
          <h2 className="text-xl font-black leading-[26px] text-ink">Questions and answers</h2>
          <div className="mt-3.5">
            {faq.map((f, i) => (
              <details key={i} open={i === 0} className="group border-t border-surface-border">
                <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 py-2 text-[15px] font-bold text-ink [&::-webkit-details-marker]:hidden">
                  <h3 className="min-w-0 break-words">{f.q}</h3>
                  <span aria-hidden className="text-xl leading-none text-brand-700"><span className="group-open:hidden">+</span><span className="hidden group-open:inline">−</span></span>
                </summary>
                <div className="max-w-[860px] space-y-2 pb-3.5 text-[15px] leading-[22px] text-ink-soft">
                  {f.a.map((t, k) => <p key={k}>{t}</p>)}
                </div>
              </details>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
