import { describe, it, expect } from 'vitest';
import { rankOptions, badgesFor } from '@/components/checkout/DeliverySheet';
import type { ShippingOption } from '@/lib/cart-types';

const opt = (id: string, rate_paise: number, eta = ''): ShippingOption => ({ id, name: id, rate_paise, eta });

describe('delivery sheet ordering + badges', () => {
  it('ranks cheapest first without dropping any option', () => {
    const list = [opt('b', 9900), opt('a', 4900), opt('c', 0)];
    const ranked = rankOptions(list);
    expect(ranked.map((o) => o.id)).toEqual(['c', 'a', 'b']);
    expect(ranked).toHaveLength(list.length); // nothing is hidden
  });

  it('does not mutate the input array', () => {
    const list = [opt('b', 9900), opt('a', 4900)];
    rankOptions(list);
    expect(list.map((o) => o.id)).toEqual(['b', 'a']);
  });

  it('badges only the lowest-charge courier as Cheapest, and only with 2+ options', () => {
    const ranked = rankOptions([opt('b', 9900), opt('a', 4900), opt('c', 0)]);
    expect(badgesFor(ranked)).toEqual({ c: 'Cheapest' });
  });

  it('shows no badge for a single option (nothing to compare against)', () => {
    expect(badgesFor([opt('solo', 5000)])).toEqual({});
  });

  it('never invents a Fastest badge — the web contract carries no speed class', () => {
    const badges = badgesFor(rankOptions([opt('a', 4900, '2–3 days'), opt('b', 9900, 'next day')]));
    expect(Object.values(badges)).not.toContain('Fastest');
  });
});
