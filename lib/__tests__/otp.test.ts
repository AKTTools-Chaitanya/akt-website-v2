import { describe, expect, it, vi } from 'vitest';
import {
  OTP_LENGTH, RESEND_AFTER_SEC,
  sanitizeOtp, parseResendCooldownSec, shouldSubmitOtp,
  webOtpSupported, requestWebOtp, type NavigatorLike,
} from '../otp';

/** The code source-agnostic logic behind L2: cell entry/paste, duplicate-safe submit, the
 *  backend-driven resend cooldown, and the WebOTP driver. All pure/injectable — no DOM needed. */

describe('constants', () => {
  it('OTP is six digits; resend default mirrors the New App (60s)', () => {
    expect(OTP_LENGTH).toBe(6);
    expect(RESEND_AFTER_SEC).toBe(60);
  });
});

describe('sanitizeOtp (manual entry + paste)', () => {
  it('keeps digits only and caps at six', () => {
    expect(sanitizeOtp('1 2-3')).toBe('123');
    expect(sanitizeOtp('abc4d5e6')).toBe('456');
    expect(sanitizeOtp('123456789')).toBe('123456');          // a long paste is truncated
    expect(sanitizeOtp(' 12 34 56 ')).toBe('123456');         // spaced paste
    expect(sanitizeOtp(null)).toBe('');
    expect(sanitizeOtp(undefined)).toBe('');
  });
});

describe('parseResendCooldownSec (server cooldown wins; never guessed)', () => {
  it('reads the seconds out of the real backend throttle strings', () => {
    expect(parseResendCooldownSec('Please wait 30 seconds before requesting another OTP.')).toBe(30);
    expect(parseResendCooldownSec('Please wait 42 seconds before requesting another OTP.')).toBe(42);
    expect(parseResendCooldownSec('Please wait 1 second before requesting another OTP.')).toBe(1);
  });
  it('maps the 10-minute quota to 600', () => {
    expect(parseResendCooldownSec('Too many attempts. Please wait 10 minutes.')).toBe(600);
  });
  it('returns null for anything that is not a throttle', () => {
    expect(parseResendCooldownSec('')).toBeNull();
    expect(parseResendCooldownSec(null)).toBeNull();
    expect(parseResendCooldownSec('Incorrect OTP. Please try again.')).toBeNull();
    expect(parseResendCooldownSec('User is not valid.')).toBeNull();
  });
});

describe('shouldSubmitOtp (one request per complete value; duplicate + race safe)', () => {
  const base = { code: '123456', inFlight: false, lastSubmitted: null as string | null, lastWasRetryable: false };
  it('submits a fresh complete code', () => {
    expect(shouldSubmitOtp(base)).toBe(true);
  });
  it('never submits while a verification is in flight (race / double-fire guard)', () => {
    expect(shouldSubmitOtp({ ...base, inFlight: true })).toBe(false);
  });
  it('never submits an incomplete code (no premature auto-verify)', () => {
    expect(shouldSubmitOtp({ ...base, code: '1234' })).toBe(false);
    expect(shouldSubmitOtp({ ...base, code: '12 34 5' })).toBe(false);
  });
  it('does not resubmit the SAME code after a non-retryable (wrong/expired) failure', () => {
    expect(shouldSubmitOtp({ ...base, lastSubmitted: '123456', lastWasRetryable: false })).toBe(false);
  });
  it('DOES resubmit the same code after a retryable (transport/server) failure', () => {
    expect(shouldSubmitOtp({ ...base, lastSubmitted: '123456', lastWasRetryable: true })).toBe(true);
  });
  it('submits a different code even right after another was submitted', () => {
    expect(shouldSubmitOtp({ ...base, code: '654321', lastSubmitted: '123456' })).toBe(true);
  });
});

describe('webOtpSupported (feature detection)', () => {
  it('true only when the global exposes OTPCredential', () => {
    expect(webOtpSupported({ OTPCredential: function () {} })).toBe(true);
    expect(webOtpSupported({})).toBe(false);
    expect(webOtpSupported(null)).toBe(false);
    expect(webOtpSupported(undefined)).toBe(false);
  });
});

describe('requestWebOtp (progressive enhancement driver)', () => {
  const navWith = (get: (o: { otp: { transport: string[] }; signal?: AbortSignal }) => Promise<unknown>): NavigatorLike =>
    ({ credentials: { get: get as NonNullable<NavigatorLike['credentials']>['get'] } });

  it('returns the six-digit code on a successful WebOTP read', async () => {
    const get = vi.fn().mockResolvedValue({ code: '123456' });
    await expect(requestWebOtp(navWith(get), new AbortController().signal)).resolves.toBe('123456');
    expect(get).toHaveBeenCalledWith(expect.objectContaining({ otp: { transport: ['sms'] } }));
  });
  it('passes the abort signal through so the caller can cancel', async () => {
    const signal = new AbortController().signal;
    const get = vi.fn().mockResolvedValue({ code: '123456' });
    await requestWebOtp(navWith(get), signal);
    expect(get.mock.calls[0][0].signal).toBe(signal);
  });
  it('returns null when the credential code is not a valid 6-digit OTP', async () => {
    await expect(requestWebOtp(navWith(vi.fn().mockResolvedValue({ code: '12' })), new AbortController().signal)).resolves.toBeNull();
    await expect(requestWebOtp(navWith(vi.fn().mockResolvedValue({})), new AbortController().signal)).resolves.toBeNull();
    await expect(requestWebOtp(navWith(vi.fn().mockResolvedValue(null)), new AbortController().signal)).resolves.toBeNull();
  });
  it('returns null on our abort (number change / close / resend / unmount)', async () => {
    const get = vi.fn().mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    await expect(requestWebOtp(navWith(get), new AbortController().signal)).resolves.toBeNull();
  });
  it('returns null on permission denial / timeout / any error', async () => {
    const denied = vi.fn().mockRejectedValue(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));
    await expect(requestWebOtp(navWith(denied), new AbortController().signal)).resolves.toBeNull();
  });
  it('returns null on an unsupported browser (no credentials / no get)', async () => {
    await expect(requestWebOtp(undefined, new AbortController().signal)).resolves.toBeNull();
    await expect(requestWebOtp({}, new AbortController().signal)).resolves.toBeNull();
    await expect(requestWebOtp({ credentials: {} as never }, new AbortController().signal)).resolves.toBeNull();
  });
});
