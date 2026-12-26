import type { Metadata } from 'next';
import Link from 'next/link';
import { buildMetadata } from '@/lib/seo';
import { returnPolicy } from '@/lib/legal';
import { LegalLayout, H2, P, UL } from '@/components/LegalLayout';

export const metadata: Metadata = buildMetadata({
  title: 'Returns & Refunds',
  description: 'Akinfo Tools return, cancellation, replacement and refund policy — reporting a problem, wallet and bank refunds, damaged or faulty items, and product variation.',
  path: '/return-policy',
});

/**
 * Reuses ONLY the clear, product-relevant terms from akinfotools.com/refund-policy. The legacy page
 * also contains generic services-business template text ("services / projects / service period") and
 * an unrelated data block — both are outdated/contradictory for a products store and are deliberately
 * NOT reproduced. The return window and who pays transport were confirmed by the owner (26 Dec 2026).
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
        <H2>Returning an item</H2>
        <UL>
          <li>If there is a problem with your item, please <Link href="/contact-us" className="text-ink underline hover:text-brand">contact us</Link> within <strong>{returnPolicy.reportHours} hours of delivery</strong> with your order number.</li>
          <li>Please send the item back within <strong>{returnPolicy.sendBackDays} days</strong> of reporting the problem.</li>
          <li>We do not accept returns if you change your mind.</li>
          <li>Return transportation charges are paid by the customer.</li>
        </UL>
      </section>

      <section>
        <H2>Damaged, faulty or warranty replacement</H2>
        <P>If an item arrives physically damaged or faulty, please report it within {returnPolicy.reportHours} hours of delivery, as above. If it qualifies for warranty/guarantee replacement, please contact us. For replacements, transportation charges are borne by the customer.</P>
      </section>

      <section>
        <H2>Refunds</H2>
        <P>For a returned item, we first receive it at our warehouse and check it. Your refund is then made within <strong>{returnPolicy.refundDays}</strong>, whether it goes to your wallet or your bank. Small refunds, such as shipping charges, can be made the same day.</P>
        <P>There are two ways to receive a refund:</P>
        <UL>
          <li><strong>Refund to wallet:</strong> you receive the full refund amount in your wallet with no deduction, usable for future shopping.</li>
          <li><strong>Refund to source (bank account):</strong> the amount is returned to your original payment source, subject to a deduction of 3% of the transaction value.</li>
        </UL>
        <P>After an order is successfully cancelled, refunds are made within 7 working days from the date of cancellation. If we cancel your order, for example because an item is out of stock, you get the <strong>full amount</strong> back with no deduction, to your wallet or your bank. If you paid by card, the refund is issued to the original card; payment-gateway payments are refunded to the same account.</P>
      </section>

      <section>
        <P>Returns and refunds form part of our <Link href="/terms-conditions" className="text-ink underline hover:text-brand">Terms &amp; Conditions</Link>. See also <Link href="/shipping-payment-policy" className="text-ink underline hover:text-brand">Shipping &amp; Payment</Link>.</P>
      </section>
    </LegalLayout>
  );
}
