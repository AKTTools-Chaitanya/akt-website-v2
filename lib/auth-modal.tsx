'use client';

import { createContext, useContext, useState } from 'react';

/** Tiny global controller for the login modal (open/close), so any client component can trigger it. */
interface AuthModalValue {
  open: boolean;
  openLogin: () => void;
  closeLogin: () => void;
}

const AuthModalContext = createContext<AuthModalValue | null>(null);

export function AuthModalProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <AuthModalContext.Provider value={{ open, openLogin: () => setOpen(true), closeLogin: () => setOpen(false) }}>
      {children}
    </AuthModalContext.Provider>
  );
}

export function useAuthModal(): AuthModalValue {
  const ctx = useContext(AuthModalContext);
  if (!ctx) throw new Error('useAuthModal must be used within <AuthModalProvider>');
  return ctx;
}
