'use client';

import { useEffect, useRef, useState } from 'react';
import type { WhatsAppOtpResult } from '@/lib/auth-api';

/** Seconds before the button is offered when the SMS went out. When the SMS failed it is offered at once. */
const OFFER_AFTER_SEC = 10;

/** `sent` never says the code was sent: during an attack the backend holds messages back, and must not show it. */
const SAY: Record<WhatsAppOtpResult, string> = {
  sent: 'If WhatsApp is available for this number, the code arrives in a moment. Otherwise please use Resend SMS.',
  no_code: 'This code is no longer valid. Please request a new one.',
  limit: 'Too many requests. Please try again later or use Resend SMS.',
  not_on_whatsapp: 'We could not reach this number on WhatsApp. Please use Resend SMS.',
  send_failed: 'We could not send the code on WhatsApp. Please try again or use Resend SMS.',
  unavailable: 'WhatsApp codes are not available right now. Please use Resend SMS.',
};

/**
 * "Get code on WhatsApp" under the code boxes. Shown only while the backend switch is on (LoginModal). It never
 * touches the typed code: the same code works from the SMS and from WhatsApp. Give it a new `key` for every SMS
 * request, so it starts again and a late reply for an older code is dropped.
 */
export function WhatsAppCode({ phone, available, smsFailed, disabled }: { phone: string; available: boolean; smsFailed: boolean; disabled: boolean }) {
  const [offered, setOffered] = useState(smsFailed);
  const [sending, setSending] = useState(false);
  const [tries, setTries] = useState(0);
  const [result, setResult] = useState<WhatsAppOtpResult | null>(null);
  const alive = useRef(true);
  const answer = useRef<HTMLParagraphElement>(null);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (offered) return;
    const t = setTimeout(() => setOffered(true), OFFER_AFTER_SEC * 1000);
    return () => clearTimeout(t);
  }, [offered]);

  const done = result !== null && result !== 'send_failed'; // one message for each code; only a failed try may go again
  // The button is gone after an answer: keep the keyboard and screen reader here, unless they have moved on.
  useEffect(() => { if (done && document.activeElement === document.body) answer.current?.focus(); }, [done]);

  async function send() {
    if (sending || done) return;
    setSending(true); // the last message stays until the new answer
    let next: WhatsAppOtpResult = 'send_failed';
    try {
      const r = await fetch('/api/auth/whatsapp-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) });
      const j = await r.json();
      if (typeof SAY[j.result as WhatsAppOtpResult] === 'string') next = j.result;
    } catch { /* no connection */ }
    if (!alive.current) return;
    setResult(next); setTries((n) => n + 1); setSending(false);
  }

  return (
    <div className={offered || result ? 'border-t border-surface-border pt-3 text-center lg:text-left' : undefined}>
      {/* Always here, so a screen reader hears the text when it changes */}
      <div role="status" className="text-[13px] leading-snug text-ink-soft">
        {result ? (
          <p key={tries} ref={answer} tabIndex={-1} className={`outline-none ${result === 'sent' ? '' : 'text-danger'}`}>
            {SAY[result]}
          </p>
        ) : offered && !smsFailed && <p>Didn’t get the code?</p>}
      </div>
      {smsFailed && !result && <p role="alert" className="text-[13px] font-semibold leading-snug text-danger">We could not send the SMS.</p>}
      {available && offered && !done && (
        <>
          {/* Not `disabled` while sending: the browser would drop the keyboard's place, and a failed try may go again */}
          <button type="button" onClick={send} disabled={disabled} aria-disabled={sending || undefined} aria-describedby="wa-code-note" className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-surface-border py-2.5 text-sm font-semibold text-ink hover:border-ink disabled:opacity-60 aria-disabled:opacity-60">
            <svg className="h-[18px] w-[18px] flex-none" viewBox="0 0 24 24" fill="#25D366" aria-hidden>
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
            </svg>
            {sending ? 'Sending…' : 'Get code on WhatsApp'}
          </button>
          <p id="wa-code-note" className="mt-1.5 text-[12px] text-ink-muted">Works only if this number has WhatsApp.</p>
        </>
      )}
    </div>
  );
}
