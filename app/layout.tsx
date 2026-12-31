import type { Metadata, Viewport } from 'next';
import { ScrollRestorer } from '@/components/ScrollRestorer';
import { BackGuard } from '@/components/BackGuard';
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
import { RouteAnalytics } from '@/components/RouteAnalytics';
import { JsonLd } from '@/components/JsonLd';
import { organizationSchema, websiteSchema, localBusinessSchema } from '@/lib/seo';
import './globals.css';
import '@/styles/cards.css';
import '@/styles/snow.css';
import { uiCards, uiSnow } from '@/lib/theme';
import { NewYearStrip } from '@/components/NewYearStrip';
import { NEW_YEAR_END, PAGE_MARKS } from '@/lib/new-year';
import { LINE_MARK } from '@/lib/whatsapp';
import { SnowFall } from '@/components/SnowFall';

// Clean, quiet, premium — the UI stays neutral so the red logo is the brand.
// Lato — the New App's typeface (400 Regular / 700 Bold / 900 Black), matching src/design-system/tokens.
const sans = Lato({ subsets: ['latin'], weight: ['400', '700', '900'], variable: '--font-sans', display: 'swap' });

const title = 'Akinfo Tools — Mobile & Laptop Repair Tools';
const description =
  'AKTTOOLS (Akinfo Tools) — genuine tools and spare parts for mobile, laptop and board-level repair. 24+ brands, GST invoice, ships across India the same or next working day.';

/**
 * We keep the browser's default keyboard behaviour (`interactive-widget=resizes-visual`): the on-screen
 * keyboard overlays the page and does NOT reflow the layout. Setting `resizes-content` here shrank the
 * layout viewport on EVERY focused input site-wide (search, checkout, account), which reflowed whole
 * pages when the keyboard opened — so it is deliberately not set. The sign-in sheet avoids keyboard
 * trouble by anchoring near the top (see `components/ui/Sheet.tsx`, the `top` anchor), the way the
 * production login does, so the keyboard simply overlays the empty space below the form and nothing moves.
 * width/initialScale restate Next's defaults.
 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(config.siteUrl),
  title: { default: title, template: `%s · ${org.searchName}` },
  description,
  applicationName: org.name,
  icons: { icon: '/akt-logo-mark.png' },
  // Indexing is gated by env → staging stays out of Google until cutover.
  robots: config.indexable ? { index: true, follow: true } : { index: false, follow: false },
  openGraph: {
    type: 'website',
    siteName: org.searchName,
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
    <html lang="en" className={sans.variable} data-ui={uiCards ? 'cards' : undefined} data-snow={uiSnow ? 'on' : undefined} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PAGE_MARKS + ';' + LINE_MARK }} />
        <Analytics />
        <JsonLd data={[organizationSchema(), websiteSchema(), localBusinessSchema()]} />
      </head>
      <body>
        <AnalyticsNoScript />
        <RouteAnalytics />
        {uiSnow && <SnowFall variant="page" />}
        <ScrollRestorer />
        <BackGuard />
        <CartProvider>
          <AuthModalProvider>
           <WishlistProvider>
            <MobileTitleProvider>
              <div className="flex min-h-screen flex-col">
                <Header />
                {Date.now() < NEW_YEAR_END && <NewYearStrip />}
                <main className="flex-1 pb-4">{children}</main>
                <Footer year={new Date().getFullYear()} />
                <div className="h-14 sm:hidden" aria-hidden />
              </div>
              <BottomNav />
              <CartDrawer />
              <LoginModal />
            </MobileTitleProvider>
           </WishlistProvider>
          </AuthModalProvider>
        </CartProvider>
      </body>
    </html>
  );
}
