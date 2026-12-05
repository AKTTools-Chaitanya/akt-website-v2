import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config', () => ({ config: { apiBase: 'https://test.local', readOnly: false } }));

import {
  getSupportInbox, toRequest, toCategory, toGroup, toReply, SupportUnavailableError,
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

beforeEach(() => { calls = []; });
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
