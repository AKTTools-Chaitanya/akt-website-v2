'use client';

import type { TopupOutcome, WalletTxn } from './wallet-domain';

/**
 * Browser-side wallet helpers. The server routes are the authority; this only calls them and runs a
 * bounded UI poll (mirrors lib/payment-flow.ts). It NEVER decides an outcome itself — an unreadable
 * check is treated as `pending`, never `failed`.
 */

export interface BalanceResp { ok: boolean; data?: { available_paise: number }; message?: string }
export interface HistoryResp { ok: boolean; data?: { transactions: WalletTxn[]; has_more: boolean; page: number }; message?: string }
export interface TopupCreateResp { ok: boolean; data?: { order_id: string; payment_session_id: string }; code?: string; message?: string }
export interface TopupStatusResp { ok: boolean; data?: { outcome: TopupOutcome; order_status: string }; message?: string }

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal?.aborted) return resolve();
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
  });

/** One top-up verification. Never throws — a network/parse failure is `pending` (never `failed`). */
export async function checkTopupOnce(orderId: string): Promise<TopupOutcome> {
  try {
    const r = await fetch('/api/wallet/topup/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_id: orderId }),
    });
    const j = (await r.json().catch(() => ({}))) as TopupStatusResp;
    return j?.data?.outcome ?? 'pending';
  } catch {
    return 'pending';
  }
}

export interface PollOpts { windowMs?: number; intervalMs?: number; onTick?: (o: TopupOutcome) => void; signal?: AbortSignal }

/**
 * Poll the top-up status until it resolves (paid/failed) or the UI window elapses. A still-pending
 * window returns `pending` — the top-up stays resumable ("Check again"); nothing is charged or reversed.
 */
export async function pollTopup(orderId: string, opts: PollOpts = {}): Promise<TopupOutcome> {
  const windowMs = opts.windowMs ?? 15_000;
  const intervalMs = opts.intervalMs ?? 2_000;
  const deadline = Date.now() + windowMs;
  let last: TopupOutcome = 'pending';
  for (;;) {
    if (opts.signal?.aborted) return last;
    last = await checkTopupOnce(orderId);
    opts.onTick?.(last);
    if (last !== 'pending') return last;
    if (Date.now() >= deadline) return last;
    await sleep(intervalMs, opts.signal);
  }
}
