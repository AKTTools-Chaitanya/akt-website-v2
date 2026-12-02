import type { Metadata } from 'next';
import Link from 'next/link';
import { buildMetadata } from '@/lib/seo';
import { LegalLayout, H2, P, UL, ReviewNote } from '@/components/LegalLayout';

export const metadata: Metadata = buildMetadata({
  title: 'Shipping & Payment',
  description: 'How payment and delivery work for orders placed with Akinfo Tools — all-inclusive pricing, secure payments and dispatch across India.',
  path: '/shipping-payment-policy',
});

/**
 * Akinfo Tools has NO single legacy "shipping & payment" page (all URL variants 404). This page is
 * composed only from facts verified across the company's own /about and /terms pages and this site's
 * checkout. Specific delivery charges and timelines are NOT published on the source and are therefore
 * flagged for owner confirmation rather than invented.
 */
export default function ShippingPaymentPage() {
  return (
    <LegalLayout title="Shipping & Payment" intro={<p>How payment and delivery work for orders placed with Akinfo Tools.</p>}>
      <section>
        <H2>Pricing &amp; taxes</H2>
        <UL>
          <li>Prices are shown in Indian Rupees (&#8377;) and are <strong>inclusive of all taxes</strong> &mdash; the price you see is what you pay, with no hidden charges.</li>
          <li>Prices may change without notice until an order is confirmed. Applicable taxes are charged as required by law, and a GST invoice is available.</li>
        </UL>
      </section>

      <section>
        <H2>Payment methods</H2>
        <P>You can pay online using <strong>UPI, cards, net banking and wallets</strong>. Payments are processed securely by third-party payment providers; we do not receive or store your complete card or banking credentials &mdash; only a transaction reference, the amount, and whether the payment succeeded.</P>
      </section>

      <section>
        <H2>Order confirmation</H2>
        <P>An order placed on the website or app is an offer to purchase; a contract is formed only when we confirm the order. We may decline or cancel an order where an item is unavailable, where a pricing or description error has occurred, or where an order appears fraudulent &mdash; any amount already paid for a cancelled order is refunded.</P>
      </section>

      <section>
        <H2>Dispatch &amp; delivery</H2>
        <UL>
          <li>Every product is inspected before dispatch.</li>
          <li>We ship across India through courier partners, who deliver to your address and may contact you to coordinate delivery.</li>
        </UL>
        <ReviewNote>
          Specific delivery charges, any free-shipping threshold and delivery time estimates are not published on the Akinfo Tools website and are <strong>to be confirmed by the owner</strong> before launch. The exact charge for your order and address is always shown at checkout before you pay.
        </ReviewNote>
      </section>

      <section>
        <P>Need to cancel or return something? See <Link href="/return-policy" className="text-ink underline hover:text-brand">Returns &amp; Refunds</Link>. Full terms are in our <Link href="/terms-conditions" className="text-ink underline hover:text-brand">Terms &amp; Conditions</Link>.</P>
      </section>
    </LegalLayout>
  );
}
