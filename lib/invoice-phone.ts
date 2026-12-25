/**
 * Phone view of the server's invoice (display only). The invoice is a fixed, wide desktop layout, so on
 * a phone it ran off the screen. These styles stack its blocks and show each item row as a short
 * labelled list. `@media screen` keeps the printed / saved PDF exactly as the server made it, and the
 * wide (desktop) view is untouched. No figure or word of the invoice is changed.
 */
const PHONE_CSS = `@media screen and (max-width: 600px) {
  body { margin: 0; padding: 14px; font-family: system-ui, -apple-system, Roboto, Arial, sans-serif; font-size: 14px; line-height: 1.45; color: #1f2933; overflow-wrap: anywhere; }
  table, tbody { width: 100% !important; }
  table { border-collapse: collapse; margin: 0 !important; padding: 0 !important; }
  p { margin: 3px 0 !important; font-size: 14px !important; }
  p:empty { display: none; }
  h3 { margin: 12px 0 4px !important; font-size: 16px !important; }
  h3:empty { display: none; }
  hr { border: 0; border-top: 1px solid #e3e8ee; }
  .container_ > div > table, .container_ > div > table > tbody, .container_ > div > table > tbody > tr, .container_ > div > table > tbody > tr > td,
  table[style*="width:100%"], table[style*="width:100%"] > tbody, table[style*="width:100%"] > tbody > tr, table[style*="width:100%"] > tbody > tr > td { display: block; width: auto !important; padding: 0; }
  .container_ > div > table > tbody > tr > td > div { margin: 0 !important; padding: 0 !important; }
  .container_ > div > table > tbody > tr > td, table[style*="width:100%"] > tbody > tr > td { padding: 0 0 12px; }
  center img { width: 120px; padding: 6px 0 !important; }
  .cart_total_label, .cart_total_label_ { text-align: left; }
  .cart_total_amount, .cart_total_amount center { text-align: right; }
  table[style*="1px solid"] th, table[style*="1px solid"] td { padding: 3px; font-size: 12px; overflow-wrap: normal; text-align: left; vertical-align: top; }
  table.phone-items, .phone-items > tbody { display: block; }
  .phone-items > thead { display: none; }
  .phone-items > tbody > tr { display: grid; grid-template-columns: 1fr 1fr; column-gap: 14px; margin-bottom: 10px; padding: 9px 12px; border: 1px solid #dbe3ec; border-radius: 12px; }
  .phone-items > tbody > tr > td { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; padding: 1px 0; font-size: 13px; text-align: right; white-space: nowrap; }
  .phone-items > tbody > tr > td p { margin: 0 !important; font-size: inherit !important; }
  .phone-items > tbody > tr > td::before { content: attr(data-label); flex: none; color: #5b6876; font-weight: 400; }
  .phone-items > tbody > tr > td[data-label="Product"] { order: -1; grid-column: 1 / -1; padding-bottom: 5px; font-size: 14px; font-weight: 600; text-align: left; white-space: normal; }
  .phone-items > tbody > tr > td[data-label="Product"]::before { content: none; }
  .phone-items > tbody > tr > td[data-label="Total"] { grid-column: 1 / -1; margin-top: 5px; padding-top: 5px; border-top: 1px solid #e3e8ee; font-size: 14px; font-weight: 700; }
  .phone-items > tbody > tr > td[data-empty] { display: none; }
}`;

/** Add the phone styles to the invoice HTML (before </head> when there is one). */
export function withPhoneStyles(html: string): string {
  const style = `<style>${PHONE_CSS}</style>`;
  const at = html.search(/<\/head>/i);
  return at < 0 ? style + html : html.slice(0, at) + style + html.slice(at);
}

/**
 * Label each item cell with its own column heading, read from the invoice itself. Only a table whose
 * every row has exactly one cell per heading is switched to the list view, so a label can never sit
 * beside the wrong figure; any other table keeps its normal layout.
 */
export function labelInvoiceItems(doc: Document): void {
  doc.querySelectorAll('table').forEach((table) => {
    const heads = Array.from(table.tHead?.rows[0]?.cells ?? [], (c) => (c.textContent ?? '').trim());
    const rows = Array.from(table.tBodies).flatMap((b) => Array.from(b.rows));
    if (!heads.length || !rows.length || rows.some((r) => r.cells.length !== heads.length)) return;
    rows.forEach((r) =>
      Array.from(r.cells).forEach((c, i) => {
        c.setAttribute('data-label', heads[i]);
        if (!(c.textContent ?? '').trim()) c.setAttribute('data-empty', '');
      }),
    );
    table.classList.add('phone-items');
  });
}
