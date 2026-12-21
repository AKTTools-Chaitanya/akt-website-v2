'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthModal } from '@/lib/auth-modal';
import { useCart } from '@/lib/cart';
import { useRevalidateOnRestore } from '@/lib/useRevalidateOnRestore';
import { formatINR } from '@/lib/price';
import { launchCashfreeCheckout } from '@/lib/cashfree-web';
import { AccountPageHeader } from '@/components/account/AccountPageHeader';
import {
  validateTopupAmount, makeSingleFlight, amountSign,
  WALLET_TONE_CLASS, type WalletTxn, type TopupOutcome,
} from '@/lib/wallet-domain';
import {
  pollTopup, checkTopupOnce,
  type BalanceResp, type HistoryResp, type TopupCreateResp,
} from '@/lib/wallet-client';

/**
 * Wallet (G3.4 Step 3) — Option A. The SPENDABLE balance is the server's hold-aware figure
 * (/api/wallet/balance); it is never summed in the browser. History labels/signs come from the server
 * (lib/wallet-domain). Add Money opens a Cashfree session and verifies against the backend — the SDK is
 * advisory only; a top-up is Pending until the backend says PAID, and never falsely Failed.
 */

type Balance = { kind: 'loading' } | { kind: 'ready'; paise: number } | { kind: 'offline' } | { kind: 'error' };
type HistState = 'loading' | 'ready' | 'error';
type Phase =
  | { kind: 'idle' }
  | { kind: 'working' }                                   // creating the top-up / opening the sheet
  | { kind: 'verifying' }                                 // checking the backend after the sheet closed
  | { kind: 'pending'; orderId: string }                 // inconclusive — resumable, nothing charged
  | { kind: 'success'; amount: number }
  | { kind: 'failed'; message: string };

const QUICK = [500, 1000, 2000, 5000];

