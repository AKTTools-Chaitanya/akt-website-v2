import { describe, expect, it } from 'vitest';
import { POLICY_LINKS, legal } from '../legal';
import { buildMetadata } from '../seo';
import { org } from '../config';

describe('Phase 3 info/policy pages', () => {
  it('exposes the expected routes', () => {
    const hrefs = POLICY_LINKS.map((l) => l.href).sort();
    expect(hrefs).toEqual(
      ['/about-us', '/contact-us', '/faq', '/privacy-policy', '/return-policy', '/shipping-payment-policy', '/terms-conditions'].sort(),
    );
  });

  it('each route builds metadata with an absolute self-canonical and a title', () => {
    for (const l of POLICY_LINKS) {
      const m = buildMetadata({ title: l.label, description: 'x', path: l.href });
      const canonical = (m.alternates?.canonical ?? '') as string;
      expect(canonical.startsWith('https://')).toBe(true);
      expect(canonical.endsWith(l.href)).toBe(true);
      expect(m.title).toBe(l.label);
      // robots is env-gated (indexable) — present either way, never undefined
      expect(m.robots).toBeDefined();
    }
  });

  it('business facts are present and not placeholders', () => {
    expect(legal.legalName).toBe('Akinfo Tools Private Limited');
    expect(legal.phone).toMatch(/\d/);
    // one address everywhere: the inbox the owner's team reads
    for (const e of [legal.supportEmail, legal.grievanceEmail, org.email]) expect(e).toBe('akinfotool@gmail.com');
    expect(legal.registeredOffice.lines.join(' ')).toMatch(/110060/); // registered office
    expect(legal.store.lines.join(' ')).toMatch(/110005/); // store/office
  });
});
