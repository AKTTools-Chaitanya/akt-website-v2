import type { Metadata } from 'next';
import Link from 'next/link';
import { JsonLd } from '@/components/JsonLd';
import { LegalLayout, H2, P } from '@/components/LegalLayout';
import { faqs } from '@/lib/faq';
import { buildMetadata, faqSchema } from '@/lib/seo';

export const metadata: Metadata = buildMetadata({
  title: 'Frequently Asked Questions',
  description: 'Answers about ordering from Akinfo Tools: payment, minimum order, GST, shipping, tracking, cancellations, returns and refunds.',
  path: '/faq',
});

export default function FaqPage() {
  return (
    <LegalLayout title="Frequently Asked Questions" intro={<p>Quick answers about ordering from Akinfo Tools.</p>}>
      <JsonLd data={[faqSchema(faqs)]} />
      {faqs.map((f) => (
        <section key={f.question}>
          <H2>{f.question}</H2>
          <P>
            {f.answer}
          </P>
          {f.links && (
            <p className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1.5">
              {f.links.map((l) => (
                <Link key={l.href} href={l.href} className="text-ink underline hover:text-brand">{l.label}</Link>
              ))}
            </p>
          )}
        </section>
      ))}
    </LegalLayout>
  );
}
