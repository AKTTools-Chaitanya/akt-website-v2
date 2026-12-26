import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSerialQueue } from '../queue';
import { sharedCart } from '../shared-cart';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('createSerialQueue', () => {
  it('runs tasks strictly in order — the next starts only after the previous settles', async () => {
    const q = createSerialQueue();
    const log: string[] = [];
    const a = q(async () => {
      log.push('a:start');
      await tick(20);
      log.push('a:end');
    });
    // Enqueued immediately after a, while a is still awaiting its timer.
    const b = q(async () => {
      log.push('b:start');
      await tick(0);
      log.push('b:end');
    });
    await Promise.all([a, b]);
    // b must not start until a has fully finished — no interleaving.
    expect(log).toEqual(['a:start', 'a:end', 'b:start', 'b:end']);
  });

  it('a rejected task does not block the next (chain stays alive)', async () => {
    const q = createSerialQueue();
    const log: string[] = [];
    const a = q(async () => {
      throw new Error('boom');
    }).catch(() => log.push('a:failed'));
    const b = q(async () => {
      log.push('b:ran');
    });
    await Promise.all([a, b]);
    expect(log).toEqual(['a:failed', 'b:ran']);
  });

  it('propagates each task result to its own caller', async () => {
    const q = createSerialQueue();
    const r1 = q(async () => 1);
    const r2 = q(async () => 2);
    await expect(r1).resolves.toBe(1);
    await expect(r2).resolves.toBe(2);
  });

  it('self-heals: a task that never settles does not block the next past the guard', async () => {
    // The deadlock the production fix targets: one request that hangs forever (a stalled socket)
    // must NOT wedge the queue. With a short guard the next task still runs.
    const q = createSerialQueue(50); // 50ms guard for the test
    const log: string[] = [];
    const hung = q(() => new Promise<void>(() => { /* never settles */ }));
    const next = q(async () => { log.push('next:ran'); });
    await next; // resolves once the guard releases the chain, despite `hung` never settling
    expect(log).toEqual(['next:ran']);
    void hung;
  });

  it('does not leave the guard timer live when a task settles normally', async () => {
    // The guard timer must be cleared on settle so no timer dangles (regression guard).
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    const q = createSerialQueue(10_000);
    await q(async () => 'done');
    await tick(0);
    expect(clearSpy).toHaveBeenCalled();
    clearSpy.mockRestore();
  });
});

/**
 * The concurrency bug the queue exists to prevent: an absolute-quantity change is sent as an
 * add/minus DELTA (read current qty → send difference). Two overlapping absolute-sets both read the
 * same stale quantity and compound their deltas. Serialising the sets fixes it. This drives the real
 * `sharedCart.set` against a stateful mock backend to prove the difference.
 */
describe('sharedCart.set under concurrency', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A tiny stateful cart backend: one product, quantity mutated by add/minus deltas. */
  function mockBackend(startQty: number) {
    let qty = startQty;
    const line = () => ({
      product_id: 42, cart_qty: qty, product_price: 100, product_qty: 999,
      product_actual_price: 100, product_name: 'X', product_url: 'x', product_image: 'x.jpg',
      product_total: 100 * qty, product_gst: 0, product_min_order: 1, product_max_order: 0, product_jump_value: 1,
    });
    const snapshot = () => ({
      status: true,
      message: '',
      data: {
        cart_items: qty > 0 ? [line()] : [],
        out_of_stock_items: [],
        cart_sub_total: 100 * qty, cart_grand_total: 100 * qty, cart_gst: 0, cart_taxable: 100 * qty,
        cart_discount: 0, total_cart_items: qty > 0 ? 1 : 0, cart_total_weight: 0,
      },
    });
    vi.stubGlobal('fetch', vi.fn(async (_url: string, opts: { body: string }) => {
      const p = new URLSearchParams(opts.body);
      const path = String(_url).split('/').pop();
      if (path === 'api-update-cart-item') {
        const d = Number(p.get('quantity'));
        qty += p.get('type') === 'minus' ? -d : d;
      } else if (path === 'api-add-to-cart') {
        qty += Number(p.get('quantity'));
      }
      // api-get-cart just reflects current state.
      return { json: async () => snapshot() } as Response;
    }));
    return { current: () => qty };
  }

  it('WITHOUT the queue, overlapping sets compound (demonstrates the bug)', async () => {
    const b = mockBackend(2);
    // Two concurrent absolute-sets to 3 — both read qty=2, both send +1 → wrong.
    await Promise.all([sharedCart.set('dev', 42, 3), sharedCart.set('dev', 42, 3)]);
    expect(b.current()).toBe(4); // the bug: 2 + 1 + 1
  });

  it('WITH the queue, overlapping sets resolve to the correct quantity', async () => {
    const b = mockBackend(2);
    const q = createSerialQueue();
    await Promise.all([
      q(() => sharedCart.set('dev', 42, 3)),
      q(() => sharedCart.set('dev', 42, 3)),
    ]);
    expect(b.current()).toBe(3); // first set 2→3; second reads 3, delta 0, no-op
  });
});
