import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/**
 * Bottom-nav routing guard (regression 2026-12-21).
 *
 * The Explore tab used to be `<Link href="/search">`, and the /search route redirects an EMPTY query
 * to /categories for SEO — so tapping Explore opened the Categories page, making Explore and Categories
 * the same destination. The user reported it as a basic, repeat blocker. This test locks the invariant
 * so it cannot come back silently: Explore opens the search SHEET (not a route), and no bottom-nav tab
 * points at a route that redirects onto another tab.
 */

const h = vi.hoisted(() => ({ pathname: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => h.pathname }));
vi.mock('@/lib/cart', () => ({ useCart: () => ({ count: 0 }) }));
vi.mock('@/lib/chrome', () => ({ chromeFor: () => ({ bottomNav: true }) }));
// Stub the search surface so we can assert "Explore opens it" without mounting the live autocomplete.
vi.mock('@/components/ui/Sheet', () => ({
  Sheet: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? <div data-testid="search-sheet">{children}</div> : null),
}));
vi.mock('@/components/SearchAutocomplete', () => ({ SearchAutocomplete: () => <div data-testid="search-autocomplete" /> }));

import { BottomNav } from '../BottomNav';

// Routes that redirect a placeholder/empty visit onto another destination. A bottom-nav tab must never
// link to one of these — that is exactly how Explore (→ /search → /categories) collapsed into Categories.
const REDIRECTS: Record<string, string> = { '/search': '/categories' };

describe('BottomNav — routing guard', () => {
  it('Explore opens the search sheet (not a route), and every tab lands on a distinct, non-redirecting page', async () => {
    render(<BottomNav />);

    const links = Array.from(document.querySelectorAll('nav[aria-label="Primary"] a')) as HTMLAnchorElement[];
    const hrefs = links.map((a) => a.getAttribute('href') ?? '');

    // No tab may link to a route that redirects away (the Explore→/search→/categories trap).
    for (const href of hrefs) {
      expect(REDIRECTS[href], `bottom-nav tab must not link to redirecting route ${href}`).toBeUndefined();
    }

    // After resolving any known redirect, every tab is a distinct destination — no two tabs collide.
    const resolved = hrefs.map((hr) => REDIRECTS[hr] ?? hr);
    expect(new Set(resolved).size).toBe(resolved.length);

    // Explore is a button that opens the search sheet, not a navigation.
    const explore = screen.getByRole('button', { name: /explore/i });
    expect(explore).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByTestId('search-sheet')).toBeNull();
    await userEvent.click(explore);
    expect(screen.getByTestId('search-sheet')).toBeInTheDocument();
  });
});
