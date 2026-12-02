'use client';

import Link from 'next/link';
import { useCart } from '@/lib/cart';
import { useAuthModal } from '@/lib/auth-modal';

/**
 * Header account control. Logged-in state is inferred from the cart provider's mode
 * ('server' = an authenticated session exists; 'guest' = not). Guests get a "Sign in"
 * button that opens the OTP login modal; signed-in users get an Account link.
 */
export function AccountButton() {
  const { mode } = useCart();
  const { openLogin } = useAuthModal();
  const loggedIn = mode === 'server';

  const cls = 'flex flex-col items-center gap-0.5 rounded-lg px-2 py-1 text-ink-soft transition hover:text-brand';
  const icon = (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
    </svg>
  );

  if (loggedIn) {
    return (
      <Link href="/account" aria-label="Account" className={cls}>
        {icon}
        <span className="hidden text-[10px] font-medium sm:block">Account</span>
      </Link>
    );
  }
  return (
    <button type="button" onClick={openLogin} aria-label="Sign in" className={cls}>
      {icon}
      <span className="hidden text-[10px] font-medium sm:block">Sign in</span>
    </button>
  );
}
