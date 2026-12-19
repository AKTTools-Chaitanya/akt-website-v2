'use client';

import { useEffect, useRef } from 'react';
import { OTP_LENGTH, sanitizeOtp } from '@/lib/otp';

/**
 * Six individually visible OTP digit cells (G3 Login L2). Controlled: `value` is the clean digit
 * string; `onChange` reports edits; `onComplete` fires exactly ONCE per complete value (covering
 * typing, full-code paste, `one-time-code` autofill and WebOTP delivery) so the modal can auto-verify.
 *
 * Behaviour: auto-advance on entry, Backspace moves back and clears, Left/Right arrows move, paste of
 * the whole code distributes across the cells, and a multi-char value delivered into one cell (autofill
 * / WebOTP) is spread too. `autocomplete="one-time-code"` sits on the first cell so the OS keyboard can
 * offer the code even where WebOTP is unavailable (iOS Safari). Each cell is labelled for screen readers.
 */
interface OtpInputProps {
  value: string;
  onChange: (next: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  error?: string | null;
  autoFocus?: boolean;
  /** id of a description element (e.g. the "Sent to …" subtitle) for the cell group. */
  describedBy?: string;
}

export function OtpInput({ value, onChange, onComplete, disabled, error, autoFocus, describedBy }: OtpInputProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const lastEmitted = useRef<string | null>(null);
  const clean = sanitizeOtp(value);
  const cells = Array.from({ length: OTP_LENGTH }, (_, i) => clean[i] ?? '');

  // Fire onComplete once per complete value; reset the latch whenever it drops below full.
  useEffect(() => {
    if (clean.length === OTP_LENGTH) {
      if (lastEmitted.current !== clean) { lastEmitted.current = clean; onComplete?.(clean); }
    } else {
      lastEmitted.current = null;
    }
  }, [clean, onComplete]);

  useEffect(() => { if (autoFocus) refs.current[0]?.focus(); }, [autoFocus]);

  const focusAt = (i: number) => refs.current[Math.max(0, Math.min(i, OTP_LENGTH - 1))]?.focus();

  function spreadFrom(i: number, digits: string) {
    const next = sanitizeOtp(clean.slice(0, i) + digits);
    onChange(next);
    focusAt(next.length >= OTP_LENGTH ? OTP_LENGTH - 1 : next.length);
  }

  function handleChange(i: number, raw: string) {
    const digits = raw.replace(/\D+/g, '');
    if (digits.length === 0) { onChange(sanitizeOtp(clean.slice(0, i))); return; }
    if (digits.length > 1) { spreadFrom(i, digits); return; } // autofill / WebOTP / fast paste into one cell
    const arr = cells.slice();
    arr[i] = digits;
    onChange(sanitizeOtp(arr.join('')));
    if (i < OTP_LENGTH - 1) focusAt(i + 1);
  }

  function handleKeyDown(i: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (cells[i]) { const arr = cells.slice(); arr[i] = ''; onChange(sanitizeOtp(arr.join('').slice(0, i) + arr.slice(i + 1).join(''))); }
      else if (i > 0) { const arr = cells.slice(); arr[i - 1] = ''; onChange(sanitizeOtp(arr.join(''))); focusAt(i - 1); }
    } else if (e.key === 'ArrowLeft') { e.preventDefault(); focusAt(i - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); focusAt(i + 1); }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = sanitizeOtp(e.clipboardData.getData('text'));
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    focusAt(pasted.length >= OTP_LENGTH ? OTP_LENGTH - 1 : pasted.length);
  }

  return (
    <div>
      <div
        role="group"
        aria-label={`Enter the ${OTP_LENGTH}-digit code`}
        aria-describedby={describedBy}
        className="flex items-center justify-between gap-2"
      >
        {cells.map((d, i) => (
          <input
            key={i}
            ref={(el) => { refs.current[i] = el; }}
            value={d}
            onChange={(e) => handleChange(i, e.target.value)}
            onKeyDown={(e) => handleKeyDown(i, e)}
            onPaste={handlePaste}
            onFocus={(e) => e.currentTarget.select()}
            disabled={disabled}
            type="tel"
            inputMode="numeric"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            maxLength={1}
            aria-label={`Digit ${i + 1} of ${OTP_LENGTH}`}
            aria-invalid={error ? true : undefined}
            className="h-12 w-full min-w-0 rounded-lg border border-surface-border bg-transparent text-center text-lg font-semibold tracking-normal text-ink outline-none transition focus:border-ink focus:ring-2 focus:ring-ink/10 disabled:opacity-60"
          />
        ))}
      </div>
      {error && <p className="mt-2 text-[13px] text-danger" role="alert">{error}</p>}
    </div>
  );
}
