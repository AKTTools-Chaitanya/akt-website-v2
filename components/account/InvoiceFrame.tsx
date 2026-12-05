'use client';

import { useRef } from 'react';

/**
 * Renders the server's authenticated invoice HTML in a SANDBOXED iframe. `allow-same-origin` lets the
 * parent call `print()` on the frame; the deliberate ABSENCE of `allow-scripts` keeps the invoice
 * document inert (its own scripts never run). Printing to "Save as PDF" is the web equivalent of the
 * app's expo-print download. The HTML is the authenticated `html` field only — never the public URL.
 */
export function InvoiceFrame({ html, orderId }: { html: string; orderId: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const print = () => {
    const w = ref.current?.contentWindow;
    try {
      w?.focus();
      w?.print();
    } catch {
      /* some embedded viewers block frame printing; the viewer can still use the browser's own print */
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold text-ink">Invoice · #{orderId}</h1>
        <button type="button" onClick={print} className="rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
          Print / Save as PDF
        </button>
      </div>
      <div className="overflow-hidden rounded-2xl border border-surface-border bg-white">
        <iframe
          ref={ref}
          title={`Invoice for order ${orderId}`}
          srcDoc={html}
          sandbox="allow-same-origin allow-modals"
          className="h-[78vh] w-full"
        />
      </div>
      <p className="text-xs text-ink-muted">Tap “Print / Save as PDF” and choose “Save as PDF” as the destination to download the invoice.</p>
    </div>
  );
}
