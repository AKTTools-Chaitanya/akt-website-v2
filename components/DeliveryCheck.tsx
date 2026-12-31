'use client';

import { useEffect, useRef, useState } from 'react';
import { deliveryPromise } from '@/lib/legal';

type State = { s: 'idle' | 'wait' | 'short' | 'unknown' | 'none' | 'failed' | 'many' } | { s: 'yes'; city: string; normal: boolean; borzo: string | null; asked: number };

/** Changes at midnight and at 12 noon in India, when a Borzo time stops being true. */
const halfDay = () => Math.floor((Date.now() + 5.5 * 3_600_000) / 43_200_000);

/** Pin code check on the product page. Only information: nothing here can stop Add to cart. */
export function DeliveryCheck({ weightKg }: { weightKg: number }) {
  const [pin, setPin] = useState('');
  const [state, setState] = useState<State>({ s: 'idle' });
  const latest = useRef(0); // an old answer must not replace a newer one

  // Another quantity is another weight: the old answer no longer counts.
  useEffect(() => { latest.current++; setState({ s: 'idle' }); }, [weightKg]);

  // A page left open past noon or midnight must not keep an old time.
  useEffect(() => {
    if (state.s !== 'yes' || !state.borzo) return;
    const look = () => { if (halfDay() !== state.asked) setState({ s: 'idle' }); };
    look(); // asked before noon, answered after it
    const timer = setInterval(look, 30_000);
    document.addEventListener('visibilitychange', look);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', look); };
  }, [state]);

  const check = async () => {
    const id = ++latest.current;
    if (!/^\d{6}$/.test(pin)) return setState({ s: 'short' });
    setState({ s: 'wait' });
    const asked = halfDay();
    let next: State = { s: 'failed' };
    try {
      const res = await fetch('/api/delivery/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pincode: pin, weight: weightKg }),
        signal: AbortSignal.timeout?.(20_000),
      });
      const j = await res.json();
      if (j?.ok && j.result === 'yes') next = { s: 'yes', city: String(j.city ?? ''), normal: j.normal === true, borzo: j.borzo ?? null, asked };
      else if (j?.ok && j.result === 'unknown-pincode') next = { s: 'unknown' };
      else if (j?.ok && j.result === 'none') next = { s: 'none' };
      else if (res.status === 429) next = { s: 'many' };
    } catch { /* no answer: 'failed' */ }
    if (id === latest.current) setState(next);
  };

  const bad = state.s === 'short' || state.s === 'unknown';
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void check(); }}>
      <label htmlFor="delivery-pin" className="flex items-center gap-2 text-[15px] font-bold text-ink">
        <svg className="h-5 w-5 shrink-0 text-brand" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>
        Check delivery to your area
      </label>
      <div className="mt-2 flex h-[46px] overflow-hidden rounded-xl border border-[#D5CDC7] bg-surface focus-within:border-ink">
        <input
          id="delivery-pin"
          value={pin}
          onChange={(e) => { latest.current++; setPin(e.target.value.replace(/\D/g, '').slice(0, 6)); setState({ s: 'idle' }); }}
          inputMode="numeric"
          autoComplete="postal-code"
          placeholder="Enter pin code"
          aria-describedby="delivery-answer"
          aria-invalid={bad || undefined}
          className="min-w-0 flex-1 bg-transparent px-3.5 text-base text-ink outline-none placeholder:text-ink-soft"
        />
        <button type="submit" className="px-4 text-[15px] font-bold text-brand-700">Check</button>
      </div>
      <p id="delivery-answer" role="status" className={`mt-2 min-h-[40px] text-sm leading-5 ${state.s === 'yes' ? 'text-success' : bad ? 'text-danger' : 'text-ink-soft'}`}>
        {state.s === 'idle' && 'See if we deliver to you, and how soon.'}
        {state.s === 'wait' && 'Checking…'}
        {state.s === 'short' && 'Please enter all 6 digits.'}
        {state.s === 'unknown' && 'We could not find this pin code. Please check the number.'}
        {state.s === 'none' && 'We could not find a delivery option for this pin code right now. You can still order, or contact us first.'}
        {state.s === 'failed' && 'We could not check just now. You can still order.'}
        {state.s === 'many' && 'Too many checks. Please try again in a minute. You can still order.'}
        {state.s === 'yes' && (
          <>
            <strong>{state.city ? `Yes, we deliver to ${state.city}.` : 'Yes, we deliver to this pin code.'}</strong>
            {/* Owner, 28 Dec 2026: "It can deliver same day, but max by tomorrow." Checkout selects no courier by itself, so the
                customer has to be told to choose Borzo. */}
            {state.borzo && (
              <>
                <br />{state.borzo === 'today' ? 'Fast delivery: order before 12 noon to get it today, or by tomorrow at the latest.'
                  : state.borzo === 'tomorrow' ? 'Fast delivery: get it by tomorrow at the latest.' : 'Fast delivery available.'}
                <br />Choose Borzo at checkout.
              </>
            )}
            {state.normal && <><br />{deliveryPromise.sentence}</>}
          </>
        )}
      </p>
    </form>
  );
}
