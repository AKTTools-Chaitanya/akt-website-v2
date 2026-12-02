import type { Metadata } from 'next';
import Link from 'next/link';
import { buildMetadata } from '@/lib/seo';
import { LegalLayout, H2, P, UL, ReviewNote } from '@/components/LegalLayout';

export const metadata: Metadata = buildMetadata({
  title: 'Returns & Refunds',
  description: 'Akinfo Tools cancellation, replacement and refund policy — wallet and bank refunds, damaged or faulty items, and product variation.',
  path: '/return-policy',
});

/**
 * Reuses ONLY the clear, product-relevant terms from akinfotools.com/refund-policy. The legacy page
 * also contains generic services-business template text ("services / projects / service period") and
 * an unrelated data block — both are outdated/contradictory for a products store and are deliberately
 * NOT reproduced; they are flagged for owner review instead (see the ReviewNote and the Phase 3 report).
 */
export default function ReturnPolicyPage() {
  return (
    <LegalLayout title="Returns & Refunds" intro={<p>How cancellations, replacements and refunds work for orders placed with Akinfo Tools.</p>}>
      <section>
        <H2>Product appearance &amp; measurement</H2>
        <UL>
          <li><strong>Colour &amp; shade:</strong> the actual colour and shade may differ slightly from the images on your screen, due to monitor calibration, lighting during photography, and dye-lot or batch differences. This is common and is not a defect.</li>
          <li><strong>Size &amp; measurement:</strong> all dimensions are approximate and for reference. Due to manufacturing tolerance and batch variance, actual dimensions may vary by up to &plusmn;3% from the listed specifications.</li>
          <li><strong>Images:</strong> product images are illustrative and may show props or accessories not included unless explicitly listed. Please read the full product description before ordering.</li>
        </UL>
      </section>

      <section>
        <H2>Cancelling an order</H2>
        <UL>
          <li>You can cancel an order while its status is still <strong>&ldquo;pending&rdquo;</strong> or <strong>&ldquo;on review&rdquo;</strong>.</li>
          <li>The cancel option is available to registered customers (it is not available with guest checkout).</li>
          <li>To cancel, please <Link href="/contact-us" className="text-ink underline hover:text-brand">contact us</Link>.</li>
        </UL>
      </section>

      <section>
        <H2>Damaged, faulty or warranty replacement</H2>
        <P>If an item arrives physically damaged or faulty, or qualifies for warranty/guarantee replacement, please contact us. For replacements, transportation charges are borne by the customer.</P>
      </section>

      <section>
        <H2>Refunds</H2>
        <P>There are two ways to receive a refund:</P>
        <UL>
          <li><strong>Refund to wallet:</strong> you receive the full refund amount in your wallet with no deduction, usable for future shopping. Processing time: within 24 hours.</li>
          <li><strong>Refund to source (bank account):</strong> the amount is returned to your original payment source, subject to a deduction of 3% of the transaction value. Processing time: 5&ndash;10 working days.</li>
        </UL>
        <P>After an order is successfully cancelled, refunds are made within 7 working days from the date of cancellation. If you paid by card, the refund is issued to the original card; payment-gateway payments are refunded to the same account.</P>
        <ReviewNote>
          This page reflects the cancellation-and-replacement terms published by Akinfo Tools. A clear time window for returning a non-defective item (change of mind) is not stated in the source and needs owner confirmation before launch; the source also contains unrelated services-business wording that has been omitted here. See <Link href="/contact-us" className="text-ink underline hover:text-brand">Contact us</Link> for help with any specific order.
        </ReviewNote>
      </section>

      <section>
        <P>Returns and refunds form part of our <Link href="/terms-conditions" className="text-ink underline hover:text-brand">Terms &amp; Conditions</Link>. See also <Link href="/shipping-payment-policy" className="text-ink underline hover:text-brand">Shipping &amp; Payment</Link>.</P>
      </section>
    </LegalLayout>
  );
}
