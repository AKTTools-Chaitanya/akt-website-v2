import type { Metadata } from 'next';
import { config, org, productUrl } from './config';
import type { Product } from './types';
import { priceView, allImages, inStock } from './price';
import { returnPolicy } from './legal';

/** Absolute URL on the canonical origin — used for canonical, OG, schema, sitemap. */
export function absoluteUrl(path = '/'): string {
  return `${config.siteUrl}${path.startsWith('/') ? path : `/${path}`}`;
}

/* ----------------------------------- Metadata ----------------------------------- */

/** Drop a trailing "| AK Info Tools" from a CMS title — the layout already appends the name. */
export function stripSiteName(title: string): string {
  return title.replace(/\s*[|·—-]\s*(ak\s?info\s?tools?|akt\s?tools)\s*$/i, '').trim();
}

/**
 * Product page title: the product name, plus the brand only when it adds something. Many catalogue
 * names already start with the brand ("MaAnt ME-02 …"), and a few "brands" are not brands at all.
 */
export function productTitle(name: string, brand?: string | null): string {
  const n = name.replace(/\s+/g, ' ').trim();
  const b = (brand ?? '').replace(/\s+brands?$/i, '').trim();
  if (!b || /^(other|combo offer)$/i.test(b)) return n;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return ` ${norm(n)} `.includes(` ${norm(b).split(' ')[0]} `) ? n : `${n} — ${b}`;
}

/**
 * One helper for every page's <head>: title, description, canonical, Open Graph, Twitter card,
 * and robots (noindex off-prod so staging never leaks). Keeps meta consistent and gap-free.
 */
export function buildMetadata(opts: {
  title: string;
  description?: string;
  path: string;
  images?: string[];
  type?: 'website' | 'article' | 'product';
  noindex?: boolean;
}): Metadata {
  const url = absoluteUrl(opts.path);
  const images = (opts.images ?? [absoluteUrl(org.logo)]).filter(Boolean);
  const index = config.indexable && !opts.noindex;
  const title = stripSiteName(opts.title);
  return {
    title,
    description: opts.description,
    alternates: { canonical: url },
    robots: index ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: {
      title,
      description: opts.description,
      url,
      siteName: org.searchName,
      type: opts.type === 'product' ? 'website' : (opts.type ?? 'website'),
      images,
      locale: 'en_IN',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: opts.description,
      images,
    },
  };
}

/* ------------------------------------ Schema ------------------------------------ */

/** Organization — the brand entity (Knowledge Graph / AI-search / sitelinks). */
export function organizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${config.siteUrl}/#organization`,
    name: org.searchName,
    alternateName: org.alternateNames,
    legalName: org.legalName,
    url: config.siteUrl,
    logo: absoluteUrl(org.logo),
    email: org.email,
    telephone: org.phone,
    sameAs: org.sameAs,
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: org.phone,
      contactType: 'customer service',
      areaServed: 'IN',
      availableLanguage: ['en', 'hi'],
    },
  };
}

/** WebSite + SearchAction — enables Google's sitelinks search box. */
export function websiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${config.siteUrl}/#website`,
    url: config.siteUrl,
    name: org.searchName,
    alternateName: org.alternateNames,
    publisher: { '@id': `${config.siteUrl}/#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${config.siteUrl}/search?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
  };
}

/** LocalBusiness — genuine-distributor + Delhi dispatch signal. */
export function localBusinessSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Store',
    '@id': `${config.siteUrl}/#store`,
    name: org.legalName,
    image: absoluteUrl(org.logo),
    url: config.siteUrl,
    telephone: org.phone,
    address: {
      '@type': 'PostalAddress',
      addressLocality: org.address.locality,
      addressRegion: org.address.region,
      addressCountry: org.address.country,
    },
    areaServed: 'IN',
  };
}

export type Crumb = { name: string; url: string };
export function breadcrumbSchema(items: Crumb[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: absoluteUrl(c.url),
    })),
  };
}

/**
 * ItemList for a listing page (category / brand / search) — the products actually rendered, by
 * position, each pointing at its canonical PDP URL. Helps Google and AI engines understand the page
 * as a product collection. Names/URLs are real catalog data; nothing is invented.
 */
export function itemListSchema(items: { name: string; url: string }[], opts: { name?: string } = {}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    ...(opts.name ? { name: opts.name } : {}),
    numberOfItems: items.length,
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      url: absoluteUrl(it.url),
    })),
  };
}

export function faqSchema(qa: { question: string; answer: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: qa.map((x) => ({
      '@type': 'Question',
      name: x.question,
      acceptedAnswer: { '@type': 'Answer', text: x.answer },
    })),
  };
}

/**
 * Product + Offer schema. Ready for reviews (AggregateRating) the moment review data exists,
 * and carries shipping/return policy so it qualifies for Google's merchant-listing rich results.
 */
export function productSchema(
  p: Product,
  opts: {
    /** Resolved brand name (api-product-detail returns brand_id only). */
    brandName?: string;
    /** Real spec table rows → Product.additionalProperty (verified data, never invented). */
    specs?: { label: string; value: string }[];
    /** Plain-text product description (from the sanitizing adapter). */
    description?: string;
    /** Both prices 0 → do NOT publish a ₹0 Offer. */
    priceUnavailable?: boolean;
    /** Every gallery photo; defaults to the main image only. */
    images?: string[];
  } = {},
) {
  const pv = priceView(p);
  const images = opts.images?.length ? opts.images : allImages(p.pro_image);
  const brand = opts.brandName || ((p as any).brand_name as string | undefined);
  const rating = Number((p as any).rating) || 0;
  const reviews = Number((p as any).total_review) || 0;
  const desc = (opts.description || String(p.pro_short_description || '') || p.pro_name).slice(0, 500);
  const specs = (opts.specs ?? []).filter((s) => s.label && s.value).slice(0, 30);

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.pro_name,
    image: images.length ? images : [absoluteUrl(org.logo)],
    description: desc,
    // The product id: what Merchant Center uses as the item id, and what the previous site published.
    sku: String(p.pro_id),
    mpn: p.sku || String(p.pro_id),
    ...(brand ? { brand: { '@type': 'Brand', name: brand } } : {}),
    ...(specs.length
      ? { additionalProperty: specs.map((s) => ({ '@type': 'PropertyValue', name: s.label, value: s.value })) }
      : {}),
  };

  /**
   * Offer — only with a REAL price: a product with both price fields 0 emits NO Offer rather than a
   * ₹0 one. Returns follow the owner-confirmed rule on /return-policy. Shipping stays OMITTED: the
   * charge depends on weight and address, and Merchant Center already holds the delivery settings.
   */
  if (!opts.priceUnavailable && pv.price > 0) {
    schema.offers = {
      '@type': 'Offer',
      priceCurrency: 'INR',
      price: pv.price,
      availability: inStock(p) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      url: absoluteUrl(productUrl(p.pro_url)),
      seller: { '@id': `${config.siteUrl}/#organization` },
      hasMerchantReturnPolicy: {
        '@type': 'MerchantReturnPolicy',
        applicableCountry: 'IN',
        returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
        merchantReturnDays: returnPolicy.days,
        returnMethod: 'https://schema.org/ReturnByMail',
        returnFees: 'https://schema.org/ReturnFeesCustomerResponsibility',
      },
    };
  }

  // Only emit ratings when real data exists (0-review stars are a spam-policy risk). AKT has none.
  if (rating > 0 && reviews > 0) {
    schema.aggregateRating = { '@type': 'AggregateRating', ratingValue: rating, reviewCount: reviews };
  }
  return schema;
}
