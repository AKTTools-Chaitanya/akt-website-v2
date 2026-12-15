import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config', () => ({
  config: { apiBase: 'https://test.local', readOnly: false },
  // getProductsByIds / productUrl helpers used indirectly by imported modules:
  productUrl: (s: string) => `/product/${s}`,
  categoryUrl: (s: string) => `/c/${s}`,
  brandUrl: (s: string) => `/b/${s}`,
  searchUrl: (q: string) => `/search?q=${q}`,
  bench: { lowStockThreshold: 5 },
}));

import { buyAgainMeta } from '../buy-again';
import { buyAgainHistory } from '../orders-api';
import { getProductsByIds } from '../api';

const DOT = '·';

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
function stub(body: unknown, status = 200) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return { status, ok: status >= 200 && status < 300, json: async () => body } as Response;
  }));
}
const lastBody = () => new URLSearchParams(String(calls[calls.length - 1].init.body ?? ''));
const lastHeaders = () => (calls[calls.length - 1].init.headers ?? {}) as Record<string, string>;

beforeEach(() => { calls = []; });
afterEach(() => { vi.unstubAllGlobals(); });

describe('buyAgainMeta — "N orders · Mon YYYY", pure + null-safe', () => {
  it('both parts', () => expect(buyAgainMeta(4, '2026-03-10 09:00:00')).toBe(`4 orders ${DOT} Mar 2026`));
  it('singular order', () => expect(buyAgainMeta(1, '2026-03-01')).toBe(`1 order ${DOT} Mar 2026`));
  it('count only when no date', () => expect(buyAgainMeta(5, null)).toBe('5 orders'));
  it('date only when no count', () => expect(buyAgainMeta(null, '2026-12-01')).toBe('Dec 2026'));
  it('null when it has nothing', () => expect(buyAgainMeta(null, null)).toBeNull());
  it('zero count is not a count', () => expect(buyAgainMeta(0, '2026-03-01')).toBe('Mar 2026'));
  it('unparseable date drops the month, keeps the count', () => expect(buyAgainMeta(3, 'not-a-date')).toBe('3 orders'));
  it('reads the YYYY-MM prefix as text (no timezone shift)', () => expect(buyAgainMeta(null, '2026-01-31 23:30:00')).toBe('Jan 2026'));
});

describe('buyAgainHistory — api-app-buy-again, both wire shapes', () => {
  it('bare-number pids → ids, buys/lastBought null, order preserved', async () => {
    stub({ status: true, data: { pids: [3, 1, 2] } });
    const out = await buyAgainHistory('TKN', 'dev1');
    expect(out).toEqual([
      { id: 3, buys: null, lastBought: null },
      { id: 1, buys: null, lastBought: null },
      { id: 2, buys: null, lastBought: null },
    ]);
    expect(calls[0].url).toContain('api-app-buy-again');
    expect(lastHeaders().Authorization).toBe('TKN');
  });

  it('object pids → carry buys + last_bought', async () => {
    stub({ status: true, data: { pids: [{ pid: 5, buys: 4, last_bought: '2026-03-10 09:00:00' }] } });
    expect(await buyAgainHistory('TKN', 'dev1')).toEqual([{ id: 5, buys: 4, lastBought: '2026-03-10 09:00:00' }]);
  });

  it('drops non-positive / non-integer ids and dedups', async () => {
    stub({ status: true, data: { pids: [0, -1, 'x', 2, 2, { pid: 2 }, { pid: 7 }] } });
    expect((await buyAgainHistory('TKN', 'dev1')).map((e) => e.id)).toEqual([2, 7]);
  });

  it('a count the server did not send stays null (never guessed at 1)', async () => {
    stub({ status: true, data: { pids: [{ pid: 9 }, { pid: 10, buys: 0 }, { pid: 11, buys: -2 }] } });
    expect(await buyAgainHistory('TKN', 'dev1')).toEqual([
      { id: 9, buys: null, lastBought: null },
      { id: 10, buys: null, lastBought: null },
      { id: 11, buys: null, lastBought: null },
    ]);
  });

  it('non-string last_bought → null', async () => {
    stub({ status: true, data: { pids: [{ pid: 9, buys: 2, last_bought: 12345 }] } });
    expect(await buyAgainHistory('TKN', 'dev1')).toEqual([{ id: 9, buys: 2, lastBought: null }]);
  });

  it('status:false (empty history) → [] (not an error)', async () => {
    stub({ status: false, message: 'Records not found' });
    expect(await buyAgainHistory('TKN', 'dev1')).toEqual([]);
  });

  it('non-array pids → []', async () => {
    stub({ status: true, data: { pids: 'nope' } });
    expect(await buyAgainHistory('TKN', 'dev1')).toEqual([]);
  });

  it('forwards page only when asked; default request carries neither page nor limit', async () => {
    stub({ status: true, data: { pids: [] } });
    await buyAgainHistory('TKN', 'dev1');
    expect(lastBody().has('page')).toBe(false);
    expect(lastBody().has('limit')).toBe(false);

    stub({ status: true, data: { pids: [] } });
    await buyAgainHistory('TKN', 'dev1', { page: 2 });
    expect(lastBody().get('page')).toBe('2');
  });
});

describe('getProductsByIds — live hydrate, order + defence', () => {
  it('re-imposes the requested order and filters to requested ids (prod whole-catalogue bug)', async () => {
    stub({ status: true, data: { products: [{ pro_id: 1 }, { pro_id: 2 }, { pro_id: 3 }, { pro_id: 999 }] } });
    const out = await getProductsByIds([3, 1, 2]);
    expect(out.map((p) => Number(p.pro_id))).toEqual([3, 1, 2]);
  });

  it('sends include_oos=1 so sold-out products are kept', async () => {
    stub({ status: true, data: { products: [{ pro_id: 1 }] } });
    await getProductsByIds([1]);
    expect(lastBody().get('include_oos')).toBe('1');
    expect(lastBody().get('type')).toBe('ids');
  });

  it('a deleted id simply drops out', async () => {
    stub({ status: true, data: { products: [{ pro_id: 7 }] } });
    expect((await getProductsByIds([7, 8])).map((p) => Number(p.pro_id))).toEqual([7]);
  });

  it('empty id list makes no request', async () => {
    stub({ status: true, data: { products: [] } });
    expect(await getProductsByIds([])).toEqual([]);
    expect(calls.length).toBe(0);
  });
});
