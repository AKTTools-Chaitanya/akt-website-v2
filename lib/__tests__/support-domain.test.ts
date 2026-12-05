import { describe, expect, it } from 'vitest';
import {
  statusTone, isEndedStatus, parseCanReopen, normalizeAuthor,
  visibleGroups, validateSupportForm, validatePhoto, makeSingleFlight, MAX_PHOTO_BYTES,
  supportComposerMode, validateComposerMessage, MAX_SUPPORT_MESSAGE,
  type SupportCategory,
} from '../support-domain';

describe('statusTone (New App statusTone)', () => {
  it('maps the known statuses, case-insensitively', () => {
    expect(statusTone('Resolved')).toBe('success');
    expect(statusTone('resolved')).toBe('success');
    expect(statusTone('Closed')).toBe('neutral');
    expect(statusTone('In progress')).toBe('warning');
    expect(statusTone('In review')).toBe('warning');
    expect(statusTone('Open')).toBe('primary');
    expect(statusTone('Reopened')).toBe('primary');
    expect(statusTone('')).toBe('primary');
  });
});

describe('isEndedStatus', () => {
  it('is true only for closed or resolved; "in review" is NOT ended', () => {
    expect(isEndedStatus('Closed')).toBe(true);
    expect(isEndedStatus('Resolved')).toBe(true);
    expect(isEndedStatus('In review')).toBe(false);
    expect(isEndedStatus('Open')).toBe(false);
    expect(isEndedStatus('Reopened')).toBe(false);
  });
});

describe('parseCanReopen (strict — "false" must not read as true)', () => {
  it('only true/1/"1"/"true" grant permission', () => {
    for (const v of [true, 1, '1', 'true']) expect(parseCanReopen(v)).toBe(true);
    for (const v of [false, 0, '0', 'false', '', null, undefined, 'FALSE']) expect(parseCanReopen(v)).toBe(false);
  });
});

describe('normalizeAuthor', () => {
  it('only "customer" stays customer; everything else is an agent', () => {
    expect(normalizeAuthor('customer')).toBe('customer');
    expect(normalizeAuthor('Customer')).toBe('customer');
    expect(normalizeAuthor('agent')).toBe('agent');
    expect(normalizeAuthor('AKT Team')).toBe('agent');
    expect(normalizeAuthor('')).toBe('agent');
    expect(normalizeAuthor(undefined)).toBe('agent');
  });
});

describe('visibleGroups', () => {
  const g = (title: string) => ({ title });
  it('hides Return & Replacement + Refund & Wallet (case/space-insensitive), keeps the rest', () => {
    const out = visibleGroups([g('Product & Availability'), g('Return & Replacement'), g('REFUND & WALLET'), g('Other Support')]);
    expect(out.map((x) => x.title)).toEqual(['Product & Availability', 'Other Support']);
  });
  it('fails open — a renamed group is not hidden', () => {
    expect(visibleGroups([g('Returns Policy'), g('Refund & Wallet Queries')]).map((x) => x.title))
      .toEqual(['Returns Policy', 'Refund & Wallet Queries']);
  });
});

describe('validateSupportForm', () => {
  const enquiry: SupportCategory = { code: 'product_information', label: 'Product Information', complaint: false, orderRequired: false };
  const complaint: SupportCategory = { code: 'damaged_product', label: 'Damaged Product', complaint: true, orderRequired: true };
  it('needs a message; order only when the category requires it', () => {
    expect(validateSupportForm(enquiry, { message: 'hi', orderId: null }, false).ready).toBe(true);
    expect(validateSupportForm(enquiry, { message: '  ', orderId: null }, false).ready).toBe(false);
    expect(validateSupportForm(complaint, { message: 'hi', orderId: null }, false).ready).toBe(false); // needs order
    expect(validateSupportForm(complaint, { message: 'hi', orderId: '2074' }, false).ready).toBe(true);
    expect(validateSupportForm(null, { message: 'hi', orderId: null }, false).ready).toBe(false);
  });
  it('surfaces errors only once touched', () => {
    expect(validateSupportForm(complaint, { message: '', orderId: null }, false)).toMatchObject({ messageError: null, orderError: null });
    const t = validateSupportForm(complaint, { message: '', orderId: null }, true);
    expect(t.messageError).toBe('Tell us what happened.');
    expect(t.orderError).toBe('Pick the order this is about.');
  });
});

