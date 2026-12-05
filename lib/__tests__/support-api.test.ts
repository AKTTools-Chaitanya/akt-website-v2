import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config', () => ({ config: { apiBase: 'https://test.local', readOnly: false } }));

import { config } from '../config';
import {
  getSupportInbox, createSupport, followUpSupport, reopenSupport,
  toRequest, toCategory, toGroup, toReply, SupportUnavailableError,
} from '../support-api';

type Call = { url: string; init: RequestInit };
let calls: Call[] = [];
function stub(body: unknown, ok = true) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (!ok) throw new Error('network');
    return { status: 200, json: async () => body } as Response;
  }));
}
const lastBody = () => new URLSearchParams(String(calls[calls.length - 1].init.body ?? ''));
const lastHeaders = () => (calls[calls.length - 1].init.headers ?? {}) as Record<string, string>;

beforeEach(() => { calls = []; (config as { readOnly: boolean }).readOnly = false; });
afterEach(() => { vi.unstubAllGlobals(); });

describe('adapters', () => {
  it('toRequest maps fields, normalises reply authors, strict can_reopen, order→orderId', () => {
    const r = toRequest({
      ref: 'AKT-2026-99', category: 'Damaged Product', status: 'In review', date: '03-Dec-2026',
      message: 'broken', order: '2074', attachments: ['/assets/support/a.jpg', ''], can_reopen: 'false', reopen_count: '2',
      replies: [
        { author: 'customer', by: '', message: 'hi', at: '03-Dec-2026 10:00' },
        { author: 'AKT Team', by: 'Riya', message: 'looking into it', at: '03-Dec-2026 11:00' },
      ],
    });
    expect(r.ref).toBe('AKT-2026-99');
    expect(r.orderId).toBe('2074');
    expect(r.attachments).toEqual(['/assets/support/a.jpg']); // empty dropped
    expect(r.canReopen).toBe(false); // "false" is NOT true
    expect(r.reopenCount).toBe(2);
    expect(r.replies.map((m) => m.author)).toEqual(['customer', 'agent']);
    expect(r.replies[0].date).toBe('03-Dec-2026 10:00'); // from `at`
    expect(r.replies[1].by).toBe('Riya');
  });

  it('toRequest: no order → orderId null', () => {
    expect(toRequest({ ref: 'x', order: '' }).orderId).toBeNull();
  });

  it('toCategory maps complaint + orderRequired from type/order_required', () => {
    expect(toCategory({ code: 'damaged_product', label: 'Damaged Product', type: 'complaint', order_required: 1 }))
      .toEqual({ code: 'damaged_product', label: 'Damaged Product', complaint: true, orderRequired: true });
    expect(toCategory({ code: 'product_information', label: 'Product Information', type: 'enquiry', order_required: 0 }))
      .toEqual({ code: 'product_information', label: 'Product Information', complaint: false, orderRequired: false });
  });

  it('toGroup maps title/icon/codes', () => {
    expect(toGroup({ title: 'Payment', subtitle: '', icon: 'card', codes: ['payment_issue', ''] }))
      .toEqual({ title: 'Payment', subtitle: '', icon: 'card', codes: ['payment_issue'] });
  });

  it('toReply normalises a non-customer author to agent', () => {
    expect(toReply({ author: 'agent', by: 'Lead', message: 'resolved', at: 'x' })).toEqual({ author: 'agent', by: 'Lead', message: 'resolved', date: 'x' });
  });
});

describe('getSupportInbox (api-support-requests)', () => {
  it('posts an empty body with the raw token and maps requests/categories/groups', async () => {
    stub({ status: true, limit: 20,
      requests: [{ ref: 'AKT-1', category: 'Payment Issue', status: 'Open', date: 'd', message: 'm', order: '', attachments: [], replies: [], can_reopen: false, reopen_count: 0 }],
      categories: [{ code: 'payment_issue', label: 'Payment Issue', type: 'complaint', order_required: 0 }],
      groups: [{ title: 'Payment', subtitle: '', icon: 'card', codes: ['payment_issue'] }],
    });
    const inbox = await getSupportInbox('TKN');
    expect(inbox.requests).toHaveLength(1);
    expect(inbox.requests[0].ref).toBe('AKT-1');
    expect(inbox.categories[0].code).toBe('payment_issue');
    expect(inbox.groups[0].title).toBe('Payment');
    expect(calls[0].url).toContain('api-support-requests');
    expect(lastHeaders().Authorization).toBe('TKN');
    expect(lastBody().toString()).toBe(''); // no identity in the body
  });

  it('treats status:false as empty (never a hardcoded catalogue)', async () => {
    stub({ status: false, message: 'Unauthorized access.' });
    expect(await getSupportInbox('TKN')).toEqual({ requests: [], categories: [], groups: [] });
  });

  it('throws on a network failure', async () => {
    stub({}, false);
    await expect(getSupportInbox('TKN')).rejects.toBeInstanceOf(SupportUnavailableError);
  });
});

