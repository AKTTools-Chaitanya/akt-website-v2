import { beforeEach, describe, expect, it, vi } from 'vitest';
import { borzoPromise, courierWeight } from '../delivery-check';
import { splitFaq } from '../product-faq';

let n = 0; // a new pin code each time: answers are kept
const pin = () => String(200000 + ++n);
const req = (body: unknown, ip = `ip${n}`) => new Request('http://x/api/delivery/check', { method: 'POST', body: JSON.stringify(body), headers: { 'x-real-ip': ip } });
const place = { status: true, data: { states: { StateName: 'MAHARASHTRA', CityName: 'Mumbai' } } };
const courier = (common: unknown[], fast: unknown = null, delivery: unknown = { zone: 'OTHER', closed_day: false }) => ({ status: true, data: { common_shipping_charges: common, fast_delivery_charges: fast, delivery } });
const at = (city: string, state: string) => ({ status: true, data: { states: { StateName: state, CityName: city } } });
let calls: { url: string; body: string }[];
function backend(states: unknown, charges: unknown) {
  calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, o: { body: string }) => {
    calls.push({ url, body: o.body });
    const a = url.endsWith('states') ? states : charges;
    if (a instanceof Error) throw a;
    return { json: async () => a };
  }));
}
beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));
const post = async (body: unknown, ip?: string) => { const { POST } = await import('@/app/api/delivery/check/route'); const r = await POST(req(body, ip)); return { status: r.status, ...(await r.json()) }; };

describe('courierWeight', () => {
  it('weight: 0.5 kg when missing, half kilos up', () => expect([0, -1, NaN, 0.1, 0.5, 0.51, 6].map(courierWeight)).toEqual([0.5, 0.5, 0.5, 0.5, 0.5, 1, 6]));
});

describe('POST /api/delivery/check', () => {
  it('answers with the city and that a normal courier goes there, sends no customer details, and keeps the answer', async () => {
    backend(place, courier([{ courier_name: 'B', shippingrate: 90, etd: '2' }, { courier_name: 'A', shippingrate: 60, etd: '5' }]));
    const p = pin();
    expect(await post({ pincode: p, weight: 0, phone: '999' })).toMatchObject({ status: 200, ok: true, result: 'yes', city: 'Mumbai', normal: true, borzo: null });
    expect(calls[1]!.body).toBe(`total_weight=0.5&delivery_postcode=${p}&address=Mumbai%2C+MAHARASHTRA&phone=9640057000`); // the shop's number
    await post({ pincode: p, weight: 0.3 });
    expect(calls).toHaveLength(2);
  });
  it('tells apart: not 6 digits, unknown pin code, no option, failed', async () => {
    backend(place, courier([]));
    for (const bad of ['11000', '1100011', 'abcdef', 110001, undefined]) expect(await post({ pincode: bad })).toMatchObject({ status: 422, ok: false });
    expect(calls).toHaveLength(0);
    expect(await post({ pincode: pin() })).toMatchObject({ ok: true, result: 'none' });
    backend({ status: false }, courier([])); expect(await post({ pincode: pin() })).toMatchObject({ ok: true, result: 'unknown-pincode' });
    backend(place, { status: false, message: 'Pincode is not serviceable' }); expect(await post({ pincode: pin() })).toMatchObject({ ok: true, result: 'none' });
    for (const c of [new Error('down'), { status: false, message: 'An unexpected error occurred.' }, null]) { backend(place, c); expect(await post({ pincode: pin() })).toMatchObject({ status: 502, ok: false }); }
    backend({ status: true, data: { states: { StateName: 'TELANGANA' } } }, courier([], { courier_name: 'Fast' }));
    expect(await post({ pincode: pin() })).toMatchObject({ ok: true, result: 'yes', city: '', normal: false });
  });
  it('a failure is not kept; a visitor is limited, saved answers still work', async () => {
    const p = pin();
    backend(place, new Error('down')); await post({ pincode: p }, 'v');
    backend(place, courier([{ courier_name: 'A', etd: '3' }])); expect(await post({ pincode: p }, 'v')).toMatchObject({ result: 'yes' });
    let last = { status: 0 }; for (let i = 0; i < 14; i++) last = await post({ pincode: pin() }, 'v');
    expect(last.status).toBe(429);
    expect((await post({ pincode: p }, 'v')).status).toBe(200);
    expect((await post({ pincode: pin() }, 'other')).status).toBe(200);
  });
});

describe('limits', () => {
  it('a pin code lookup that hangs fails after 15 seconds and is not kept', async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
      const p = pin();
      const answer = post({ pincode: p }, 'hang');
      await vi.advanceTimersByTimeAsync(15_100);
      expect(await answer).toMatchObject({ status: 502, ok: false });
      backend(place, courier([{ courier_name: 'A', etd: '3' }]));
      expect(await post({ pincode: p }, 'hang')).toMatchObject({ result: 'yes' });
    } finally { vi.useRealTimers(); }
  });
  it('the whole site asks at most 40 new questions a minute', async () => {
    const { mayAsk } = await import('../delivery-check');
    vi.useFakeTimers(); vi.setSystemTime(Date.now() + 120_000);
    try { expect(Array.from({ length: 60 }, (_, i) => mayAsk(`many${i}`)).filter(Boolean)).toHaveLength(40); } finally { vi.useRealTimers(); }
  });
});

