import { getBrands, getCategoryNav } from '@/lib/catalog';
import { brandUrl, isListed } from '@/lib/config';
import { faqs } from '@/lib/faq';
import { POLICY_LINKS, legal } from '@/lib/legal';
import { absoluteUrl } from '@/lib/seo';

// Built on request: a copy made at build time would hold the build's default (staging) categories.
export const dynamic = 'force-dynamic';

/** /llms.txt: a short guide to the shop for AI assistants, built from the live categories, brands and FAQ. */
export async function GET() {
  const [categories, brands] = await Promise.all([getCategoryNav().catch(() => []), getBrands().catch(() => [])]);
  // An outage arrives as empty lists. Ask the reader to come back rather than publish a guide without them.
  if (!categories.length || !brands.length) return new Response('Temporarily unavailable\n', { status: 503, headers: { 'Retry-After': '600' } });
  const link = (label: string, path: string) => `- [${label.trim()}](${absoluteUrl(path)})`;
  const named = brands.filter((b) => b.slug && isListed(brandUrl(b.slug)) && b.brand_name?.trim() && b.brand_name.trim().toLowerCase() !== 'other');

  const text = [
    '# Akinfo Tools',
    '',
    '> Online shop for mobile and laptop repair tools and spare parts, delivering across India from Delhi.',
    '',
    `Company: ${legal.legalName}`,
    `Store: ${legal.store.lines.join(', ')}`,
    `Phone: ${legal.phone}`,
    `WhatsApp: ${legal.whatsapp}`,
    `Email: ${legal.supportEmail}`,
    '',
    'Prices and stock change often. Use the price on the live product page, and link to that page.',
    '',
    '## Categories',
    '',
    ...categories.filter((c) => isListed(c.href)).flatMap((c) => [link(c.name, c.href), ...c.subcategories.map((s) => `  ${link(s.name, s.href)}`)]),
    '',
    '## Brands',
    '',
    ...named.map((b) => link(b.brand_name, brandUrl(b.slug))),
    '',
    '## Questions and answers',
    '',
    ...faqs.flatMap((f) => [`### ${f.question}`, '', f.answer, '']),
    '## More pages',
    '',
    link("Today's deals", '/collections/deals'),
    ...POLICY_LINKS.map((l) => link(l.label, l.href)),
    link('All products (sitemap)', '/sitemap.xml'),
    '',
  ].join('\n');

  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
