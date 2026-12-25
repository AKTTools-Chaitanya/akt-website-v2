import type { PdpSpec, PdpBlock } from '@/lib/product-detail';
import { uiCards } from '@/lib/theme';

/**
 * PDP content primitives — bare renderers (no section chrome) used by the buy box and the
 * Description / Specifications / Additional Information tabs. All text comes from the adapter already
 * stripped to PLAIN TEXT and is rendered as React children (auto-escaped). No admin HTML reaches the
 * DOM, so there is no injection surface and no `dangerouslySetInnerHTML`.
 */

export function SpecTable({ specs }: { specs: PdpSpec[] }) {
  if (!specs.length) return null;
  return (
    <table className="w-full border-collapse text-sm">
      <tbody>
        {specs.map((s, i) => (
          <tr key={`${s.label}-${i}`} className="border-b border-surface-border last:border-0">
            <th scope="row" className="w-2/5 py-2.5 pr-4 text-left align-top font-medium text-ink-soft">{s.label}</th>
            <td className="py-2.5 align-top text-ink">{s.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function FeatureList({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <ul className="space-y-2">
      {items.map((f, i) => (
        <li key={`${f}-${i}`} className="flex gap-2.5 text-sm text-ink-soft">
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
          <span>{uiCards ? <LeadBold text={f} /> : f}</span>
        </li>
      ))}
    </ul>
  );
}

/** "Working distance: 100 mm" → the label in bold. Same words, only emphasis. */
function LeadBold({ text }: { text: string }) {
  const at = text.indexOf(':');
  if (at <= 3 || at >= 45) return <>{text}</>;
  return <><strong className="font-bold text-ink">{text.slice(0, at + 1)}</strong>{text.slice(at + 1)}</>;
}

export function Prose({ text }: { text: string | null }) {
  if (!text) return null;
  const paras = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  if (!paras.length) return null;
  return (
    <div className="space-y-3 text-sm leading-relaxed text-ink-soft">
      {paras.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
    </div>
  );
}

/** Remaining author blocks (headings/paras/lists/tables) in the merchandiser's own order. */
export function BlockList({ blocks }: { blocks: PdpBlock[] }) {
  if (!blocks.length) return null;
  return (
    <div className="space-y-4">
      {blocks.map((b, i) => {
        if (b.kind === 'heading') return <h3 key={i} className="text-base font-semibold text-ink">{b.text}</h3>;
        if (b.kind === 'para') return <p key={i} className="text-sm leading-relaxed text-ink-soft">{b.text}</p>;
        if (b.kind === 'list') return <FeatureList key={i} items={b.items} />;
        return <SpecTable key={i} specs={b.rows} />;
      })}
    </div>
  );
}

/** A plain label/value attribute table (Additional Information). Rows are pre-filtered — never empty. */
export function AttrTable({ rows }: { rows: PdpSpec[] }) {
  if (!rows.length) return null;
  return (
    <table className="w-full border-collapse text-sm">
      <tbody>
        {rows.map((r, i) => (
          <tr key={`${r.label}-${i}`} className="border-b border-surface-border last:border-0">
            <th scope="row" className="w-2/5 py-2.5 pr-4 text-left align-top font-medium text-ink-soft">{r.label}</th>
            <td className="py-2.5 align-top text-ink">{r.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Up to three concise highlights, beside the gallery. Verbatim from product data; never invented. */
export function BuyBoxHighlights({ items }: { items: string[] }) {
  const top = items.slice(0, 3);
  if (!top.length) return null;
  return (
    <ul className="mt-5 space-y-2">
      {top.map((h, i) => (
        <li key={`${h}-${i}`} className="flex items-start gap-2.5 text-sm text-ink-soft">
          <svg className="mt-0.5 h-4 w-4 shrink-0 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M20 6 9 17l-5-5" />
          </svg>
          <span>{h}</span>
        </li>
      ))}
    </ul>
  );
}