describe('validatePhoto', () => {
  it('accepts an image ≤5 MB; rejects non-image and oversize', () => {
    expect(validatePhoto({ type: 'image/jpeg', size: 1000 })).toBeNull();
    expect(validatePhoto({ type: 'application/pdf', size: 1000 })).toMatch(/choose an image/i);
    expect(validatePhoto({ type: 'image/png', size: MAX_PHOTO_BYTES + 1 })).toMatch(/over 5 MB/i);
  });
});

describe('makeSingleFlight (duplicate-submit guard)', () => {
  it('runs the first and drops a concurrent second', async () => {
    const sf = makeSingleFlight();
    let runs = 0;
    const slow = () => new Promise<string>((res) => setTimeout(() => { runs++; res('ok'); }, 10));
    const [a, b] = await Promise.all([sf.run(slow), sf.run(slow)]);
    expect(runs).toBe(1); expect(a).toBe('ok'); expect(b).toBeUndefined();
  });
});

describe('supportComposerMode (Phase 3 — which affordance a request gets)', () => {
  it('offers reopen on an ended request the server says can be reopened', () => {
    expect(supportComposerMode('Closed', true)).toBe('reopen');
    expect(supportComposerMode('Resolved', true)).toBe('reopen'); // a resolved enquiry, not only a closed complaint
  });
  it('offers an honest dead-end on an ended request that cannot be reopened', () => {
    expect(supportComposerMode('Closed', false)).toBe('closed');
    expect(supportComposerMode('Resolved', false)).toBe('closed');
    // the STRING "false" is parsed strictly → not permission → dead-end, never a reopen
    expect(supportComposerMode('Closed', parseCanReopen('false'))).toBe('closed');
  });
  it('offers follow-up on anything still live', () => {
    expect(supportComposerMode('Open', false)).toBe('followup');
    expect(supportComposerMode('Reopened', false)).toBe('followup');
    expect(supportComposerMode('In progress', false)).toBe('followup');
  });
  it('double-guards In review: never a reopen, even if the backend returns can_reopen=true', () => {
    // "In review" is not an ended status, so the Lead keeps the ticket and the customer gets follow-up.
    expect(supportComposerMode('In review', true)).toBe('followup');
  });
});

describe('validateComposerMessage', () => {
  it('is not ready while empty or whitespace, and shows no error yet', () => {
    expect(validateComposerMessage('')).toEqual({ ready: false, error: null });
    expect(validateComposerMessage('   ')).toEqual({ ready: false, error: null });
  });
  it('is ready for real content', () => {
    expect(validateComposerMessage('Any update on this?')).toEqual({ ready: true, error: null });
  });
  it('refuses content over the 2000-character cap', () => {
    const v = validateComposerMessage('x'.repeat(MAX_SUPPORT_MESSAGE + 1));
    expect(v.ready).toBe(false);
    expect(v.error).toMatch(/under 2000 characters/i);
  });
});

describe('supportComposerMode × parseCanReopen (every can_reopen shape the server can send)', () => {
  // On an ENDED request, only a strict-true can_reopen yields a reopen; everything else is a dead-end.
  it('true | 1 | "1" | "true" → reopen; false | "false" | null | missing | "FALSE" → closed', () => {
    for (const v of [true, 1, '1', 'true']) expect(supportComposerMode('Closed', parseCanReopen(v))).toBe('reopen');
    for (const v of [false, 0, '0', 'false', '', null, undefined, 'FALSE']) expect(supportComposerMode('Resolved', parseCanReopen(v))).toBe('closed');
  });
  it('a live request is follow-up regardless of can_reopen (even a strict-true one)', () => {
    expect(supportComposerMode('In review', parseCanReopen(true))).toBe('followup');
    expect(supportComposerMode('Open', parseCanReopen('true'))).toBe('followup');
  });
});
