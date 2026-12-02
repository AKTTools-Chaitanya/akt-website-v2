/**
 * Minimal ambient types for @cashfreepayments/cashfree-js (v1.0.x wrapper over the hosted Cashfree
 * JS v3 SDK), which ships no type declarations. We type only the surface G2.2 uses: `load({ mode })`
 * → instance with `checkout({ paymentSessionId, redirectTarget })`. `checkout()` RESOLVES with an
 * `{ error? | redirect? | paymentDetails? }` object (it does not reject); we keep its result `unknown`
 * and classify it in lib/cashfree-web.ts so no shape is assumed as a verdict.
 */
declare module '@cashfreepayments/cashfree-js' {
  export interface CashfreeInstance {
    checkout: (opts: { paymentSessionId: string; redirectTarget?: string }) => Promise<unknown>;
    version?: () => string;
  }
  export function load(options: { mode: 'sandbox' | 'production' }): Promise<CashfreeInstance>;
}
