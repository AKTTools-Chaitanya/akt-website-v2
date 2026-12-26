import { beforeEach, describe, expect, it, vi } from 'vitest';

/* ----- checkout-identity runs REAL against an in-memory cookie jar + a real-length secret ----- */
const jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: () => ({
    get: (k: string) => (jar.has(k) ? { value: jar.get(k)! } : undefined),
    set: (k: string, v: string) => { jar.set(k, v); },
    delete: (k: string) => { jar.delete(k); },
  }),
}));
vi.mock('@/lib/config', () => ({ config: { authCookieSecret: 'x'.repeat(32), cookieSecure: false, apiBase: 'https://t', readOnly: false } }));

const sessionRef: { current: { token: string; user: { id: number; email: string; phone: string } } | null } = {
  current: { token: 'TKN', user: { id: 227263, email: 'a@b.com', phone: '900' } },
};
vi.mock('@/lib/session', () => ({ validatedSession: vi.fn(async () => sessionRef.current) }));

const getOrderDetail = vi.fn();
vi.mock('@/lib/orders-api', () => ({ getOrderDetail: (...a: unknown[]) => getOrderDetail(...a) }));

import { POST as startFreshPOST } from '@/app/api/checkout/start-fresh/route';
import { writeIdentity, readIdentity } from '@/lib/checkout-identity';

const UID = '227263';

// Minimal OrderDetail stub — the route reads only `paid`.
const order = (paid: boolean) => ({ id: 'ORD1', paid } as unknown);

beforeEach(() => {
  jar.clear();
  getOrderDetail.mockReset();
  sessionRef.current = { token: 'TKN', user: { id: 227263, email: 'a@b.com', phone: '900' } };
});

describe('POST /api/checkout/start-fresh (AKT-PAIDFRESH)', () => {
  it('releases the identity when the stored order is confirmed PAID', async () => {
    writeIdentity({ key: 'K', ref: 'R', orderId: 'ORD1' }, UID);
    expect(readIdentity(UID)?.orderId).toBe('ORD1'); // precondition: identity present
    getOrderDetail.mockResolvedValue(order(true));

    const res = await startFreshPOST();
    const body = await res.json();

    expect(body).toEqual({ ok: true, data: { cleared: true } });
    expect(readIdentity(UID)).toBeNull(); // identity released → next checkout is fresh
  });

  it('is a NO-OP for an UNPAID order — never abandons a still-payable order’s identity', async () => {
    writeIdentity({ key: 'K', ref: 'R', orderId: 'ORD1' }, UID);
    getOrderDetail.mockResolvedValue(order(false));

    const res = await startFreshPOST();
    const body = await res.json();

    expect(body).toEqual({ ok: true, data: { cleared: false } });
    expect(readIdentity(UID)?.orderId).toBe('ORD1'); // identity preserved
  });

  it('is a NO-OP when the order cannot be read (null) — fail safe, keep the identity', async () => {
    writeIdentity({ key: 'K', ref: 'R', orderId: 'ORD1' }, UID);
    getOrderDetail.mockResolvedValue(null);

    const res = await startFreshPOST();
    expect(await res.json()).toEqual({ ok: true, data: { cleared: false } });
    expect(readIdentity(UID)?.orderId).toBe('ORD1');
  });

  it('is a NO-OP when there is no identity / no order under it (never calls the backend)', async () => {
    const res = await startFreshPOST();
    expect(await res.json()).toEqual({ ok: true, data: { cleared: false } });
    expect(getOrderDetail).not.toHaveBeenCalled();
  });

  it('401s when signed out', async () => {
    sessionRef.current = null;
    const res = await startFreshPOST();
    expect(res.status).toBe(401);
  });
});
