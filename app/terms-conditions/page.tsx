import type { Metadata } from 'next';
import Link from 'next/link';
import { buildMetadata } from '@/lib/seo';
import { LegalLayout, H2, P } from '@/components/LegalLayout';
import { legal, LAST_UPDATED } from '@/lib/legal';

export const metadata: Metadata = buildMetadata({
  title: 'Terms & Conditions',
  description: 'The terms governing your use of the Akinfo Tools website and app — orders, payments, accounts, liability and governing law.',
  path: '/terms-conditions',
});

// Reproduced faithfully from akinfotools.com/terms (AK Info Tools' own Terms & Conditions).
export default function TermsPage() {
  return (
    <LegalLayout
      title="Terms & Conditions"
      updated={LAST_UPDATED}
      intro={<p>These Terms govern your use of this website and the Akinfo Tools app. By visiting, dealing or transacting here, you accept them.</p>}
    >
      <section>
        <H2>1. Acceptance of terms</H2>
        <P>By using this website you acknowledge that you have read, understood and accepted these Terms, which form a legally binding agreement between {legal.legalName} (&ldquo;Company&rdquo;) and you. If you do not agree, you must stop using the website. You also agree to abide by the Company&rsquo;s policies, including the <Link href="/privacy-policy" className="text-ink underline hover:text-brand">Privacy Policy</Link>.</P>
      </section>

      <section>
        <H2>2. About the service &amp; 3. Eligibility</H2>
        <P>The Company operates an online store supplying mobile phone spare parts, repair tools and related equipment to trade and business customers, through this website and the app. Any individual above 18 years of age, transacting in a legally acceptable currency and competent under the Indian Contract Act, 1872, may use the website. You are responsible for keeping your account credentials confidential and for all activity under your account, and you warrant that the information you provide is accurate.</P>
      </section>

      <section>
        <H2>4. User accounts</H2>
        <P>You must register with accurate, complete information; inaccurate or false information may result in suspension or cancellation of your account. You grant the Company a non-exclusive, royalty-free, worldwide licence to use the information you provide for operational purposes, handled strictly in accordance with the Privacy Policy and applicable law, including the DPDP Act, 2023.</P>
      </section>

      <section>
        <H2>5. Orders and payments</H2>
        <P>An order placed through the website or app is an offer to purchase; a contract is formed only when the Company confirms the order. Prices are shown in Indian Rupees and may change without notice until an order is confirmed; applicable taxes are charged as required by law. The Company may decline or cancel an order where an item is unavailable, a pricing or description error has occurred, or the order appears fraudulent &mdash; any amount already paid is refunded. Payments are processed by third-party payment providers; the Company does not receive or store complete card or banking credentials. Returns, refunds and cancellations are governed by the <Link href="/return-policy" className="text-ink underline hover:text-brand">Returns &amp; Refunds Policy</Link>, which forms part of these Terms.</P>
      </section>

      <section>
        <H2>6. Communications, WhatsApp &amp; authentication codes</H2>
        <P>By creating an account or placing an order you agree to receive service communications (authentication codes, order confirmations, delivery updates) by SMS, email and WhatsApp. These are necessary to operate your account and are not marketing; marketing is sent only where you have separately opted in, and you may withdraw consent at any time. One-time passcodes are personal to you and must not be shared &mdash; the Company will never ask you for a passcode.</P>
      </section>

      <section>
        <H2>7. User responsibilities &amp; 8. Intellectual property</H2>
        <P>You warrant that the information you provide is accurate and lawful, and you agree to indemnify the Company against claims arising from incorrect information. You must not post content that is unlawful, infringing, defamatory, obscene, harmful or spam. Website content, including products and services, is protected by intellectual property laws and may not be used except as specified in these Terms; prior written permission is required to reuse any material.</P>
      </section>

      <section>
        <H2>9. Third-party services &amp; 10. Availability</H2>
        <P>The website relies on third-party providers for payment, delivery, messaging and support, whose own terms may also apply; the Company is not responsible for their acts or omissions except as required by law. The Company aims to keep the website and app available but does not guarantee uninterrupted or error-free operation, and product availability, descriptions and images may change without notice.</P>
      </section>

      <section>
        <H2>11. Limitation of liability</H2>
        <P>The Company is liable only for direct losses that are a foreseeable result of its breach of these Terms. To the extent permitted by law, it is not liable for indirect or consequential loss, loss of profit, business or data; and where liable in connection with an order, its total liability shall not exceed the amount you paid for that order. Nothing in these Terms limits liability that cannot be excluded by law, including for death or personal injury caused by negligence, for fraud, or under the Consumer Protection Act, 2019. Your statutory rights as a consumer are not affected.</P>
      </section>

      <section>
        <H2>12. Termination &amp; 13. Privacy</H2>
        <P>The Company may suspend or terminate an account for breach of these Terms, false information or unlawful use; you may close your account at any time. Termination does not affect orders already placed. Personal data is handled in accordance with the <Link href="/privacy-policy" className="text-ink underline hover:text-brand">Privacy Policy</Link>, which forms part of these Terms.</P>
      </section>

      <section>
        <H2>14. Changes &amp; 15. Governing law</H2>
        <P>The Company may amend these Terms from time to time; where a change is material, notice will be given through the website before it takes effect, and the &ldquo;Last updated&rdquo; date above shows the current version. These Terms are governed by the laws of India, and the courts at Delhi, India have exclusive jurisdiction over any dispute, subject to any right a consumer has to bring proceedings elsewhere.</P>
      </section>

      <section>
        <H2>16. Contact</H2>
        <div className="mt-1">
          <p>Entity: {legal.legalName}</p>
          <p>Contact: {legal.grievanceOfficer}</p>
          <p>Email: <a href={`mailto:${legal.grievanceEmail}`} className="text-ink underline hover:text-brand">{legal.grievanceEmail}</a> &middot; Phone: {legal.phone} &middot; WhatsApp: {legal.whatsapp}</p>
          <address className="mt-2 not-italic">
            {legal.registeredOffice.lines.map((l) => (<span key={l}>{l}<br /></span>))}
          </address>
        </div>
      </section>
    </LegalLayout>
  );
}
