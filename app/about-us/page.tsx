import type { Metadata } from 'next';
import Link from 'next/link';
import { buildMetadata } from '@/lib/seo';
import { LegalLayout, H2, P, UL } from '@/components/LegalLayout';

export const metadata: Metadata = buildMetadata({
  title: 'About Us',
  description: 'Akinfo Tools Private Limited — a leading Indian supplier of mobile repairing tools and genuine smartphone spare parts, based in Karol Bagh, New Delhi.',
  path: '/about-us',
});

// Content reused faithfully from akinfotools.com/about (the company's own About page).
export default function AboutPage() {
  return (
    <LegalLayout
      title="About Us"
      intro={
        <p>
          Akinfo Tools Private Limited is one of India&rsquo;s leading suppliers of mobile repairing tools and smartphone
          spare parts. From our base in Karol Bagh, New Delhi &mdash; the heart of India&rsquo;s mobile repair market &mdash; we
          supply repair professionals, service centres and shop owners across the country, at both wholesale and retail prices.
        </p>
      }
    >
      <section>
        <P>
          Our catalogue covers everything a repair bench needs: OCA lamination machines, LCD separating machines, SMD rework
          stations, soldering equipment, microscopes, ultrasonic cleaners, power supplies, opening tools, adhesives and
          consumables &mdash; alongside spare parts for all major smartphone brands. We stock genuine products from trusted
          brands like Mechanic, Sunshine, RELIFE, 2UUL and Quick.
        </P>
        <P>
          Every order ships across India with transparent pricing &mdash; the price you see includes all taxes, with no hidden
          charges. Each product passes through inspection before dispatch, and if anything arrives damaged or faulty, our
          replacement and support team is available all year round. You can shop on this website or through our Android app on
          Google Play.
        </P>
      </section>

      <section>
        <H2>Why buy from Akinfo Tools?</H2>
        <UL>
          <li>Mobile repairing tools and spare parts, in stock and ready to ship.</li>
          <li>Genuine products from leading brands &mdash; Mechanic, Sunshine, RELIFE, 2UUL, Quick and more.</li>
          <li>Wholesale pricing for shops and service centres; retail-friendly for individual technicians.</li>
          <li>All-inclusive prices &mdash; taxes included, no hidden charges.</li>
          <li>Delivery across India.</li>
          <li>Every product inspected before dispatch.</li>
          <li>Replacement support if your product arrives damaged or faulty.</li>
          <li>Customer support by phone, WhatsApp and email.</li>
        </UL>
      </section>

      <section>
        <H2>Repair training &mdash; Ak Info Institute</H2>
        <P>
          Alongside the store, our training wing Ak Info Institute teaches mobile and laptop chip-level repairing &mdash; from
          basics to advanced board-level work &mdash; with practical-first classes, experienced faculty, flexible batch timings
          and certification on completion. Students receive placement assistance and business-setup guidance.
        </P>
      </section>

      <section>
        <P>
          Questions about a product or an order? See our <Link href="/contact-us" className="text-ink underline hover:text-brand">Contact page</Link>,
          or read our <Link href="/shipping-payment-policy" className="text-ink underline hover:text-brand">Shipping &amp; Payment</Link> and{' '}
          <Link href="/return-policy" className="text-ink underline hover:text-brand">Returns &amp; Refunds</Link> policies.
        </P>
      </section>
    </LegalLayout>
  );
}
