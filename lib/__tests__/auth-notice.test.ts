import { describe, expect, it } from 'vitest';
import { parseAuthNotice, readAuthNoticeFromCookieString, AUTH_NOTICE_COOKIE } from '../auth-notice';

describe('parseAuthNotice', () => {
  it('accepts the two known reasons only', () => {
    expect(parseAuthNotice('expired')).toBe('expired');
    expect(parseAuthNotice('deleted')).toBe('deleted');
  });
  it('rejects anything else (logout is intentionally silent)', () => {
    for (const v of ['logout', 'LOGOUT', 'Expired', 'foo', '', null, undefined]) {
      expect(parseAuthNotice(v as string | null | undefined)).toBeNull();
    }
  });
});

describe('readAuthNoticeFromCookieString', () => {
  it('finds the reason among other cookies', () => {
    expect(readAuthNoticeFromCookieString(`a=1; ${AUTH_NOTICE_COOKIE}=expired; b=2`)).toBe('expired');
    expect(readAuthNoticeFromCookieString(`${AUTH_NOTICE_COOKIE}=deleted`)).toBe('deleted');
  });
  it('tolerates surrounding whitespace', () => {
    expect(readAuthNoticeFromCookieString(`x=y;   ${AUTH_NOTICE_COOKIE}=expired  `)).toBe('expired');
  });
  it('returns null when absent, empty, or an unknown value', () => {
    expect(readAuthNoticeFromCookieString('a=1; b=2')).toBeNull();
    expect(readAuthNoticeFromCookieString('')).toBeNull();
    expect(readAuthNoticeFromCookieString(null)).toBeNull();
    expect(readAuthNoticeFromCookieString(`${AUTH_NOTICE_COOKIE}=bogus`)).toBeNull();
  });
});
