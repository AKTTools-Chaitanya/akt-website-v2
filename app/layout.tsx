import type { Metadata, Viewport } from 'next';
import { ScrollRestorer } from '@/components/ScrollRestorer';
import { Lato } from 'next/font/google';
import { config, org } from '@/lib/config';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { BottomNav } from '@/components/BottomNav';
import { CartDrawer } from '@/components/CartDrawer';
import { LoginModal } from '@/components/LoginModal';
import { CartProvider } from '@/lib/cart';
import { AuthModalProvider } from '@/lib/auth-modal';
import { WishlistProvider } from '@/lib/wishlist';
import { MobileTitleProvider } from '@/lib/mobile-header';
import { Analytics, AnalyticsNoScript } from '@/components/Analytics';
import { ConsentBanner } from '@/components/ConsentBanner';
import { JsonLd } from '@/components/JsonLd';
import { organizationSchema, websiteSchema, localBusinessSchema } from '@/lib/seo';
import './globals.css';

// Clean, quiet, premium — the UI stays neutral so the red logo is the brand.
// Lato — the New App's typeface (400 Regular / 700 Bold / 900 Black), matching src/design-system/tokens.
const sans = Lato({ subsets: ['latin'], weight: ['400', '700', '900'], variable: '--font-sans', display: 'swap' });

const title = 'AKTTOOLS — Mobile, Laptop & Repair Tools';
const description =
  'AKTTOOLS (Akinfo Tools) — genuine tools and spare parts for mobile, laptop and board-level repair. 24+ brands, GST invoice, same-day dispatch across India.';

/**
 * F2 — keyboard-aware bottom sheets (see `components/ui/Sheet.tsx`).
 *
 * `interactive-widget=resizes-content` makes the browser shrink the LAYOUT viewport to the area above
 * the on-screen keyboard. That is the one signal that is consistent across devices and across steps: on
 * Android Chrome `visualViewport.height` wobbles between a numeric field and the 6 OTP boxes (the
 * autofill suggestion strip comes and goes), so a sheet measured from it lands at a different height per
 * step — the residual "jump" between the phone and OTP steps. With `resizes-content`, `window.innerHeight`
 * is the authoritative above-keyboard height and is identical for both numeric keyboards, so the Sheet
 * rests at exactly the same place on every step. The page behind the sheet reflows, but it is dimmed by
 * the backdrop and the Sheet itself is held steady, so nothing visible moves. iOS Safari ignores this and
 * keeps the layout viewport stable; the Sheet falls back to `visualViewport` there. width/initialScale
 * restate Next's defaults.
 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  interactiveWidget: 'resizes-content',
};

export const metadata: Metadata = {
  metadataBase: new URL(config.siteUrl),
  title: { default: title, template: '%s · AKTTOOLS' },
  description,
  applicationName: org.name,
  icons: { icon: '/akt-logo-mark.png' },
  // Indexing is gated by env → staging stays out of Google until cutover.
  robots: config.indexable ? { index: true, follow: true } : { index: false, follow: false },
  openGraph: {
    type: 'website',
    siteName: org.name,
    title,
    description,
    url: config.siteUrl,
    locale: 'en_IN',
    images: [`${config.siteUrl}${org.logo}`],
  },
  twitter: { card: 'summary_large_image', title, description, images: [`${config.siteUrl}${org.logo}`] },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sans.variable}>
      <head>
        <Analytics />
        <JsonLd data={[organizationSchema(), websiteSchema(), localBusinessSchema()]} />
      </head>
      <body>
        <AnalyticsNoScript />
        <ScrollRestorer />
        <CartProvider>
          <AuthModalProvider>
           <WishlistProvider>
            <MobileTitleProvider>
              <div className="flex min-h-screen flex-col">
                <Header />
                <main className="flex-1 pb-4">{children}</main>
                <Footer />
                <div className="h-14 sm:hidden" aria-hidden />
              </div>
              <BottomNav />
              <CartDrawer />
              <LoginModal />
              <ConsentBanner />
            </MobileTitleProvider>
           </WishlistProvider>
          </AuthModalProvider>
        </CartProvider>
      </body>
    </html>
  );
}