function fmtDate(s: string): string {
  const d = new Date((s || '').replace(' ', 'T'));
  return isNaN(d.getTime()) ? s : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
const rupees = (paise: number) => formatINR(Math.round(paise) / 100);

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export function WalletScreen() {
  const { openLogin } = useAuthModal();
  // The cart's login mode is the app's sign-in signal (cart.refresh() flips it on login/logout), so the
  // wallet re-loads on a modal sign-in without a page refresh and returns to the guest prompt on logout.
  const { mode, ready } = useCart();
  const [guest, setGuest] = useState(false);

  const [balance, setBalance] = useState<Balance>({ kind: 'loading' });
  const [histState, setHistState] = useState<HistState>('loading');
  const [txns, setTxns] = useState<WalletTxn[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [showAdd, setShowAdd] = useState(false);
  const [amount, setAmount] = useState('');
  const [amountErr, setAmountErr] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });

  const flight = useRef(makeSingleFlight());
  const abortRef = useRef<AbortController | null>(null);

  /* --------------------------------- balance --------------------------------- */
  const loadBalance = useCallback(async () => {
    setBalance({ kind: 'loading' });
    try {
      const r = await fetch('/api/wallet/balance', { cache: 'no-store' });
      if (r.status === 401) { setGuest(true); return; }
      const j = (await r.json().catch(() => ({}))) as BalanceResp;
      if (!j?.ok || !j.data) { setBalance({ kind: 'error' }); return; }
      setBalance({ kind: 'ready', paise: j.data.available_paise });
    } catch {
      setBalance(isOffline() ? { kind: 'offline' } : { kind: 'error' });
    }
  }, []);

  /* --------------------------------- history --------------------------------- */
  const loadFirstPage = useCallback(async () => {
    setHistState('loading');
    try {
      const r = await fetch('/api/wallet/history?page=1', { cache: 'no-store' });
      if (r.status === 401) { setGuest(true); return; }
      const j = (await r.json().catch(() => ({}))) as HistoryResp;
      if (!j?.ok || !j.data) { setHistState('error'); return; }
      setTxns(j.data.transactions);
      setHasMore(j.data.has_more);
      setPage(1);
      setHistState('ready');
    } catch {
      setHistState('error');
    }
  }, []);

  const loadMore = useCallback(async () => {
    const next = page + 1;
    setLoadingMore(true);
    try {
      const r = await fetch(`/api/wallet/history?page=${next}`, { cache: 'no-store' });
      const j = (await r.json().catch(() => ({}))) as HistoryResp;
      if (j?.ok && j.data) {
        setTxns((prev) => [...prev, ...j.data!.transactions]);
        setHasMore(j.data.has_more);
        setPage(next);
      }
    } finally {
      setLoadingMore(false);
    }
  }, [page]);

  // Trust the authed endpoints, not the cart's `mode`: both loaders report a 401 as `guest`, so always
  // attempt them. Keying off `mode === 'server'` showed "Sign in to see your wallet balance" on a LIVE
  // session whenever `mode` was a stale 'guest' (a sign-in on another screen, or a cached-page return) —
  // the reported bug. `mode` stays a dep so a modal login/logout re-syncs the wallet immediately.
  useEffect(() => {
    if (!ready) return;
    setGuest(false);
    void loadBalance();
    void loadFirstPage();
    return () => abortRef.current?.abort();
  }, [ready, mode, loadBalance, loadFirstPage]);

  // The wallet balance + transaction history are financial data. A cross-document Back/Forward restores
  // this screen from bfcache WITHOUT re-running the mount effect, so after a logout the frozen balance
  // would stay on screen. Re-check on restore (AKT-V2-P1-09) — loadBalance/loadFirstPage re-gate on 401.
  useRevalidateOnRestore(() => { setGuest(false); void loadBalance(); void loadFirstPage(); });

  /* --------------------------------- top-up --------------------------------- */
  const refreshAfterSettle = useCallback(() => {
    void loadBalance();
    void loadFirstPage(); // the settled credit is the SAME row id, so a refetch updates it in place
  }, [loadBalance, loadFirstPage]);

  const verify = useCallback(async (orderId: string, amt: number) => {
    setPhase({ kind: 'verifying' });
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    const outcome: TopupOutcome = await pollTopup(orderId, { signal: ac.signal });
    if (outcome === 'paid') { setPhase({ kind: 'success', amount: amt }); refreshAfterSettle(); return; }
    if (outcome === 'failed') { setPhase({ kind: 'failed', message: 'That payment did not go through. You have not been charged.' }); return; }
    setPhase({ kind: 'pending', orderId }); // inconclusive — resumable, never "failed"
  }, [refreshAfterSettle]);

  const start = useCallback(async () => {
    const v = validateTopupAmount(amount);
    if (!v.ok) { setAmountErr(v.error); return; }
    setAmountErr(null);
    // The single-flight latch flips synchronously, so two clicks in one frame create ONE top-up.
    await flight.current.run(async () => {
      setPhase({ kind: 'working' });
      try {
        const r = await fetch('/api/wallet/topup', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount: v.amount }),
        });
        const j = (await r.json().catch(() => ({}))) as TopupCreateResp;
        if (!j?.ok || !j.data) { setPhase({ kind: 'failed', message: j?.message || 'That top-up could not be started. Please try again.' }); return; }
        // The SDK result is ADVISORY — we verify with the backend regardless of what it reports.
        await launchCashfreeCheckout(j.data.payment_session_id);
        await verify(j.data.order_id, v.amount);
      } catch {
        setPhase({ kind: 'failed', message: 'That top-up could not be started. Please try again.' });
      }
    });
  }, [amount, verify]);

  const checkAgain = useCallback(async (orderId: string) => {
    await flight.current.run(async () => {
      setPhase({ kind: 'verifying' });
      const outcome = await checkTopupOnce(orderId);
      if (outcome === 'paid') { setPhase({ kind: 'success', amount: 0 }); refreshAfterSettle(); return; }
      if (outcome === 'failed') { setPhase({ kind: 'failed', message: 'That payment did not go through. You have not been charged.' }); return; }
      setPhase({ kind: 'pending', orderId });
    });
  }, [refreshAfterSettle]);

  const resetTopup = useCallback(() => { setPhase({ kind: 'idle' }); setAmount(''); setAmountErr(null); setShowAdd(false); }, []);

  /* --------------------------------- render --------------------------------- */
  if (guest) {
    return (
      <div className="container-x pb-24 pt-4 sm:pb-8 sm:pt-8">
        <AccountPageHeader title="Wallet" />
        <div className="mt-6 rounded-card border border-surface-border bg-surface p-8 text-center">
          <p className="text-ink-soft">Sign in to see your wallet balance and add money.</p>
          <button onClick={openLogin} className="mt-4 inline-flex rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">Sign in</button>
        </div>
      </div>
    );
  }

  const busy = phase.kind === 'working' || phase.kind === 'verifying';

  return (
    <div className="container-x pb-24 pt-4 sm:pb-8 sm:pt-8">
      <AccountPageHeader title="Wallet" />

      {/* Balance card */}
      <div className="mt-6 overflow-hidden rounded-card border border-surface-border bg-surface">
        <div className="flex flex-wrap items-end justify-between gap-4 p-6">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Available balance</p>
            <div className="mt-2">
              {balance.kind === 'loading' && <div className="h-9 w-40 animate-pulse rounded-lg bg-surface-alt" />}
              {balance.kind === 'offline' && <OfflineRow onRetry={loadBalance} />}
              {balance.kind === 'error' && (
                <div className="flex items-center gap-3">
                  <span className="text-3xl font-black text-ink-muted">—</span>
                  <button onClick={loadBalance} className="text-sm font-semibold text-brand hover:text-brand-700">Retry</button>
                </div>
              )}
              {balance.kind === 'ready' && (
                <>
                  <p className="text-3xl font-black tracking-tight text-ink">{rupees(balance.paise)}</p>
                  {balance.paise === 0 && <p className="mt-1 text-xs text-ink-muted">No available wallet balance.</p>}
                </>
              )}
            </div>
          </div>
          {!showAdd && phase.kind === 'idle' && (
            <button onClick={() => setShowAdd(true)} className="rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700">
              Add money
            </button>
          )}
        </div>

        {/* Add money / phase panel */}
        {(showAdd || phase.kind !== 'idle') && (
          <div className="border-t border-surface-border bg-surface-alt/40 p-6">
            {(phase.kind === 'idle' || phase.kind === 'working') && (
              <div>
                <label htmlFor="topup-amount" className="block text-sm font-semibold text-ink">Add money to wallet</label>
                <div className="mt-3 flex flex-wrap gap-2">
                  {QUICK.map((q) => (
                    <button key={q} type="button" disabled={busy} onClick={() => { setAmount(String(q)); setAmountErr(null); }}
                      className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition disabled:opacity-60 ${amount === String(q) ? 'border-brand bg-brand-50 text-brand' : 'border-surface-border text-ink-soft hover:border-ink/30'}`}>
                      ₹{q.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted">₹</span>
                    <input
                      id="topup-amount" inputMode="numeric" value={amount} disabled={busy}
                      onChange={(e) => { setAmount(e.target.value.replace(/[^\d]/g, '')); setAmountErr(null); }}
                      placeholder="Enter amount"
                      className="w-44 rounded-xl border border-surface-border bg-surface py-3 pl-7 pr-3 text-sm font-semibold text-ink outline-none transition focus:border-ink focus:ring-2 focus:ring-ink/10"
                    />
                  </div>
                  <button onClick={start} disabled={busy}
                    className="rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-700 disabled:opacity-60">
                    {phase.kind === 'working' ? 'Starting…' : 'Proceed to pay'}
                  </button>
                  <button onClick={resetTopup} disabled={busy} className="text-sm font-semibold text-ink-soft hover:text-ink disabled:opacity-60">Cancel</button>
                </div>
                {amountErr && <p className="mt-2 text-sm text-brand-700">{amountErr}</p>}
                <p className="mt-2 text-xs text-ink-muted">You’ll complete payment securely via Cashfree. Money is added only after payment succeeds.</p>
              </div>
            )}

            {phase.kind === 'verifying' && (
              <div className="flex items-center gap-3 text-sm text-ink-soft">
                <Spinner /> Confirming your payment…
              </div>
            )}

            {phase.kind === 'pending' && (
              <div>
                <p className="text-sm font-semibold text-signal">Payment is still being confirmed.</p>
                <p className="mt-1 text-xs text-ink-muted">This can take a moment. Your balance updates automatically once it’s confirmed — you have not been charged twice.</p>
                <div className="mt-3 flex items-center gap-3">
                  <button onClick={() => checkAgain(phase.orderId)} className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700">Check again</button>
                  <button onClick={resetTopup} className="text-sm font-semibold text-ink-soft hover:text-ink">Done</button>
                </div>
              </div>
            )}

            {phase.kind === 'success' && (
              /* New App parity (WalletScreen topup-success): a prominent confirmation CARD — green
                 check + the amount added + "balance updated" — not a faint one-liner. */
              <div className="flex items-start gap-3 rounded-xl border border-success/30 bg-success/5 p-4" data-testid="topup-success">
                <svg className="mt-0.5 h-6 w-6 shrink-0 text-success" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><circle cx="12" cy="12" r="10" /><path d="m9 12 2 2 4-4" /></svg>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-success">
                    {phase.amount > 0 ? `${formatINR(phase.amount)} added to your wallet` : 'Your wallet has been topped up'}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">Your available balance above has been updated.</p>
                  <button onClick={resetTopup} className="mt-3 rounded-xl border border-surface-border bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:border-ink">Done</button>
                </div>
              </div>
            )}

            {phase.kind === 'failed' && (
              <div>
                <p className="text-sm font-semibold text-brand-700">{phase.message}</p>
                <div className="mt-3 flex items-center gap-3">
                  <button onClick={() => { setPhase({ kind: 'idle' }); setShowAdd(true); }} className="rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-700">Try again</button>
                  <button onClick={resetTopup} className="text-sm font-semibold text-ink-soft hover:text-ink">Close</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* History */}
      <h2 className="mt-8 font-display text-lg font-bold text-ink">Transaction history</h2>
      {histState === 'loading' && (
        <div className="mt-4 space-y-3">
          {[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-card border border-surface-border bg-surface-alt" />)}
        </div>
      )}
      {histState === 'error' && (
        <div className="mt-4 rounded-card border border-surface-border bg-surface p-8 text-center">
          <p className="text-ink-soft">Your wallet history could not be loaded.</p>
          <button onClick={loadFirstPage} className="mt-4 inline-flex rounded-xl border border-surface-border px-5 py-3 text-sm font-semibold text-ink hover:border-ink">Try again</button>
        </div>
      )}
      {histState === 'ready' && txns.length === 0 && (
        <div className="mt-4 rounded-card border border-surface-border bg-surface p-10 text-center">
          <p className="text-ink-soft">No wallet transactions yet.</p>
        </div>
      )}
      {histState === 'ready' && txns.length > 0 && (
        <>
          <ul className="mt-4 divide-y divide-surface-border overflow-hidden rounded-card border border-surface-border bg-surface">
            {txns.map((t) => <TxnRow key={t.id} t={t} />)}
          </ul>
          {hasMore && (
            <div className="mt-4 text-center">
              <button onClick={loadMore} disabled={loadingMore} className="rounded-xl border border-surface-border px-5 py-2.5 text-sm font-semibold text-ink hover:border-ink disabled:opacity-60">
                {loadingMore ? 'Loading…' : 'Show older'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function TxnRow({ t }: { t: WalletTxn }) {
  const sign = amountSign(t);
  const credit = t.direction === 'credit';
  const amountColor = t.status !== 'successful' ? 'text-ink-muted' : credit ? 'text-success' : 'text-ink';
  return (
    <li className="flex items-center justify-between gap-4 px-5 py-4" data-testid={`txn-${t.id}`}>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-ink">{t.remarks || (credit ? 'Added to wallet' : 'Wallet debit')}</p>
        <p className="mt-0.5 text-xs text-ink-muted">{fmtDate(t.createdAt)}{t.orderId ? ` · Order ${t.orderId}` : ''}</p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className={`text-sm font-bold ${amountColor}`} data-testid={`txn-amount-${t.id}`}>{sign}{formatINR(t.amount)}</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${WALLET_TONE_CLASS[t.status]}`} data-testid={`txn-status-${t.id}`}>{t.label}</span>
      </div>
    </li>
  );
}

function OfflineRow({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-sm text-ink-soft">You’re offline. Your balance will show once you’re back online.</span>
      <button onClick={onRetry} className="text-sm font-semibold text-brand hover:text-brand-700">Retry</button>
    </div>
  );
}

function Spinner() {
  return <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-surface-border border-t-brand" aria-hidden />;
}
