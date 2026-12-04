import { AccountSidebar } from '@/components/account/AccountSidebar';

/**
 * Option A account shell. Purely additive: on desktop (≥lg) it places the account sidebar to the left
 * of the page content; on mobile it adds nothing (the global MobileTopBar + BottomNav already provide
 * the app-style chrome), so every /account page renders exactly as before on phones. Child pages keep
 * their own content container, which simply centres inside the content column on desktop.
 */
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-6xl lg:px-8">
      <div className="lg:grid lg:grid-cols-[216px_1fr] lg:gap-10 lg:py-8">
        <AccountSidebar className="hidden lg:block" />
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
