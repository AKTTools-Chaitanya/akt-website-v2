import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { findProduct } from '@/lib/product-lookup';
import { getBrands, getCategoriesMeta } from '@/lib/catalog';
import { toProductDetailView, toPlainText, type PdpSpec } from '@/lib/product-detail';
import { withDealPrices } from '@/lib/deal-prices';
import { priceView, formatINR, firstImage, inStock } from '@/lib/price';
import { productUrl, bench, importer } from '@/lib/config';
import { importerText } from '@/lib/origin';
import { uiCards } from '@/lib/theme';
import { buildMetadata, productSchema, productTitle, breadcrumbSchema } from '@/lib/seo';
import { seoOverride } from '@/lib/seo-overrides';
import { JsonLd } from '@/components/JsonLd';
import { ViewItemTracker } from '@/components/ViewItemTracker';
import { RecentlyViewedTracker } from '@/components/RecentlyViewedTracker';
import { SetMobileTitle } from '@/lib/mobile-header';
import { ProductGallery } from '@/components/ProductGallery';
import { ProductBuyBox } from '@/components/ProductBuyBox';
import { ProductStickyBuy } from '@/components/ProductStickyBuy';
import { ProductSections } from '@/components/ProductSections';
import { ProductPackNote } from '@/components/ProductPackNote';
import { SpecTable, FeatureList, BuyBoxHighlights } from '@/components/ProductContent';
import { ProductCard } from '@/components/ProductCard';

type Params = { params: { slug: string } };

/** "Other" is the catalogue's placeholder for "no brand"; it tells a customer (and Google) nothing. */
const showBrand = (name: string) => !uiCards || name.trim().toLowerCase() !== 'other';

async function resolveBrand(brandId: number | null): Promise<{ name: string; slug: string } | null> {
  if (!brandId) return null;
  const brands = await getBrands().catch(() => []);
  const b = brands.find((x) => Number(x.brand_id) === brandId);
  return b ? { name: b.brand_name, slug: b.slug } : null;
}

