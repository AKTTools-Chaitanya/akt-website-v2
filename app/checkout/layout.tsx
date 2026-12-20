import type { Metadata } from 'next';

// The checkout page is a client component, so its robots directive lives here (a server-component
// pass-through layout). Checkout is per-order and must never be indexed: robots.txt also disallows
// /checkout on prod, but a disallow is not a de-index — a server-rendered noindex,nofollow is.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function CheckoutLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
