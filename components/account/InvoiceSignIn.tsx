'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthModal } from '@/lib/auth-modal';

/** The sign-in has ended: ask for it here, then draw the page again, so the same invoice opens. */
export function InvoiceSignIn() {
  const router = useRouter();
  const { open, openLogin } = useAuthModal();
  const asked = useRef(false);
  useEffect(() => {
    if (open) asked.current = true;
    else if (asked.current) {
      asked.current = false;
      router.refresh();
    }
  }, [open, router]);

  return (
    <div className="rounded-2xl border border-surface-border bg-surface p-6">
      <p className="text-sm text-ink-muted">Sign in to view this invoice.</p>
      <button type="button" onClick={openLogin} className="mt-4 rounded-lg bg-brand px-5 py-3 text-sm font-semibold text-white hover:bg-brand-700">Sign in</button>
    </div>
  );
}