describe('createSupport (api-customer-support)', () => {
  it('no photos → urlencoded with subject/message/category + order_id, raw token, NO identity', async () => {
    stub({ status: true, reference: 'AKT-2026-99' });
    const r = await createSupport('TKN', { subject: 'Damaged Product', message: 'broken', category: 'damaged_product', orderId: '2074' });
    expect(r).toEqual({ ok: true, reference: 'AKT-2026-99' });
    expect(calls[0].url).toContain('api-customer-support');
    expect(lastHeaders().Authorization).toBe('TKN');
    const body = lastBody();
    expect(body.get('subject')).toBe('Damaged Product');
    expect(body.get('category')).toBe('damaged_product');
    expect(body.get('order_id')).toBe('2074');
    for (const id of ['user_id', 'email', 'mobile', 'name', 'customer_id']) expect(body.get(id)).toBeNull();
  });

  it('with photos → multipart FormData carrying img0 + fields', async () => {
    stub({ status: true, reference: 'AKT-2026-100' });
    const photo = new Blob(['x'], { type: 'image/jpeg' }) as unknown as File;
    const r = await createSupport('TKN', { subject: 'S', message: 'm', category: 'c', photos: [photo] });
    expect(r).toEqual({ ok: true, reference: 'AKT-2026-100' });
    const sent = calls[calls.length - 1].init.body as unknown;
    expect(sent instanceof FormData).toBe(true);
    const fd = sent as FormData;
    expect(fd.get('category')).toBe('c');
    expect(fd.get('subject')).toBe('S');
    expect(fd.get('img0')).toBeTruthy();
    // multipart must NOT set Content-Type by hand (fetch adds the boundary)
    expect((lastHeaders() as Record<string, string>)['Content-Type']).toBeUndefined();
  });

  it('surfaces ORDER_REQUIRED (and any server error) verbatim', async () => {
    stub({ status: false, code: 'ORDER_REQUIRED', message: 'An Order ID is required for this category. Please select the related order.' });
    expect(await createSupport('TKN', { subject: 'S', message: 'm', category: 'damaged_product' }))
      .toEqual({ ok: false, code: 'ORDER_REQUIRED', message: 'An Order ID is required for this category. Please select the related order.' });
  });

  it('is blocked by the read-only guard', async () => {
    (config as { readOnly: boolean }).readOnly = true;
    stub({ status: true });
    await expect(createSupport('TKN', { subject: 'S', message: 'm', category: 'c' })).rejects.toThrow(/read-only/i);
  });
});

describe('followUpSupport (api-support-follow-up)', () => {
  it('posts ref + message urlencoded with the raw token and NO identity', async () => {
    stub({ status: true, data: {}, message: 'Message sent' });
    const r = await followUpSupport('TKN', { ref: 'AKT-2026-99', message: 'Any update on this?' });
    expect(r).toEqual({ ok: true });
    expect(calls[0].url).toContain('api-support-follow-up');
    expect(lastHeaders().Authorization).toBe('TKN');
    const body = lastBody();
    expect(body.get('ref')).toBe('AKT-2026-99');
    expect(body.get('message')).toBe('Any update on this?');
    for (const id of ['user_id', 'email', 'mobile', 'name', 'customer_id']) expect(body.get(id)).toBeNull();
  });

  it('surfaces the server error verbatim (no false success)', async () => {
    stub({ status: false, message: 'That request could not be found.' });
    expect(await followUpSupport('TKN', { ref: 'x', message: 'hi' }))
      .toEqual({ ok: false, code: undefined, message: 'That request could not be found.' });
  });

  it('is blocked by the read-only guard', async () => {
    (config as { readOnly: boolean }).readOnly = true;
    stub({ status: true });
    await expect(followUpSupport('TKN', { ref: 'x', message: 'hi' })).rejects.toThrow(/read-only/i);
  });
});

describe('reopenSupport (api-support-reopen)', () => {
  it('posts ref + message, raw token, and reports a reopen as a reopen', async () => {
    stub({ status: true, data: { reopened: true, wf_status: 'reopened' }, message: 'Request reopened' });
    const r = await reopenSupport('TKN', { ref: 'AKT-2026-99', message: 'Still broken.' });
    expect(r).toEqual({ ok: true, reopened: true, status: 'reopened' });
    expect(calls[0].url).toContain('api-support-reopen');
    expect(lastHeaders().Authorization).toBe('TKN');
    const body = lastBody();
    expect(body.get('ref')).toBe('AKT-2026-99');
    expect(body.get('message')).toBe('Still broken.');
    for (const id of ['user_id', 'email', 'mobile', 'name']) expect(body.get(id)).toBeNull();
  });

  it('does NOT claim a reopen when the server reports the request was already live', async () => {
    stub({ status: true, data: { reopened: false, wf_status: 'in_progress' }, message: 'Message sent' });
    expect(await reopenSupport('TKN', { ref: 'x', message: 'hi' }))
      .toEqual({ ok: true, reopened: false, status: 'in_progress' });
  });

  it('surfaces WINDOW_PASSED (code + message) verbatim', async () => {
    stub({ status: false, code: 'WINDOW_PASSED', message: 'this request finished more than 14 days ago, so it can no longer be reopened' });
    expect(await reopenSupport('TKN', { ref: 'x', message: 'hi' }))
      .toEqual({ ok: false, code: 'WINDOW_PASSED', message: 'this request finished more than 14 days ago, so it can no longer be reopened' });
  });

  it('reports a plain failure without claiming anything happened', async () => {
    stub({ status: false, message: 'That request could not be found.' });
    expect(await reopenSupport('TKN', { ref: 'x', message: 'hi' }))
      .toEqual({ ok: false, code: undefined, message: 'That request could not be found.' });
  });

  it('is blocked by the read-only guard', async () => {
    (config as { readOnly: boolean }).readOnly = true;
    stub({ status: true, data: { reopened: true, wf_status: 'reopened' } });
    await expect(reopenSupport('TKN', { ref: 'x', message: 'hi' })).rejects.toThrow(/read-only/i);
  });
});
