import type { Metadata } from 'next';
import Link from 'next/link';
import { buildMetadata } from '@/lib/seo';
import { LegalLayout, H2, P, UL } from '@/components/LegalLayout';
import { legal, LAST_UPDATED } from '@/lib/legal';

export const metadata: Metadata = buildMetadata({
  title: 'Privacy Policy',
  description: 'How Akinfo Tools Private Limited collects, uses and protects your personal data, under the Digital Personal Data Protection Act, 2023.',
  path: '/privacy-policy',
});

/**
 * Reproduced faithfully from akinfotools.com/privacy-policy (AK Info Tools' own DPDP-compliant policy).
 * The "Cookies and analytics" section matches THIS website's actual behaviour: Google Analytics 4 runs for
 * every visitor, with no consent banner. (The Meta Pixel is wired in the codebase but ships UNCONFIGURED —
 * no pixel id passed at build — pending a review of the pixel's advanced-matching and server-side settings.)
 */
export default function PrivacyPolicyPage() {
  return (
    <LegalLayout
      title="Privacy Policy"
      updated={LAST_UPDATED}
      intro={
        <p>
          In short: we collect your phone number, email address and delivery details so that we can sell you mobile repair
          tools and parts, deliver them, and let you sign in securely. We do not sell your personal data, and we do not send
          marketing unless you ask us to. You can withdraw consent, and ask us to delete your account, at any time.
        </p>
      }
    >
      <section>
        <H2>1. Who we are</H2>
        <P>
          {legal.legalName} (&ldquo;AK Info Tools&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) sells mobile phone spare parts,
          repair tools and related equipment. For the purposes of the Digital Personal Data Protection Act, 2023 (&ldquo;DPDP
          Act&rdquo;) we are a Data Fiduciary and you are a Data Principal. Where the EU or UK GDPR applies, we act as a data controller.
        </P>
      </section>

      <section>
        <H2>2. Information we collect</H2>
        <UL>
          <li><strong>Information you give us</strong> &mdash; your name, mobile number and email address (to create your account, sign you in and communicate about orders); delivery and billing address; your order records; communication preferences; and support correspondence.</li>
          <li><strong>Through WhatsApp</strong> &mdash; your WhatsApp number and identifier, message metadata (identifier, timestamps, delivery status) and the content of any support message you send. We record delivery receipts for login codes; we do not read the content of codes and cannot read your other WhatsApp conversations.</li>
          <li><strong>Automatically</strong> &mdash; technical data such as your IP address, browser type, device information and the pages you visit, recorded in our server logs; and cookies and similar technologies (see below).</li>
          <li><strong>Payment information</strong> &mdash; card and banking details are collected and processed directly by our payment gateway. We do not receive, store or have access to your full card number, CVV or banking credentials; we receive only a transaction reference, the amount, and whether the payment succeeded.</li>
        </UL>
      </section>

      <section>
        <H2>Cookies and analytics</H2>
        <P>
          We use cookies and similar technologies to keep you signed in, remember your cart, understand how
          the site is used, and measure our advertising. Google Analytics 4 and Google&rsquo;s advertising
          services set cookies and collect usage data &mdash; such as pages viewed, device and browser
          information, and actions like viewing a product or completing a purchase &mdash; for every visitor.
          We do not send your name, phone number, email address or delivery address to Google through these tools.
        </P>
        <UL>
          <li>Essential cookies needed to sign you in and keep your cart work regardless, as they are necessary for the site to function.</li>
          <li>You can control or block cookies through your browser settings.</li>
          <li>You can opt out of Google Analytics using Google&rsquo;s browser add-on, and control ad personalisation in your Google Account settings.</li>
        </UL>
      </section>

      <section>
        <H2>3. How we use your information</H2>
        <P>We use personal data only to: authenticate you (one-time passcodes); fulfil orders, arrange delivery, issue invoices and handle returns; send service messages (confirmations, dispatch and delivery updates); provide customer support; prevent fraud and secure accounts; meet legal, tax and consumer-protection obligations; and send marketing <em>only</em> where you have separately opted in (you may withdraw that consent at any time).</P>
        <P><strong>What we do not do:</strong> we do not sell your personal data; we do not rent or trade contact lists; we do not send marketing on WhatsApp without your consent; and we do not use your data to make automated decisions that produce legal effects for you.</P>
      </section>

      <section>
        <H2>4. Our legal basis</H2>
        <P>Under the DPDP Act we process personal data on the basis of your consent (given when you create an account or place an order) and for certain legitimate uses the Act permits, such as complying with a legal obligation. Where the GDPR applies, our legal bases are performance of a contract, legitimate interests, legal obligation, and consent (for marketing).</P>
      </section>

      <section>
        <H2>5. How we share information</H2>
        <P>We do not sell your personal data to anyone, for any purpose. We share data only with service providers who help us operate, and only as needed: Google (Google Analytics and Google advertising, for website analytics and ad measurement), Meta (WhatsApp Business Platform), our payment gateway, logistics partners, our SMS provider, support tools, and authorities where legally required. If our business is transferred or merged, personal data may transfer with it, and the receiving party will remain bound by this policy or an equivalent one.</P>
      </section>

      <section>
        <H2>6. WhatsApp messaging</H2>
        <P>We use the WhatsApp Business Cloud API, operated by Meta, to send authentication codes and service messages from {legal.whatsapp}. Authentication codes expire after 10 minutes and can be used once. We do not send promotional content on WhatsApp unless you have separately opted in. You may reply STOP or block our number to stop WhatsApp messages; authentication codes will then be sent by SMS or email instead.</P>
      </section>

      <section>
        <H2>7. How long we keep data</H2>
        <P>We keep account details while your account is active and for a reasonable period afterwards; order and invoice records as required by tax and accounting law; one-time passcodes only until they expire or are used; WhatsApp delivery metadata and security logs for a limited period; and support correspondence for as long as needed. When data is no longer required we delete it or irreversibly anonymise it.</P>
      </section>

      <section>
        <H2>8. Your rights and choices</H2>
        <P>Subject to applicable law you may: access a summary of your data; correct or complete it; erase it where no longer needed; withdraw consent at any time; raise a grievance; and nominate another individual to exercise your rights (as provided under the DPDP Act). Where the GDPR applies you additionally have rights to data portability, to restrict or object to processing, and to complain to your supervisory authority.</P>
        <P>To exercise these, email <a href={`mailto:${legal.grievanceEmail}`} className="text-ink underline hover:text-brand">{legal.grievanceEmail}</a>. We may verify your identity first, and we respond within 30 days. You may request deletion of your account at any time; we will delete your data except records we are legally required to keep (such as invoices for completed orders).</P>
      </section>

      <section>
        <H2>9. Data security</H2>
        <P>We maintain technical and organisational safeguards: encryption in transit (HTTPS/TLS across the site, app and payment flows); passwordless, one-time-passcode sign-in; abuse controls on code requests and attempts; integration secrets kept outside the public web directory and never logged; role-based staff access; payment isolation (card data never reaches our servers); and monitoring of logs. No system is completely secure; if a breach likely to affect you occurs, we will notify you and the relevant authority as required by the DPDP Act.</P>
      </section>

      <section>
        <H2>10. International transfers &amp; 11. Children</H2>
        <P>Some providers (including Google and Meta) operate infrastructure outside India; where data is transferred internationally we rely on the transfer mechanisms those providers put in place. Our services are intended for business and trade customers and are not directed at children; we do not knowingly collect data from anyone under 18, and will delete it if we become aware we have.</P>
      </section>

      <section>
        <H2>12. Changes to this policy</H2>
        <P>We may update this policy to reflect changes in our services or the law. The &ldquo;Last updated&rdquo; date above shows the current version; where changes are significant we will give notice through the website or the app.</P>
      </section>

      <section>
        <H2>13. Grievance Officer and contact</H2>
        <P>In accordance with the DPDP Act and the Information Technology Act, 2000, we have designated a Grievance Officer to address questions and complaints about how we handle personal data.</P>
        <div className="mt-2">
          <p>Entity: {legal.legalName}</p>
          <p>Grievance Officer: {legal.grievanceOfficer}</p>
          <p>Email: <a href={`mailto:${legal.grievanceEmail}`} className="text-ink underline hover:text-brand">{legal.grievanceEmail}</a></p>
          <p>Phone: {legal.phone} &middot; WhatsApp: {legal.whatsapp}</p>
          <address className="mt-2 not-italic">
            Principal place of business:<br />
            {legal.registeredOffice.lines.map((l) => (<span key={l}>{l}<br /></span>))}
          </address>
        </div>
        <P>We acknowledge grievances within 48 hours and aim to resolve them within 30 days. If you are not satisfied, you may escalate to the Data Protection Board of India.</P>
      </section>

      <section>
        <P>See also our <Link href="/terms-conditions" className="text-ink underline hover:text-brand">Terms &amp; Conditions</Link>.</P>
      </section>
    </LegalLayout>
  );
}
