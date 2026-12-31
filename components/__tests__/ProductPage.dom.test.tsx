import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('next/image', () => ({ default: ({ fill: _f, priority, ...p }: Record<string, unknown>) => <img {...(p as object)} data-priority={priority ? 'yes' : undefined} /> }));
vi.mock('../ProductImageViewer', () => ({ ProductImageViewer: ({ open, initialIndex }: { open: boolean; initialIndex: number }) => (open ? <div role="dialog">viewer {initialIndex + 1}</div> : null) }));

import { ProductGallery } from '../ProductGallery';
import { DeliveryCheck } from '../DeliveryCheck';
import { ProductFeatures } from '../ProductFeatures';
import { ProductSections } from '../ProductSections';

const five = [1, 2, 3, 4, 5].map((n) => `https://x.test/${n}.jpg`);
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 300 });
  HTMLElement.prototype.scrollTo = vi.fn() as never;
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('photos', () => {
  const count = () => screen.getByTestId('product-gallery-count').textContent;
  const big = () => screen.getAllByRole('button', { hidden: true }).filter((b) => /full screen/.test(b.getAttribute('aria-label') ?? '')).flatMap((b) => [...b.querySelectorAll('img')]);

  it('arrows, small photos and arrow keys change the photo in place; only the big photo opens full screen', () => {
    render(<ProductGallery images={five} name="Tool" />);
    expect(count()).toBe('1 / 5');
    fireEvent.click(screen.getByRole('button', { name: 'Previous photo' })); expect(count()).toBe('1 / 5');
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' })); expect(count()).toBe('2 / 5');
    fireEvent.click(screen.getByRole('button', { name: 'Show photo 5 of 5' })); expect(count()).toBe('5 / 5');
    fireEvent.keyDown(document.body, { key: 'ArrowRight' }); expect(count()).toBe('5 / 5');
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' }); expect(count()).toBe('4 / 5');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Open photo 4 of 5 full screen/ }));
    expect(screen.getByRole('dialog')).toHaveTextContent('viewer 4');
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' }); expect(count()).toBe('4 / 5'); // the viewer has its own keys
  });

  it('arrow keys do nothing while typing, with Alt (Back), or in another dialog', () => {
    render(<><ProductGallery images={five} name="Tool" /><input aria-label="pin" /></>);
    fireEvent.keyDown(screen.getByLabelText('pin'), { key: 'ArrowRight' });
    fireEvent.keyDown(document.body, { key: 'ArrowRight', altKey: true });
    expect(count()).toBe('1 / 5');
    render(<div role="dialog" />);
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(count()).toBe('1 / 5');
  });

  it('keyboard focus follows the photo, so Enter opens the one shown', () => {
    render(<ProductGallery images={five} name="Tool" />);
    screen.getByTestId('product-gallery-open').focus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByTestId('product-gallery-open'));
    fireEvent.click(document.activeElement!);
    expect(screen.getByRole('dialog')).toHaveTextContent('viewer 2');
  });

  it('a swipe (sideways scroll) changes the photo', () => {
    render(<ProductGallery images={five} name="Tool" />);
    const t = screen.getByTestId('product-gallery-track');
    t.scrollLeft = 600; fireEvent.scroll(t);
    expect(count()).toBe('3 / 5');
  });

  it('the page does not download all photos: first with priority, then only the next one', () => {
    render(<ProductGallery images={five} name="Tool" />);
    expect(big()).toHaveLength(1);
    expect(big()[0]).toHaveAttribute('data-priority', 'yes');
    fireEvent.load(big()[0]!);
    expect(big()).toHaveLength(2);
  });

  it('one photo: no arrows, no count, no small photos; no photo: a placeholder', () => {
    render(<ProductGallery images={five.slice(0, 1)} name="Tool" />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByTestId('product-gallery-count')).toBeNull();
    cleanup();
    render(<ProductGallery images={[]} name="Tool" />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('delivery check', () => {
  const ask = async (pin: string, answer: unknown, status = 200) => {
    const f = vi.fn(async () => { if (answer instanceof Error) throw answer; return { status, json: async () => answer }; });
    vi.stubGlobal('fetch', f);
    render(<DeliveryCheck weightKg={1.5} />);
    fireEvent.change(screen.getByLabelText('Check delivery to your area'), { target: { value: pin } });
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    await waitFor(() => expect(screen.getByRole('status')).not.toHaveTextContent('Checking'));
    const text = screen.getByRole('status').textContent!; cleanup();
    return { text, f };
  };
  it('has a message for every answer, and never says "no" when the check failed', async () => {
    const yes = await ask('110001', { ok: true, result: 'yes', city: 'Mumbai', normal: true });
    expect(yes.text).toBe('Yes, we deliver to Mumbai.Delivery in 3 to 8 working days, excluding major public holidays.');
    expect(JSON.parse((yes.f.mock.calls as unknown as [string, { body: string }][])[0]![1].body)).toEqual({ pincode: '110001', weight: 1.5 });
    expect((await ask('110001', { ok: true, result: 'yes', city: 'Delhi', normal: false })).text).toBe('Yes, we deliver to Delhi.');
    expect((await ask('110001', { ok: true, result: 'yes', city: 'Delhi', normal: false, borzo: 'today' })).text).toBe('Yes, we deliver to Delhi.Fast delivery: order before 12 noon to get it today, or by tomorrow at the latest.Choose Borzo at checkout.');
    expect((await ask('201301', { ok: true, result: 'yes', city: 'Noida', normal: false, borzo: 'available' })).text).toBe('Yes, we deliver to Noida.Fast delivery available.Choose Borzo at checkout.');
    expect((await ask('110001', { ok: true, result: 'yes', city: 'Delhi', normal: false, borzo: 'tomorrow' })).text).toBe('Yes, we deliver to Delhi.Fast delivery: get it by tomorrow at the latest.Choose Borzo at checkout.');
    expect((await ask('999999', { ok: true, result: 'yes', city: '', normal: false })).text).toBe('Yes, we deliver to this pin code.');
    const short = await ask('1100', {}); expect(short.text).toBe('Please enter all 6 digits.'); expect(short.f).not.toHaveBeenCalled();
    expect((await ask('000000', { ok: true, result: 'unknown-pincode' })).text).toMatch(/could not find this pin code/);
    expect((await ask('110001', { ok: true, result: 'none' })).text).toMatch(/could not find a delivery option.*You can still order/);
    for (const [a, s] of [[{ ok: false }, 502], [new Error('x'), 0], [{ ok: false }, 429]] as const) {
      const t = (await ask('110001', a, s)).text;
      expect(t).toMatch(/You can still order\.$/); expect(t).not.toMatch(/deliver/);
    }
  });
});

describe('delivery check and quantity', () => {
  it('another weight clears the old answer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ status: 200, json: async () => ({ ok: true, result: 'yes', city: 'Delhi', normal: false }) })));
    const { rerender } = render(<DeliveryCheck weightKg={1} />);
    fireEvent.change(screen.getByLabelText('Check delivery to your area'), { target: { value: '110001' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Yes, we deliver'));
    rerender(<DeliveryCheck weightKg={2} />);
    expect(screen.getByRole('status')).toHaveTextContent('See if we deliver to you');
  });
});

describe('delivery check left open', () => {
  it('the Borzo time goes away when noon passes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.parse('2026-12-29T11:55:00+05:30'));
    try {
      vi.stubGlobal('fetch', vi.fn(async () => ({ status: 200, json: async () => ({ ok: true, result: 'yes', city: 'Delhi', normal: false, borzo: 'today' }) })));
      render(<DeliveryCheck weightKg={1} />);
      fireEvent.change(screen.getByLabelText('Check delivery to your area'), { target: { value: '110001' } });
      fireEvent.click(screen.getByRole('button', { name: 'Check' }));
      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('before 12 noon'));
      fireEvent(document, new Event('visibilitychange'));
      expect(screen.getByRole('status')).toHaveTextContent('before 12 noon');
      vi.setSystemTime(Date.parse('2026-12-29T12:00:30+05:30'));
      fireEvent(document, new Event('visibilitychange'));
      expect(screen.getByRole('status')).toHaveTextContent('See if we deliver to you');
    } finally { vi.useRealTimers(); }
  });
});

describe('delivery check asked just before noon', () => {
  it('does not keep the morning text when the answer comes after noon', async () => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.parse('2026-12-29T11:59:50+05:30'));
    try {
      vi.stubGlobal('fetch', vi.fn(async () => {
        vi.setSystemTime(Date.parse('2026-12-29T12:00:02+05:30'));
        return { status: 200, json: async () => ({ ok: true, result: 'yes', city: 'Delhi', normal: false, borzo: 'today' }) };
      }));
      render(<DeliveryCheck weightKg={1} />);
      fireEvent.change(screen.getByLabelText('Check delivery to your area'), { target: { value: '110001' } });
      fireEvent.click(screen.getByRole('button', { name: 'Check' }));
      expect(screen.getByRole('status')).toHaveTextContent('Checking');
      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('See if we deliver to you'));
    } finally { vi.useRealTimers(); }
  });
});

describe('product text', () => {
  it('folded features stay in the HTML', () => {
    const items = Array.from({ length: 12 }, (_, i) => `Feature ${i + 1}`);
    const { container } = render(<ProductFeatures items={items} />);
    expect(container.querySelectorAll('li')).toHaveLength(12);
    expect(container.querySelectorAll('li.hidden')).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: 'Show all features' }));
    expect(container.querySelectorAll('li.hidden')).toHaveLength(0);
  });
  it('questions and answers only when the product has them, and no empty headings', () => {
    const base = { description: null, specs: [], features: [], attrs: [] };
    render(<ProductSections {...base} sections={[{ kind: 'heading', text: 'FAQ' }, { kind: 'para', text: 'Q1. Is it new?' }, { kind: 'para', text: 'Yes.' }]} />);
    expect(screen.getByRole('heading', { name: 'Questions and answers' })).toBeInTheDocument();
    cleanup();
    render(<ProductSections {...base} sections={[{ kind: 'para', text: 'Only text' }]} />);
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['About this product']);
    cleanup();
    expect(render(<ProductSections {...base} sections={[]} />).container).toBeEmptyDOMElement();
  });
});
