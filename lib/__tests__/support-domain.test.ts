import { describe, expect, it } from 'vitest';
import { statusTone, isEndedStatus, parseCanReopen, normalizeAuthor } from '../support-domain';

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
