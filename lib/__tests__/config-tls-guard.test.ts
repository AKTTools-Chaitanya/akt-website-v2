// P7-1 — the self-signed-TLS escape hatch (`API_ALLOW_SELF_SIGNED`) must be HARD-REFUSED in a
// production build, so a misconfigured deploy can never disable process-wide TLS verification.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { selfSignedTlsDecision } from '../config';

describe('selfSignedTlsDecision (P7-1 production TLS gate)', () => {
  it('allows the self-signed cert when the flag is set in a non-production build', () => {
    expect(selfSignedTlsDecision({ API_ALLOW_SELF_SIGNED: 'true', NODE_ENV: 'development' }))
      .toEqual({ allow: true, misconfiguredInProd: false });
    // staging / unset NODE_ENV is also non-production → allowed
    expect(selfSignedTlsDecision({ API_ALLOW_SELF_SIGNED: 'true', NODE_ENV: 'test' }))
      .toEqual({ allow: true, misconfiguredInProd: false });
    expect(selfSignedTlsDecision({ API_ALLOW_SELF_SIGNED: 'true' }))
      .toEqual({ allow: true, misconfiguredInProd: false });
  });

  it('REFUSES (and flags) the flag in a production build — TLS verification stays on', () => {
    expect(selfSignedTlsDecision({ API_ALLOW_SELF_SIGNED: 'true', NODE_ENV: 'production' }))
      .toEqual({ allow: false, misconfiguredInProd: true });
  });

  it('does nothing (and does not flag) when the flag is unset or not exactly "true"', () => {
    expect(selfSignedTlsDecision({ NODE_ENV: 'production' }))
      .toEqual({ allow: false, misconfiguredInProd: false });
    expect(selfSignedTlsDecision({ API_ALLOW_SELF_SIGNED: 'false', NODE_ENV: 'development' }))
      .toEqual({ allow: false, misconfiguredInProd: false });
    expect(selfSignedTlsDecision({ API_ALLOW_SELF_SIGNED: '1', NODE_ENV: 'development' }))
      .toEqual({ allow: false, misconfiguredInProd: false });
  });
});

// End-to-end: importing the config module must apply the policy as a bootstrap side effect.
describe('config bootstrap applies the TLS policy at import', () => {
  beforeEach(() => {
    vi.resetModules();
    delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    delete process.env.NODE_TLS_REJECT_UNAUTHORIZED;
    vi.resetModules();
  });

  it('does NOT disable TLS when the flag is set in a production build', async () => {
    vi.stubEnv('API_ALLOW_SELF_SIGNED', 'true');
    vi.stubEnv('NODE_ENV', 'production');
    await import('../config');
    expect(process.env.NODE_TLS_REJECT_UNAUTHORIZED).toBeUndefined();
  });

  it('disables TLS rejection only in a non-production build with the flag set', async () => {
    vi.stubEnv('API_ALLOW_SELF_SIGNED', 'true');
    vi.stubEnv('NODE_ENV', 'development');
    await import('../config');
    expect(process.env.NODE_TLS_REJECT_UNAUTHORIZED).toBe('0');
  });
});