describe('splitFaq', () => {
  const h = (text: string) => ({ kind: 'heading' as const, text }); const t = (text: string) => ({ kind: 'para' as const, text });
  it('takes the questions out word for word and stops at the next part', () => {
    expect(splitFaq([t('a'), h('FAQ'), h('Q1. Why?'), t('Because.'), t('More.'), h('Warranty'), t('b')])).toEqual({ faq: [{ q: 'Q1. Why?', a: ['Because.', 'More.'] }], rest: [t('a'), h('Warranty'), t('b')] });
    expect(splitFaq([h('Frequently Asked Questions (FAQ)'), { kind: 'list', items: ['Why?', 'So.', 'How?', 'Thus.'] }]).faq).toHaveLength(2);
  });
  it('leaves the text alone when the shape is not clear', () => {
    for (const b of [[t('a')], [h('FAQ'), t('no question')], [h('FAQ'), t('Why?')], [h('FAQ'), t('Why?'), t('How?'), t('x')], [h('FAQ')]]) expect(splitFaq(b)).toEqual({ faq: [], rest: b });
  });
});

describe('Delhi NCR: a time only with Borzo', () => {
  beforeEach(() => vi.resetModules()); // the request limit must not remember today's clock from the tests above
  const ist = (t: string) => Date.parse(`${t}+05:30`);
  it.each([
    ['Tuesday 11:59', '2026-12-29T11:59:59', 'today'],
    ['Tuesday 12:00', '2026-12-29T12:00:00', 'tomorrow'],
    ['Tuesday 00:05', '2026-12-29T00:05:00', 'today'],
    ['Saturday after 12', '2027-01-02T18:00:00', 'tomorrow'],
    ['Sunday before 12', '2027-01-03T09:00:00', 'today'],
    ['Sunday after 12', '2027-01-03T12:00:00', 'tomorrow'],
    ['Sunday 23:59', '2027-01-03T23:59:59', 'tomorrow'],
    ['Monday', '2027-01-04T10:00:00', 'available'],
    ['Monday 23:59', '2027-01-04T23:59:59', 'available'],
    ['Tuesday 00:00', '2027-01-05T00:00:00', 'today'],
    ['30 December after 12', '2026-12-30T15:00:00', 'tomorrow'],
    ['31 December before 12 (tomorrow is a holiday)', '2026-12-31T09:00:00', 'available'],
    ['31 December after 12', '2026-12-31T12:00:00', 'available'],
    ['1 January', '2027-01-01T10:00:00', null],
    ['1 January 00:00', '2027-01-01T00:00:00', null],
    ['1 January 23:59', '2027-01-01T23:59:59', null],
    ['2 January before 12', '2027-01-02T00:00:00', 'today'],
  ])('%s', (_, t, want) => {
    expect(borzoPromise('DELHI', ist(t))).toBe(want);
    expect(borzoPromise('NCR', ist(t))).toBe(want && 'available'); // never a time outside Delhi
  });

  const borzo = { courier_name: 'Borzo Shipping Service', shippingrate: 160, etd: '' };
  const normal = { courier_name: 'Delhivery', shippingrate: 60, etd: '4' };
  const delhi = at('Delhi', 'DELHI');
  const ask = async (t: string, states: unknown, charges: unknown, p = pin()) => {
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(ist(t));
    try { backend(states, charges); return await post({ pincode: p }, `delhi${n}`); } finally { vi.useRealTimers(); }
  };
  const TUE = '2026-12-29T10:00:00';
  it('Delhi and Noida with Borzo', async () => {
    expect(await ask(TUE, delhi, courier([borzo, normal], null, { zone: 'DELHI' }))).toMatchObject({ result: 'yes', city: 'Delhi', normal: false, borzo: 'today' });
    expect(await ask(TUE, at('Noida', 'UTTAR PRADESH'), courier([borzo, normal], null, { zone: 'NCR' }))).toMatchObject({ city: 'Noida', normal: false, borzo: 'available' });
  });
  it.each([
    ['without Borzo', courier([normal], null, { zone: 'DELHI' })],
    ['another name', courier([{ ...borzo, courier_name: 'Borzo' }], null, { zone: 'DELHI' })],
    ['Borzo without a price', courier([{ ...borzo, shippingrate: null }], null, { zone: 'DELHI' })],
    ['the backend says closed', courier([borzo], null, { zone: 'DELHI', closed_day: true })],
    ['no delivery info', courier([borzo, normal], null, null)],
    ['zone does not fit', courier([normal], borzo, { zone: 'OTHER' })],
  ])('Delhi, no time: %s', async (_, c) => expect(await ask(TUE, delhi, c)).toMatchObject({ result: 'yes', city: 'Delhi', normal: false, borzo: null }));
  it('Mumbai gets the normal promise and no Borzo time', async () =>
    expect(await ask(TUE, place, courier([normal], borzo))).toMatchObject({ city: 'Mumbai', normal: true, borzo: null }));
  it('only Borzo or only a fast option outside Delhi: yes, but no promise of a normal courier', async () => {
    for (const c of [courier([borzo]), courier([], borzo)]) expect(await ask(TUE, place, c)).toMatchObject({ result: 'yes', normal: false, borzo: null });
  });
  it('a saved answer from 11:55 says the right thing at 12:05, without a new courier call', async () => {
    const p = pin(); const c = courier([borzo], null, { zone: 'DELHI' });
    expect(await ask('2026-12-29T11:55:00', delhi, c, p)).toMatchObject({ borzo: 'today' });
    expect(await ask('2026-12-29T12:05:00', delhi, c, p)).toMatchObject({ borzo: 'tomorrow' });
    expect(calls).toHaveLength(0);
  });
});
