import { describe, expect, it } from 'vitest';
import {
  statusTone, isEndedStatus, parseCanReopen, normalizeAuthor,
  visibleGroups, validateSupportForm, validatePhoto, makeSingleFlight, MAX_PHOTO_BYTES,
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
