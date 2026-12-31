/**
 * Verified business facts for the information/policy pages (Phase 3), taken ONLY from AK Info Tools'
 * own live site (akinfotools.com) and the project's `config.org`. Nothing here is invented.
 *
 * KNOWN DISCREPANCIES (flagged for owner confirmation — see the Phase 3 report, not silently resolved):
 *  - Two addresses exist: the STORE/office in Karol Bagh (110005, from /contact & /about) and the
 *    REGISTERED office in New Rajendra Nagar (110060, from /privacy & /terms). Presented separately.
 *  - Contact email: RESOLVED by the owner on 26 Dec 2026. akinfotool@gmail.com is used for both support
 *    and grievances (support@akinfotools.com has no mail service behind it).
 */

export const LAST_UPDATED = '9 September 2026'; // from the legacy /privacy & /terms pages (as published)

export const legal = {
  legalName: 'Akinfo Tools Private Limited',
  brand: 'AKTTOOLS',
  phone: '+91 96400 57000',
  whatsapp: '+91 88516 30600',
  supportEmail: 'akinfotool@gmail.com', // same as org.email in lib/config.ts
  grievanceEmail: 'akinfotool@gmail.com', // owner, 26 Dec 2026: the inbox customers already write to
  grievanceOfficer: 'MD Adnan Ansari, Website Administrator',
  store: {
    // from /contact (the store/office shown to customers)
    lines: ['10567-69 WEA Karol Bagh', 'Landmark: Harnam Singh Charitable Medical Center', 'Delhi 110005, India'],
  },
  registeredOffice: {
    // from /privacy & /terms (the legal "principal place of business")
    lines: ['Akinfo Tools Private Limited', 'S/o Late Mr. K. L. Kapoor', '625/626/2, Double Storey, New Rajendra Nagar', 'Central Delhi, Delhi 110060, India'],
  },
};

/** The store in Karol Bagh, and also phone, WhatsApp and email ("same as store"), confirmed by the owner on 28 Dec 2026.
 *  The one place for these hours: /contact-us, the footer, /faq and /llms.txt read it. */
export const storeHours = 'Tuesday to Sunday, 10 AM to 8 PM';

/** Confirmed by the owner and warehouse on 26 Dec 2026: problems only, reported within 24 hours of delivery, sent back within
 *  3 days of reporting, customer pays transport, no change-of-mind returns. Refunds take the same time to the wallet and to the bank, counted
 *  from the item reaching the warehouse and being checked. Shown on /return-policy and /faq. */
export const returnPolicy = { reportHours: 24, sendBackDays: 3, refundDays: '5 to 10 working days' };

const time = '3 to 8 working days';
const holidays = 'major public holidays';
/** What we promise for every normal courier, the same as in the order SMS (owner, 31 Dec 2026). Never a courier's own number.
 *  The days count from the order. Not for Borzo. The one place for these words: the pin code check, checkout, /faq, /llms.txt and /shipping-payment-policy read it. */
export const deliveryPromise = { time, except: `Excluding ${holidays}.`, sentence: `Delivery in ${time}, excluding ${holidays}.`, fromOrder: `Delivery in ${time} from your order, excluding ${holidays}.` };

/** The info/policy routes, for cross-linking and the footer. */
export const POLICY_LINKS: { href: string; label: string }[] = [
  { href: '/about-us', label: 'About us' },
  { href: '/contact-us', label: 'Contact us' },
  { href: '/faq', label: 'Frequently Asked Questions' },
  { href: '/shipping-payment-policy', label: 'Shipping & Payment' },
  { href: '/return-policy', label: 'Returns & Refunds' },
  { href: '/privacy-policy', label: 'Privacy Policy' },
  { href: '/terms-conditions', label: 'Terms & Conditions' },
];
