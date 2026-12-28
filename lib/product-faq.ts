import type { PdpBlock } from './product-detail';

export interface Faq { q: string; a: string[] }

const FAQ_HEADING = /\bfaqs?\b|frequently asked/i;
const isQuestion = (t: string) => /\?\s*$/.test(t) && t.length <= 200;

/**
 * Takes the questions and answers a product ALREADY has out of its text, word for word. They sit under a
 * "FAQ" heading, as headings, paragraphs or one list. When the shape is not clear, nothing is taken out and
 * the text stays where it is.
 */
export function splitFaq(blocks: PdpBlock[]): { faq: Faq[]; rest: PdpBlock[] } {
  const none = { faq: [], rest: blocks };
  const at = blocks.findIndex((b) => b.kind === 'heading' && FAQ_HEADING.test(b.text) && !isQuestion(b.text));
  if (at < 0) return none;
  const faq: Faq[] = [];
  let i = at + 1;
  for (; i < blocks.length; i++) {
    const b = blocks[i]!;
    if (b.kind === 'table') break;
    const lines = b.kind === 'list' ? b.items : [b.text];
    // A heading that asks nothing starts the next part of the text.
    if (b.kind === 'heading' && !isQuestion(b.text)) break;
    if (!faq.length && !isQuestion(lines[0]!)) return none;
    for (const t of lines) {
      if (isQuestion(t)) faq.push({ q: t, a: [] });
      else faq[faq.length - 1]!.a.push(t);
    }
  }
  if (!faq.length || faq.some((f) => !f.a.length)) return none;
  return { faq, rest: [...blocks.slice(0, at), ...blocks.slice(i)] };
}
