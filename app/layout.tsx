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
 * F2 — keyboard-aware bottom sheets, handled in the app via the VisualViewport API (see
 * `components/ui/Sheet.tsx`), NOT by resizing the layout viewport.
 *
 * We deliberately keep the browser default `interactive-widget=resizes-visual` (i.e. we do NOT set
 * `resizes-content`). `resizes-content` shrinks the whole LAYOUT viewport when the on-screen keyboard
 * opens, which reflows the page behind the sheet and re-anchors the fixed overlay mid keyboard
 * animation — the visible "jump / fluctuation" on Android — and it is ignored by iOS Safari entirely.
 *
 * Instead the Sheet measures `window.visualViewport` and glues the panel just above the keyboard with a
 * CSS inset (`--kb-inset`). The layout viewport stays stable (nothing behind the sheet moves), the
 * panel tracks the keyboard on both Android Chrome and iOS Safari, and the math degrades to a 0 inset
 * when there is no keyboard or no VisualViewport support. width/initialScale restate Next's defaults.
 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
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
