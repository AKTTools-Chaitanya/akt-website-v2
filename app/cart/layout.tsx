import type { Metadata } from 'next';

// The cart page itself is a client component, so its robots directive lives here (a server-component
// pass-through layout). The cart is per-visitor and must never be indexed: robots.txt also disallows
// /cart on prod, but a disallow is not a de-index — a server-rendered noindex,nofollow is.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function CartLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
