import type { Metadata } from 'next';
import Link from 'next/link';
import { buildMetadata } from '@/lib/seo';
import { LegalLayout, H2, P } from '@/components/LegalLayout';
import { legal, storeHours } from '@/lib/legal';
import { channel } from '@/lib/whatsapp';
import { WhatsAppContactBox } from '@/components/WhatsAppChannel';

export const metadata: Metadata = buildMetadata({
  title: 'Contact Us',
  description: 'Get in touch with Akinfo Tools Private Limited — phone, WhatsApp, email and store address in Karol Bagh, New Delhi.',
  path: '/contact-us',
});

// Contact details reused from akinfotools.com/contact (store) and /privacy & /terms (registered office).
export default function ContactPage() {
  return (
    <LegalLayout title="Contact Us" intro={<p>We&rsquo;re happy to help with products, orders, delivery or returns. Reach us by phone, WhatsApp or email.</p>}>
      <section>
        <H2>Talk to us</H2>
        <dl className="mt-3 space-y-2.5">
          <div className="flex gap-2">
            <dt className="w-28 shrink-0 font-semibold text-ink">Phone</dt>
            <dd><a href={`tel:${legal.phone.replace(/\s/g, '')}`} className="text-ink underline hover:text-brand">{legal.phone}</a></dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-28 shrink-0 font-semibold text-ink">WhatsApp</dt>
            <dd>{legal.whatsapp}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-28 shrink-0 font-semibold text-ink">Email</dt>
            <dd><a href={`mailto:${legal.supportEmail}`} className="text-ink underline hover:text-brand">{legal.supportEmail}</a></dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-28 shrink-0 font-semibold text-ink">Hours</dt>
            <dd>{storeHours}. Closed on Monday.</dd>
          </div>
        </dl>
      </section>

      {channel.url && (
        <section>
          <H2>{channel.contact.heading}</H2>
          <WhatsAppContactBox />
        </section>
      )}

      <section>
        <H2>Store &amp; office</H2>
        <address className="mt-2 not-italic">
          {legal.legalName}
          <br />
          {legal.store.lines.map((l) => (
            <span key={l}>{l}<br /></span>
          ))}
        </address>
        <P><span className="font-semibold text-ink">Store hours:</span> {storeHours}. Closed on Monday.</P>
      </section>

      <section>
        <H2>Registered office</H2>
        <address className="mt-2 not-italic">
          {legal.registeredOffice.lines.map((l) => (
            <span key={l}>{l}<br /></span>
          ))}
        </address>
      </section>

      <section>
        <H2>Complaints and Grievance Officer</H2>
        <P>If your problem has not been solved, write to our Grievance Officer with your order number.</P>
        <div className="mt-2">
          <p>Grievance Officer: {legal.grievanceOfficer}</p>
          <p>Email: <a href={`mailto:${legal.grievanceEmail}`} className="text-ink underline hover:text-brand">{legal.grievanceEmail}</a></p>
          <p>Phone: <a href={`tel:${legal.phone.replace(/\s/g, '')}`} className="text-ink underline hover:text-brand">{legal.phone}</a></p>
        </div>
        <P>We acknowledge complaints within 48 hours and aim to resolve them within 30 days.</P>
      </section>

      <section>
        <P>
          How we use your personal data is explained in our{' '}
          <Link href="/privacy-policy" className="text-ink underline hover:text-brand">Privacy Policy</Link>. To cancel an
          order or request a refund, see <Link href="/return-policy" className="text-ink underline hover:text-brand">Returns &amp; Refunds</Link>.
        </P>
      </section>
    </LegalLayout>
  );
}
