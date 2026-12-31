import { bench } from './config';
import { deliveryPromise, legal, returnPolicy, storeHours } from './legal';

export interface Faq { question: string; answer: string; links?: { href: string; label: string }[] }

const contact = { href: '/contact-us', label: 'Contact us' };
const support = { href: '/account/support', label: 'Help & Support' };

/**
 * Customer questions, shown on /faq and repeated in /llms.txt so the two can never disagree. Every answer comes
 * from the policy pages, this site's checkout, or the owner (dispatch time and returns rule, 26 Dec 2026; delivery time, 31 Dec 2026).
 */
export const faqs: Faq[] = [
  { question: 'How can I pay?', answer: 'Pay online by UPI, card, net banking or wallet. Payments are processed securely by our payment partner, and we never see or store your full card details.' },
  { question: 'Is Cash on Delivery (COD) available?', answer: 'No. Orders on the website are paid online.' },
  { question: 'Is there a minimum order value?', answer: 'Yes, ₹699. Your cart shows how much more to add if you are below it.' },
  { question: 'Do prices include GST?', answer: 'Yes. Prices include all taxes, and a GST invoice is available for your order.' },
  { question: 'When will my order be shipped?', answer: `We ship the same day or the next working day from ${bench.dispatchCity}. Working days are Tuesday to Sunday.` },
  { question: 'How long does delivery take?', answer: `${deliveryPromise.fromOrder} In Delhi, faster delivery with Borzo may be available at checkout.`, links: [{ href: '/shipping-payment-policy', label: 'Shipping & Payment' }] },
  { question: 'How much is delivery?', answer: 'It depends on your address and what you order. You see the exact charge at checkout before you pay. We deliver across India.', links: [{ href: '/shipping-payment-policy', label: 'Shipping & Payment' }] },
  { question: 'How do I track my order?', answer: 'Sign in and open My Orders. Tracking appears there once your order has been shipped.', links: [{ href: '/account/orders', label: 'My Orders' }] },
  { question: 'How do I cancel an order?', answer: 'Contact us with your order number while the order is still pending or on review. If we miss your call, sign in, open Help & Support and send a request under Other Support.', links: [contact, support] },
  { question: 'What if my item is damaged, faulty or wrong?', answer: `Report it within ${returnPolicy.reportHours} hours of delivery with your order number, then send it back within ${returnPolicy.sendBackDays} days of reporting. The customer pays the return courier. We do not accept returns if you change your mind. If we miss your call, sign in and send a request with photos from Help & Support.`, links: [support, { href: '/return-policy', label: 'Returns & Refunds' }] },
  { question: 'How long does a refund take?', answer: `For a returned item, ${returnPolicy.refundDays} after it reaches our warehouse and we have checked it. This is the same for your wallet, bank or card. Small refunds, such as shipping charges, can be made the same day. For a cancelled order, the refund is made within 7 working days of cancellation. Wallet refunds have no deduction; bank and card refunds are less 3% of the transaction value. If we cancel your order, you get the full amount back either way.`, links: [{ href: '/return-policy', label: 'Returns & Refunds' }] },
  { question: 'How can I contact you?', answer: `Call ${legal.phone}, WhatsApp ${legal.whatsapp} or email ${legal.supportEmail}, ${storeHours}. If we miss your call, sign in and send a request from Help & Support at any time.`, links: [contact, support] },
];
