import { getBrands, getCategoryNav } from '@/lib/catalog';
import { brandUrl } from '@/lib/config';
import { faqs } from '@/lib/faq';
import { POLICY_LINKS, legal } from '@/lib/legal';
import { absoluteUrl } from '@/lib/seo';

export const revalidate = 3600;

/** /llms.txt: a short guide to the shop for AI assistants, built from the live categories, brands and FAQ. */
export async function GET() {
  const [categories, brands] = await Promise.all([getCategoryNav().catch(() => []), getBrands().catch(() => [])]);
  const link = (label: string, path: string) => `- [${label.trim()}](${absoluteUrl(path)})`;
  const named = brands.filter((b) => b.slug && b.brand_name?.trim() && b.brand_name.trim().toLowerCase() !== 'other');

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
    ...(categories.length ? ['## Categories', '', ...categories.flatMap((c) => [link(c.name, c.href), ...c.subcategories.map((s) => `  ${link(s.name, s.href)}`)]), ''] : []),
    ...(named.length ? ['## Brands', '', ...named.map((b) => link(b.brand_name, brandUrl(b.slug))), ''] : []),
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
