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
 * F2 — keyboard-aware bottom sheets. The shared `Sheet` primitive anchors the panel to the bottom of
 * the LAYOUT viewport (`items-end`). Android Chrome's default (`resizes-visual`) overlays the on-screen
 * keyboard WITHOUT shrinking the layout viewport, so a short bottom sheet (e.g. the login OTP sheet)
 * and its submit button end up BEHIND the keyboard. `interactive-widget=resizes-content` makes the
 * layout viewport shrink when the keyboard opens, so every bottom sheet (login, address, coupon,
 * support filters) — and its CTA — stays above the keyboard. width/initialScale restate Next's
 * defaults so adding this export does not change the base responsive meta.
 * NOTE: iOS Safari ignores `interactive-widget`; that path must be validated on a real device.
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
