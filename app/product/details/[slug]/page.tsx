import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { findProduct } from '@/lib/product-lookup';
import { getBrands, getCategoriesMeta } from '@/lib/catalog';
import { toProductDetailView, toPlainText, type PdpSpec } from '@/lib/product-detail';
import { withDealPrices } from '@/lib/deal-prices';
import { relatedProducts } from '@/lib/related';
import { priceView, formatINR, firstImage, inStock } from '@/lib/price';
import { productUrl, bench, importer } from '@/lib/config';
import { importerText } from '@/lib/origin';
import { returnPolicy } from '@/lib/legal';
import { uiCards } from '@/lib/theme';
import { buildMetadata, productSchema, productTitle, breadcrumbSchema } from '@/lib/seo';
import { seoOverride } from '@/lib/seo-overrides';
import { JsonLd } from '@/components/JsonLd';
import { ViewItemTracker } from '@/components/ViewItemTracker';
import { RecentlyViewedTracker } from '@/components/RecentlyViewedTracker';
import { SetMobileTitle } from '@/lib/mobile-header';
import { ProductGallery } from '@/components/ProductGallery';
import { ProductBuyArea } from '@/components/ProductBuyArea';
import { ProductStickyBuy } from '@/components/ProductStickyBuy';
import { ProductSections } from '@/components/ProductSections';
import { ProductPackNote } from '@/components/ProductPackNote';
import { BuyBoxHighlights } from '@/components/ProductContent';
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
    withDealPrices(relatedProducts(data.related_products, p.pro_id)),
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
  if (view.categoryPath.length) attrs.push({ label: 'Category', value: view.categoryPath.join(' › ').replaceAll('&amp;', '&') });
  if (p.sku) attrs.push({ label: 'SKU', value: String(p.sku) });
  const weight = Number((p as { weight?: unknown }).weight) || 0;
  if (weight > 0) attrs.push({ label: 'Weight', value: `${weight} kg` });
  const dims = ['length', 'width', 'height'].map((k) => Number((p as Record<string, unknown>)[k]) || 0);
  if (dims.every((n) => n > 0)) attrs.push({ label: 'Dimensions (L×W×H)', value: `${dims[0]} × ${dims[1]} × ${dims[2]} cm` });
  if (view.origin) attrs.push({ label: 'Country of origin', value: view.origin });
  const importedBy = importerText(p, importer);
  if (importedBy) attrs.push({ label: 'Importer', value: importedBy });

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

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_256px] lg:items-start lg:gap-6 xl:grid-cols-[minmax(0,552fr)_minmax(0,332fr)_268px] xl:gap-8">
        <ProductGallery images={view.gallery} name={p.pro_name} />

        {/* Name and price */}
        <div className="min-w-0">
          <SetMobileTitle title={p.pro_name} />

          <h1 className="break-words text-[21px] font-bold leading-7 lg:text-2xl lg:leading-[31px]">{p.pro_name}</h1>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-soft lg:mt-2">
            {visibleBrand && (
              <Link href={`/product-category/popular-brands/${visibleBrand.slug}`} className="text-[15px] font-bold text-brand-700 hover:underline">
                {visibleBrand.name}
              </Link>
            )}
            {visibleBrand && p.sku ? <span aria-hidden className="text-ink-muted">·</span> : null}
            {p.sku ? <span className="min-w-0 break-words">SKU {p.sku}</span> : null}
          </div>

          {/* Price */}
          {view.priceUnavailable ? (
            <p className="mt-4 text-lg font-semibold text-ink">Price unavailable — please contact us</p>
          ) : (
            <>
              <div className="mt-4 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                <span className="text-[32px] font-black leading-9 text-ink">{formatINR(pv.price)}</span>
                {pv.onSale && (
                  <>
                    <span className="text-[17px] text-ink-soft line-through">{formatINR(pv.mrp)}</span>
                    <span className="rounded-md bg-brand-50 px-2 py-0.5 text-sm font-bold text-brand-700">{pv.discountPct}% off</span>
                  </>
                )}
              </div>
              {/* Same saving as on the product card the customer came from. */}
              <p className="mt-1.5 text-sm text-ink-soft">
                {pv.onSale && pv.mrp > pv.price && <><strong className="text-brand-700">Save {formatINR(pv.mrp - pv.price)}</strong> · </>}
                Inclusive of all taxes
              </p>
            </>
          )}

          {/* MOQ / pack — "Sold in packs of N", mirroring the New App's ProductPack block. */}
          <ProductPackNote pack={view.pack} unitPrice={pv.price} />

          {/* Up to three concise highlights (verbatim from product data) */}
          <BuyBoxHighlights items={view.highlights} />
        </div>

        <ProductBuyArea
          item={cartItem}
          pack={view.pack}
          available={available}
          priceUnavailable={view.priceUnavailable}
          weightKg={weight}
          stock={
            !available ? (
              <Stock className="text-danger" dot="bg-danger">Out of stock</Stock>
            ) : lowStock ? (
              <Stock className="text-brand-700" dot="bg-brand">Only {stockQty} left</Stock>
            ) : (
              <Stock className="text-success" dot="bg-success">In stock</Stock>
            )
          }
        >
          {/* Only what is confirmed: owner's shipping days, the return policy and the payment methods */}
          <ul className="flex flex-col gap-3 text-sm leading-5">
            <Fact icon={<TruckIcon />} title="Ships same or next working day">We ship Tuesday to Sunday</Fact>
            <Fact icon={<ReturnIcon />} title="Problem with your item?">
              <Link href="/return-policy" className="underline underline-offset-2 hover:text-brand">Report it within {returnPolicy.reportHours} hours</Link>
            </Fact>
            <Fact icon={<ShieldIcon />} title="Secure payments">UPI, cards and net banking</Fact>
          </ul>
        </ProductBuyArea>
      </div>

      {/* Full-width product information, then the product's own questions and answers */}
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

function Stock({ className, dot, children }: { className: string; dot: string; children: ReactNode }) {
  return <p className={`flex items-center gap-2 text-[15px] font-bold ${className}`}><span className={`h-2 w-2 rounded-full ${dot}`} />{children}</p>;
}
function Fact({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return <li className="flex gap-2.5">{icon}<span><strong className="block">{title}</strong><span className="text-ink-soft">{children}</span></span></li>;
}
function TruckIcon() {
  return (<svg className="h-5 w-5 shrink-0 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 6h11v9H3zM14 9h4l3 3v3h-7z" /><circle cx="7" cy="18" r="1.6" /><circle cx="17.5" cy="18" r="1.6" /></svg>);
}
function ShieldIcon() {
  return (<svg className="h-5 w-5 shrink-0 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 3 5 6v5c0 4.4 3 8 7 10 4-2 7-5.6 7-10V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></svg>);
}
function ReturnIcon() {
  return (<svg className="h-5 w-5 shrink-0 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 7h13a4 4 0 0 1 0 8H8" /><path d="m6 4-3 3 3 3" /></svg>);
}
