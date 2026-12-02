import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { middleware } from '../../middleware';

const req = (url: string, method = 'GET', headers?: Record<string, string>) =>
  new NextRequest(new URL(url), { method, headers });

describe('middleware — empty /search redirect (ED-1)', () => {
  it('redirects a bare /search to /categories with a real 307', () => {
    const res = middleware(req('https://shop.test/search'));
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://shop.test/categories');
  });

  it('redirects sort-only /search (legacy Best sellers / Today\'s deals links)', () => {
    expect(middleware(req('https://shop.test/search?sort=discount')).status).toBe(307);
    expect(middleware(req('https://shop.test/search?sort=newest')).headers.get('location')).toBe('https://shop.test/categories');
  });

  it('does NOT redirect a real query or a refined browse (passes through)', () => {
    // NextResponse.next() has status 200 and no location header.
    expect(middleware(req('https://shop.test/search?q=solder')).headers.get('location')).toBeNull();
    expect(middleware(req('https://shop.test/search?brand=Relife')).headers.get('location')).toBeNull();
    expect(middleware(req('https://shop.test/search?category=Mobile%20Blade')).headers.get('location')).toBeNull();
    expect(middleware(req('https://shop.test/search?instock=1')).headers.get('location')).toBeNull();
  });
});

describe('middleware — CSRF guard still intact', () => {
  it('blocks a cross-origin mutating /api request with 403', () => {
    const res = middleware(req('https://shop.test/api/cart/items', 'POST', { host: 'shop.test', origin: 'https://evil.test' }));
    expect(res.status).toBe(403);
  });

  it('allows a same-origin mutating /api request', () => {
    const res = middleware(req('https://shop.test/api/cart/items', 'POST', { host: 'shop.test', origin: 'https://shop.test' }));
    expect(res.headers.get('location')).toBeNull();
    expect(res.status).not.toBe(403);
  });
});
