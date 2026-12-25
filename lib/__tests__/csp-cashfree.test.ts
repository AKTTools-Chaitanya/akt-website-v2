import { describe, it, expect } from 'vitest';
// next.config.js is CommonJS (module.exports); vitest resolves the default import to module.exports.
import nextConfig from '../../next.config.js';

/**
 * AKT-CFCSP (2026-12-25). Production Cashfree renders its hosted checkout via api.cashfree.com
 * (POST + frame of /pg/view/sessions/checkout). That host must be allowlisted in BOTH frame-src and
 * form-action, or the payment page is CSP-blocked and the checkout hangs on "Opening secure payment…".
 * SANDBOX uses sandbox.cashfree.com (already allowed), so the gap is invisible in sandbox/staging
 * testing and only surfaces against real production Cashfree. This guard pins all three hosts.
 */
describe('CSP allows the Cashfree production checkout host (AKT-CFCSP)', () => {
  it('lists api.cashfree.com in frame-src and form-action', async () => {
    const headerGroups = await (nextConfig as unknown as {
      headers: () => Promise<Array<{ headers: Array<{ key: string; value: string }> }>>;
    }).headers();

    const csp = headerGroups
      .flatMap((g) => g.headers)
      .find((h) => h.key === 'Content-Security-Policy')?.value;
    expect(csp, 'a Content-Security-Policy header must be present').toBeTruthy();

    const directive = (name: string) =>
      (csp as string)
        .split(';')
        .map((s) => s.trim())
        .find((s) => s.startsWith(name + ' ')) ?? '';

    const frameSrc = directive('frame-src');
    const formAction = directive('form-action');

    for (const host of [
      'https://api.cashfree.com', // production hosted-session view (the gap AKT-CFCSP fixed)
      'https://sandbox.cashfree.com', // sandbox equivalent
      'https://payments.cashfree.com', // hosted payment UI
    ]) {
      expect(frameSrc, `frame-src must allow ${host}`).toContain(host);
      expect(formAction, `form-action must allow ${host}`).toContain(host);
    }
    // The SDK loader iframe lives on sdk.cashfree.com (frame-src only).
    expect(frameSrc).toContain('https://sdk.cashfree.com');
  });
});
