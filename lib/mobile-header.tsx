'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Mobile header title plumbing. The mobile chrome is an app-style compact bar (back + page title +
 * cart). Most pages get their title from a pathname map (see MobileTopBar); pages whose title is not
 * in the URL (a category name, a product name) publish it with <SetMobileTitle title="…" />.
 *
 * The entry carries the pathname it was set for, so a stale title from a previous page is never shown:
 * MobileTopBar only trusts the entry when entry.path === the current pathname.
 */
type Entry = { path: string; title: string } | null;

const Ctx = createContext<{ entry: Entry; setEntry: (e: Entry) => void }>({ entry: null, setEntry: () => {} });

export function MobileTitleProvider({ children }: { children: React.ReactNode }) {
  const [entry, setEntry] = useState<Entry>(null);
  const value = useMemo(() => ({ entry, setEntry }), [entry]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMobileTitleEntry(): Entry {
  return useContext(Ctx).entry;
}

/** Rendered by a page (server or client) to publish its mobile-header title. Renders nothing. */
export function SetMobileTitle({ title }: { title: string }) {
  const { setEntry } = useContext(Ctx);
  const path = usePathname();
  useEffect(() => {
    setEntry({ path, title });
  }, [path, title, setEntry]);
  return null;
}
