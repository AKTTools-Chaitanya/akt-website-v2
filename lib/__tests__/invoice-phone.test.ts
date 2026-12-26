import { describe, expect, it } from 'vitest';
import { withPhoneStyles } from '@/lib/invoice-phone';

describe('withPhoneStyles', () => {
  it('adds screen-only styles in the head and leaves the invoice itself unchanged', () => {
    const html = '<html><head><title>Invoice</title></head><body><p>Total 100</p></body></html>';
    const out = withPhoneStyles(html);
    expect(out.replace(/<style>[\s\S]*<\/style>/, '')).toBe(html);
    expect(out.indexOf('<style>')).toBeLessThan(out.indexOf('</head>'));
    expect(out).toContain('@media screen and (max-width: 600px)');
    expect(out).not.toContain('@media print');
  });
  it('still works when the invoice has no head', () => {
    expect(withPhoneStyles('<p>x</p>')).toMatch(/^<style>[\s\S]*<\/style><p>x<\/p>$/);
  });
});