async function resolveCategory(catId: unknown): Promise<{ name: string; href: string } | null> {
  const id = Number(catId) || 0;
  if (!id) return null;
  const cats = await getCategoriesMeta().catch(() => []);
  const c = cats.find((x) => Number(x.cat_id) === id);
  return c ? { name: c.cat_name, href: `/product-category/${c.slug}` } : null;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const data = await findProduct(params.slug);
  if (!data) return { title: 'Product not found', robots: { index: false, follow: false } };
  const p = data.product;
  const view = toProductDetailView(data);
  const brand = await resolveBrand(view.brandId);
  const desc = (toPlainText(p.pro_description) || p.pro_name || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const discontinued = Number((p as { status?: unknown }).status) !== 1;
  const override = seoOverride(productUrl(p.pro_url)); // Phase-5 hand-written title/description for priority PDPs
  return buildMetadata({
    title: override?.title || productTitle(p.pro_name, brand?.name),
    description: override?.description || desc,
    path: productUrl(p.pro_url),
    images: view.gallery.slice(0, 4),
    type: 'product',
    noindex: discontinued,
  });
}

export default async function ProductPage({ params }: Params) {
  const data = await findProduct(params.slug);
  if (!data) notFound();

  const p = data.product;
  const view = toProductDetailView(data);
  const pv = priceView(p);
  const available = inStock(p);
  const [brand, category, related] = await Promise.all([
    resolveBrand(view.brandId),
    resolveCategory((p as { cat_id?: unknown }).cat_id),
    withDealPrices((data.related_products ?? []).slice(0, 5)),
  ]);

  const visibleBrand = brand && showBrand(brand.name) ? brand : null; // display only; analytics + schema keep `brand`

  const crumbs = [
    { name: 'Home', url: '/' },
    ...(category ? [{ name: category.name, url: category.href }] : []),
    { name: p.pro_name, url: productUrl(p.pro_url) },
  ];
  const jsonLd = [
    productSchema(p, {
      brandName: brand?.name,
      specs: view.specs,
      description: view.description || toPlainText(p.pro_description) || undefined,
      priceUnavailable: view.priceUnavailable,
      images: view.gallery,
    }),
    breadcrumbSchema(crumbs),
  ];

  const cartItem = { id: String(p.pro_id), name: p.pro_name, price: pv.price, image: firstImage(p.pro_image), slug: p.pro_url };

  // GA4 view_item payload — server-resolved, so brand/category NAMES are included (not fabricated).
  const analyticsItem = {
    item_id: String(p.pro_id),
    item_name: p.pro_name,
    price: pv.price,
    quantity: 1,
    ...(brand?.name ? { item_brand: brand.name } : {}),
    ...(category?.name ? { item_category: category.name } : {}),
  };

  // Additional-information attributes — only real, present values (never invented).
  const attrs: PdpSpec[] = [];
  if (visibleBrand) attrs.push({ label: 'Brand', value: visibleBrand.name });
  if (view.categoryPath.length) attrs.push({ label: 'Category', value: view.categoryPath.join(' › ') });
  if (p.sku) attrs.push({ label: 'SKU', value: String(p.sku) });
  const weight = Number((p as { weight?: unknown }).weight) || 0;
  if (weight > 0) attrs.push({ label: 'Weight', value: `${weight} kg` });
  const dims = ['length', 'width', 'height'].map((k) => Number((p as Record<string, unknown>)[k]) || 0);
  if (dims.every((n) => n > 0)) attrs.push({ label: 'Dimensions (L×W×H)', value: `${dims[0]} × ${dims[1]} × ${dims[2]} cm` });
  if (view.origin) attrs.push({ label: 'Country of origin', value: view.origin });
  const importedBy = importerText(p, importer);
  if (importedBy) attrs.push({ label: 'Importer', value: importedBy });

  // Buy-box quick peek — a short spec/feature preview behind "More product details", so a desktop
  // customer can glance at the essentials without scrolling to the full stacked sections below.
  const morePreview = view.specs.length > 0 ? <SpecTable specs={view.specs.slice(0, 6)} /> : <FeatureList items={view.features.slice(0, 6)} />;
  const hasMore = view.specs.length > 0 || view.features.length > 0;

  // Low-stock ("Only N left"): the New App shows the live count at/below its threshold (qty <= 5).
  // `bench.lowStockThreshold` mirrors that exact number; `available` already covers qty <= 0.
  const stockQty = Number((p as { qty?: unknown }).qty) || 0;
  const lowStock = available && stockQty > 0 && stockQty <= bench.lowStockThreshold;

  return (
    <div className="container-x py-6 lg:py-10">
      <JsonLd data={jsonLd} />
      <ViewItemTracker item={analyticsItem} />
      <RecentlyViewedTracker productId={Number(p.pro_id)} />

      <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
        {crumbs.map((c, i) => (
          <span key={c.url} className="flex items-center gap-1.5">
            {i > 0 && <span aria-hidden>/</span>}
            {i === crumbs.length - 1 ? (
              <span className="text-ink-soft">{c.name}</span>
            ) : (
              <Link href={c.url} className="hover:text-brand">{c.name}</Link>
            )}
          </span>
        ))}
      </nav>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <ProductGallery images={view.gallery} name={p.pro_name} />
        </div>

        {/* Buy box — grouped, informative, not crowded */}
        <div>
          <SetMobileTitle title={p.pro_name} />

          <h1 className="text-2xl font-semibold leading-snug tracking-tight lg:text-[28px]">{p.pro_name}</h1>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-soft">
            {visibleBrand && (
              <Link href={`/product-category/popular-brands/${visibleBrand.slug}`} className="font-medium text-ink hover:text-brand">
                {visibleBrand.name}
              </Link>
            )}
            {visibleBrand && p.sku ? <span aria-hidden className="text-ink-muted">·</span> : null}
            {p.sku ? <span>SKU {p.sku}</span> : null}
          </div>

          {/* Price */}
          {view.priceUnavailable ? (
            <p className="mt-4 text-lg font-semibold text-ink">Price unavailable — please contact us</p>
          ) : (
            <>
              <div className="mt-4 flex items-baseline gap-3">
                <span className="text-[32px] font-bold leading-none text-ink">{formatINR(pv.price)}</span>
                {pv.onSale && (
                  <>
                    <span className="text-lg text-ink-muted line-through">{formatINR(pv.mrp)}</span>
                    <span className="rounded-md bg-brand-50 px-2 py-0.5 text-sm font-semibold text-brand-700">{pv.discountPct}% off</span>
                  </>
                )}
              </div>
              {/* Rupee savings, in brand red — mirrors the New App PDP (ProductInfo "Save ₹X") and the
                  product card the customer arrived from, so the card and the PDP never disagree. */}
              {pv.onSale && pv.mrp > pv.price && (
                <p className="mt-1.5 text-[13px] font-bold text-brand">Save {formatINR(pv.mrp - pv.price)}</p>
              )}
              <p className="mt-1 text-xs text-ink-muted">Inclusive of all taxes</p>
            </>
          )}

          {/* MOQ / pack — "Sold in packs of N", mirroring the New App's ProductPack block. */}
          <ProductPackNote pack={view.pack} unitPrice={pv.price} />

          {/* Up to three concise highlights (verbatim from product data) */}
          <BuyBoxHighlights items={view.highlights} />

          {/* Expandable "More product details" — quick spec/feature peek without scrolling */}
          {hasMore && (
            <details className="group mt-4 border-t border-surface-border pt-4">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-brand">
                More product details
                <svg className="h-4 w-4 transition group-open:rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              <div className="mt-3">{morePreview}</div>
            </details>
          )}

          {/* Desktop: inline buy box. Mobile/tablet: the fixed sticky bar below is the primary CTA. */}
          <div className="hidden lg:block">
            <ProductBuyBox item={cartItem} pack={view.pack} available={available} priceUnavailable={view.priceUnavailable} />
          </div>

          {/* Stock — In stock / Out of stock, plus the New App's low-stock "Only N left" urgency. */}
          <div className="mt-4">
            {!available ? (
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-danger">
                <span className="h-2 w-2 rounded-full bg-danger" /> Out of stock
              </span>
            ) : lowStock ? (
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand">
                <span className="h-2 w-2 rounded-full bg-brand" /> Only {stockQty} left
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-sm font-medium text-success">
                <span className="h-2 w-2 rounded-full bg-success" /> In stock
              </span>
            )}
          </div>

          {/* Verified-only reassurance — delivery time is FAQ-stated; no invented shipping cost or return window */}
          <ul className="mt-6 grid gap-3 rounded-xl border border-surface-border bg-surface p-4 text-[13px] text-ink-soft sm:grid-cols-3">
            <li className="flex items-center gap-2">
              <TruckIcon /> Ships the same day or next working day
            </li>
            <li className="flex items-center gap-2">
              <ShieldIcon /> Secure payments
            </li>
            <li className="flex items-center gap-2">
              <ReturnIcon /> <Link href="/return-policy" className="hover:text-brand">Returns per our policy</Link>
            </li>
          </ul>
        </div>
      </div>

      {/* Full-width product information — stacked sections, as the New App presents them. */}
      <ProductSections
        description={view.description}
        specs={view.specs}
        features={view.features}
        sections={view.sections}
        attrs={attrs}
      />

      {/* Related — shared ProductCard */}
      {related.length > 0 && (
        <section className="mt-14">
          <h2 className="text-xl font-semibold tracking-tight">Related products</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {related.map((rp) => (
              <ProductCard key={String(rp.pro_id)} p={rp} />
            ))}
          </div>
        </section>
      )}

      {/* Mobile/tablet: spacer so the last content clears the fixed bar, then the sticky add bar itself. */}
      <div aria-hidden className="h-20 lg:hidden" />
      <ProductStickyBuy item={cartItem} pack={view.pack} available={available} priceUnavailable={view.priceUnavailable} />
    </div>
  );
}

function TruckIcon() {
  return (<svg className="h-4 w-4 shrink-0 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 6h11v9H3zM14 9h4l3 3v3h-7z" /><circle cx="7" cy="18" r="1.6" /><circle cx="17.5" cy="18" r="1.6" /></svg>);
}
function ShieldIcon() {
  return (<svg className="h-4 w-4 shrink-0 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3 5 6v5c0 4.4 3 8 7 10 4-2 7-5.6 7-10V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></svg>);
}
function ReturnIcon() {
  return (<svg className="h-4 w-4 shrink-0 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 7h13a4 4 0 0 1 0 8H8" /><path d="m6 4-3 3 3 3" /></svg>);
}
