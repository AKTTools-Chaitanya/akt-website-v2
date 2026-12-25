import Script from 'next/script';
import { config } from '@/lib/config';

/**
 * Site analytics — old-site parity (akinfotools.com): Google Analytics 4 (gtag.js) and the Meta Pixel,
 * loaded for EVERY visitor with NO consent gate, exactly as the legacy views/common/css.php did. There
 * is no Google Tag Manager and no Consent Mode default (the legacy site set none).
 *
 * Gating: a tag renders only when its id is set AND `config.indexable` is true. Staging (V2) and the
 * production-backed test env (V3) are non-indexable, so test visits NEVER reach the live GA4 / Meta
 * accounts — even if an id were present. Only the public apex build (indexable + ids) emits tags.
 *
 * Page views:
 *   - GA4 — gtag('config') sends the initial page_view; in-app (SPA) navigations are counted by GA4
 *     Enhanced Measurement ("page changes based on browser history events", ON by default). We do NOT
 *     also send a manual GA4 page_view, so there is no double count.
 *   - Meta — the base snippet fires the first PageView; <RouteAnalytics> fires exactly one more per
 *     in-app navigation (the Meta Pixel has no SPA auto-tracking). See components/RouteAnalytics.tsx.
 *
 * Ecommerce events (view_item / add_to_cart / begin_checkout / purchase) are sent to GA4 via
 * gtag('event', …) from lib/gtm.ts — product data only, never PII; purchase fires once per PAID order.
 */
export function Analytics() {
  const ga4 = config.indexable ? config.ga4Id : '';
  const pixel = config.indexable ? config.metaPixelId : '';
  if (!ga4 && !pixel) return null;
  return (
    <>
      {ga4 && (
        <>
          <Script id="ga4-src" src={`https://www.googletagmanager.com/gtag/js?id=${ga4}`} strategy="afterInteractive" />
          <Script id="ga4-init" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}
window.gtag=gtag;gtag('js',new Date());gtag('config','${ga4}');`}
          </Script>
        </>
      )}
      {pixel && (
        <Script id="meta-pixel" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init','${pixel}');fbq('track','PageView');`}
        </Script>
      )}
    </>
  );
}

/** The Meta Pixel <noscript> fallback — render at the top of <body>. */
export function AnalyticsNoScript() {
  const pixel = config.indexable ? config.metaPixelId : '';
  if (!pixel) return null;
  // Raw HTML string so React/Next does NOT lift the <img> into a <link rel="preload" as="image"> in the
  // <head> — that preload made normal (JS-enabled) browsers ALSO fetch the noscript beacon, double-counting
  // PageView. As a raw <noscript> body it fires ONLY when JavaScript is disabled, as intended.
  return <noscript dangerouslySetInnerHTML={{ __html: `<img height="1" width="1" style="display:none" src="https://www.facebook.com/tr?id=${pixel}&ev=PageView&noscript=1" alt=""/>` }} />;
}
