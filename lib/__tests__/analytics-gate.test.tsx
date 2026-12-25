import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

// Passthrough mock of next/script so the emitted tag HTML is inspectable in a static render.
vi.mock('next/script', () => ({
  default: (props: any) =>
    props.children
      ? React.createElement('script', { 'data-id': props.id, dangerouslySetInnerHTML: { __html: String(props.children) } })
      : React.createElement('script', { 'data-id': props.id, src: props.src }),
}));

async function render(env: Record<string, string | undefined>): Promise<string> {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const { Analytics, AnalyticsNoScript } = await import('../../components/Analytics');
  return renderToStaticMarkup(React.createElement(React.Fragment, null, React.createElement(Analytics as any), React.createElement(AnalyticsNoScript as any)));
}

afterEach(() => {
  for (const k of ['NEXT_PUBLIC_INDEXABLE', 'NEXT_PUBLIC_GA4_ID', 'NEXT_PUBLIC_META_PIXEL_ID']) delete process.env[k];
});

describe('Analytics gating (build-time; never a real id on a non-public build)', () => {
  it('apex (indexable + TEST ids): emits GA4 + Meta with the test ids only', async () => {
    const html = await render({ NEXT_PUBLIC_INDEXABLE: 'true', NEXT_PUBLIC_GA4_ID: 'G-TEST123', NEXT_PUBLIC_META_PIXEL_ID: '000000000000000' });
    expect(html).toContain('gtag/js?id=G-TEST123');
    expect(html).toContain("gtag('config','G-TEST123')");
    expect(html).toContain("fbq('init','000000000000000')");
    expect(html).toContain('facebook.com/tr?id=000000000000000');
  });
  it('staging (indexable=false, no ids): emits NOTHING', async () => {
    const html = await render({ NEXT_PUBLIC_INDEXABLE: 'false', NEXT_PUBLIC_GA4_ID: undefined, NEXT_PUBLIC_META_PIXEL_ID: undefined });
    expect(html).toBe('');
  });
  it('leak guard (indexable=false but ids present): STILL emits nothing', async () => {
    const html = await render({ NEXT_PUBLIC_INDEXABLE: 'false', NEXT_PUBLIC_GA4_ID: 'G-REAL', NEXT_PUBLIC_META_PIXEL_ID: '1405060484070413' });
    expect(html).toBe('');
    expect(html).not.toContain('1405060484070413');
  });
});
