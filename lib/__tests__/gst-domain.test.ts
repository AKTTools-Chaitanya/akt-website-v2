import { describe, expect, it } from 'vitest';
import {
  GSTIN_PATTERN, normaliseGstin, isValidGstin, gstinError, orgNameError,
  gstPairReady, gstPayload, gstinTail, normaliseSavedGst, sameGst,
  gstSaveMarker, shouldAttemptGstSave,
} from '../gst-domain';

// A structurally valid GSTIN (matches the shared AKT-GSTFMT pattern).
const VALID = '27ABCDE1234F1Z5';

describe('GSTIN validation (mirrors New App + backend AKT-GSTFMT)', () => {
  it('accepts a well-formed GSTIN and normalises case/spaces', () => {
    expect(isValidGstin(VALID)).toBe(true);
    expect(isValidGstin(' 27abcde1234f1z5 ')).toBe(true);
    expect(normaliseGstin(' 27abcde1234f1z5 ')).toBe(VALID);
  });
  it('rejects wrong length and wrong shape', () => {
    expect(isValidGstin('27ABCDE1234F1Z')).toBe(false); // 14 chars
    expect(isValidGstin('AABCDE1234F1Z5')).toBe(false); // bad state digits
    expect(GSTIN_PATTERN.test('27ABCDE1234F1Z5')).toBe(true);
  });
  it('gstinError: empty is not an error (GST optional); length then format', () => {
    expect(gstinError('')).toBeNull();
    expect(gstinError('   ')).toBeNull();
    expect(gstinError('27ABC')).toMatch(/15 characters/);
    expect(gstinError('270000000000005')).toMatch(/check this GSTIN/i);
    expect(gstinError(VALID)).toBeNull();
  });
  it('orgNameError: empty ok, too-short flagged', () => {
    expect(orgNameError('')).toBeNull();
    expect(orgNameError('AB')).toMatch(/too short/);
    expect(orgNameError('Acme Tools')).toBeNull();
  });
  it('gstPairReady requires BOTH a valid name and a valid GSTIN', () => {
    expect(gstPairReady('Acme Tools', VALID)).toBe(true);
    expect(gstPairReady('', VALID)).toBe(false);
    expect(gstPairReady('Acme Tools', '27ABC')).toBe(false);
    expect(gstPairReady('AB', VALID)).toBe(false);
  });
});

describe('gstPayload — the single apply gate for the quote AND the order (AKT-GSTAPPLY)', () => {
  it('returns the normalised wire fields when a valid pair is entered', () => {
    expect(gstPayload('  Acme Tools  ', ' 27abcde1234f1z5 ')).toEqual({
      gst_number: VALID, // upper-cased, spaces stripped
      gst_company: 'Acme Tools', // trimmed
    });
  });
  it('returns null for any incomplete or invalid pair (so nothing is sent)', () => {
    expect(gstPayload('', VALID)).toBeNull(); // no org
    expect(gstPayload('Acme Tools', '')).toBeNull(); // no GSTIN
    expect(gstPayload('Acme Tools', '27ABC')).toBeNull(); // malformed GSTIN
    expect(gstPayload('AB', VALID)).toBeNull(); // org too short
  });
  it('does not depend on any accordion/open flag — a valid pair alone decides it', () => {
    // Regression for the bug where collapsing the GST card dropped the GSTIN from the order while the
    // UI still showed "GST invoice added". The gate is now purely the entered pair.
    expect(gstPayload('Acme Tools', VALID)).not.toBeNull();
  });
});

describe('normaliseSavedGst (api-get-gst-details payload → domain)', () => {
  it('maps org_name/gst_number, trims and uppercases', () => {
    expect(normaliseSavedGst({ org_name: ' Acme ', gst_number: ' 27abcde1234f1z5 ' }))
      .toEqual({ orgName: 'Acme', gstin: VALID });
  });
  it('null/undefined/all-empty collapse to null (nothing saved)', () => {
    expect(normaliseSavedGst(null)).toBeNull();
    expect(normaliseSavedGst(undefined)).toBeNull();
    expect(normaliseSavedGst({ org_name: '', gst_number: '' })).toBeNull();
    expect(normaliseSavedGst([])).toBeNull(); // PHP empty-array quirk
  });
});

describe('shouldAttemptGstSave (the one save-decision used by blur, toggle and submit) — G1-1', () => {
  const base = { signedIn: true, needGst: true, remember: true, org: 'Acme Tools', gstin: VALID, lastSavedMarker: '' };

  it('toggle ON + valid + changed → save', () => {
    expect(shouldAttemptGstSave(base)).toBe(true);
  });
  it('toggle OFF → never save (existing saved profile left unchanged)', () => {
    expect(shouldAttemptGstSave({ ...base, remember: false })).toBe(false);
  });
  it('invalid / incomplete pair → no save', () => {
    expect(shouldAttemptGstSave({ ...base, gstin: '27ABC' })).toBe(false);   // malformed
    expect(shouldAttemptGstSave({ ...base, org: '' })).toBe(false);          // incomplete
  });
  it('unchanged pair (marker === last saved) → no save (no re-send of prefilled details)', () => {
    expect(shouldAttemptGstSave({ ...base, lastSavedMarker: gstSaveMarker('Acme Tools', VALID) })).toBe(false);
  });
  it('GST invoice not requested (needGst false) → no save', () => {
    expect(shouldAttemptGstSave({ ...base, needGst: false })).toBe(false);
  });
  it('not signed in → no save', () => {
    expect(shouldAttemptGstSave({ ...base, signedIn: false })).toBe(false);
  });
  it('the SUBMIT path uses the same predicate: toggle-off submit → false, toggle-on changed submit → true', () => {
    expect(shouldAttemptGstSave({ ...base, remember: false })).toBe(false);                 // submit, toggle off
    expect(shouldAttemptGstSave({ ...base, lastSavedMarker: gstSaveMarker('Other', VALID) })).toBe(true); // submit, changed
  });
});

describe('gstSaveMarker — stable change key', () => {
  it('ignores case and surrounding whitespace (so re-blur of unchanged details is not a change)', () => {
    expect(gstSaveMarker(' Acme ', ' 27abcde1234f1z5 ')).toBe(gstSaveMarker('Acme', VALID));
  });
  it('a different org or GSTIN produces a different marker', () => {
    expect(gstSaveMarker('Acme', VALID)).not.toBe(gstSaveMarker('Other', VALID));
    expect(gstSaveMarker('Acme', VALID)).not.toBe(gstSaveMarker('Acme', '29ABCDE1234F1Z8'));
  });
});

describe('gstinTail + sameGst', () => {
  it('gstinTail shows the last four (a GSTIN embeds a PAN)', () => {
    expect(gstinTail(VALID)).toBe('F1Z5');
    expect(gstinTail('ABC')).toBe('ABC');
  });
  it('sameGst compares normalised pairs', () => {
    expect(sameGst({ orgName: 'Acme', gstin: VALID }, { orgName: 'Acme', gstin: '27abcde1234f1z5' })).toBe(true);
    expect(sameGst({ orgName: 'Acme', gstin: VALID }, { orgName: 'Other', gstin: VALID })).toBe(false);
    expect(sameGst(null, null)).toBe(true);
    expect(sameGst({ orgName: 'Acme', gstin: VALID }, null)).toBe(false);
  });
});
