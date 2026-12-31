import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DeliverySheet, rankOptions, badgesFor } from '../DeliverySheet';
import type { ShippingOption } from '@/lib/cart-types';

const OPTS: ShippingOption[] = [
  { id: 'c', name: 'Borzo', rate_paise: 9900, eta: '2 days' },
  { id: 'a', name: 'Delhivery', rate_paise: 4900, eta: '4 days' },
  { id: 'b', name: 'DTDC', rate_paise: 4900, eta: '3 days' },
];

describe('DeliverySheet helpers (pure)', () => {
  it('rankOptions sorts by charge ascending', () => {
    expect(rankOptions(OPTS).map((o) => o.id)).toEqual(['a', 'b', 'c']);
  });
  it('badgesFor marks ONLY the cheapest, and never infers a "Fastest" from an ETA', () => {
    const badges = badgesFor(rankOptions(OPTS));
    expect(badges).toEqual({ a: 'Cheapest' });
    expect(Object.values(badges)).not.toContain('Fastest');
  });
  it('a single option gets no badge (cheapest is only meaningful with ≥2)', () => {
    expect(badgesFor([OPTS[0]])).toEqual({});
  });
});

describe('DeliverySheet (New App parity: nothing pre-selected)', () => {
  it('with selectedId null, NO option is checked — the customer must choose', () => {
    render(<DeliverySheet open options={OPTS} selectedId={null} onClose={() => {}} onChoose={() => {}} />);
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(3);
    expect(radios.every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true);
  });

  it('choosing an option reports that id and closes the sheet', async () => {
    const onChoose = vi.fn();
    const onClose = vi.fn();
    render(<DeliverySheet open options={OPTS} selectedId={null} onClose={onClose} onChoose={onChoose} />);
    await userEvent.click(screen.getByRole('radio', { name: /Delhivery/ }));
    expect(onChoose).toHaveBeenCalledWith('a');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('the selected option is the only one checked', () => {
    render(<DeliverySheet open options={OPTS} selectedId="b" onClose={() => {}} onChoose={() => {}} />);
    expect(screen.getByRole('radio', { name: /DTDC/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /Delhivery/ })).toHaveAttribute('aria-checked', 'false');
  });

  it('the holiday note shows once, and not when only Borzo is offered', () => {
    const time = '3 to 8 working days';
    const { rerender } = render(<DeliverySheet open options={[{ ...OPTS[0]!, eta: '' }, { ...OPTS[1]!, eta: time }, { ...OPTS[2]!, eta: time }]} selectedId={null} onClose={() => {}} onChoose={() => {}} />);
    expect(screen.getAllByText('Excluding major public holidays.')).toHaveLength(1);
    expect(screen.getByRole('radio', { name: /Borzo/ })).not.toHaveTextContent(/days/);
    rerender(<DeliverySheet open options={[{ ...OPTS[0]!, eta: '' }]} selectedId={null} onClose={() => {}} onChoose={() => {}} />);
    expect(screen.queryByText(/Excluding/)).toBeNull();
  });

  it('no options → an honest empty message, no radios', () => {
    render(<DeliverySheet open options={[]} selectedId={null} onClose={() => {}} onChoose={() => {}} />);
    expect(screen.getByText(/No delivery options for this address/i)).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
  });
});
