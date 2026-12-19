import type { ReactNode } from 'react';
import type { PdpSpec, PdpBlock } from '@/lib/product-detail';
import { Prose, SpecTable, FeatureList, BlockList, AttrTable } from '@/components/ProductContent';

/**
 * The PDP's long-form product information, STACKED — one section after another, each under its own
 * heading — exactly as the New App's ProductScreen presents it (About this product → Key
 * specifications → Key features → Additional details), rather than the tabs/accordions the website
 * used before. Everything is server-rendered and always in the DOM (no tab hides a panel), so the
 * full content stays crawlable for SEO/AI while reading as one continuous page like the app.
 *
 * Section vocabulary matches the app verbatim. "Additional information" (structured Brand/SKU/
 * Weight/Dimensions metadata) is a website-only table with no app equivalent; it stays last, after
 * the merchandiser's own rich copy, and is clearly a separate, factual block.
 */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-surface-border pt-8 first:border-t-0 first:pt-0">
      <h2 className="text-lg font-semibold tracking-tight text-ink">{title}</h2>
      <div className="mt-4 max-w-3xl">{children}</div>
    </section>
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
  const hasAbout = !!description;
  const anything = hasAbout || specs.length > 0 || features.length > 0 || sections.length > 0 || attrs.length > 0;
  if (!anything) return null;

  return (
    <div className="mt-12 space-y-8">
      {hasAbout && (
        <Section title="About this product">
          <Prose text={description} />
        </Section>
      )}
      {specs.length > 0 && (
        <Section title="Key specifications">
          <SpecTable specs={specs} />
        </Section>
      )}
      {features.length > 0 && (
        <Section title="Key features">
          <FeatureList items={features} />
        </Section>
      )}
      {sections.length > 0 && (
        <Section title="Additional details">
          <BlockList blocks={sections} />
        </Section>
      )}
      {attrs.length > 0 && (
        <Section title="Additional information">
          <AttrTable rows={attrs} />
        </Section>
      )}
    </div>
  );
}
