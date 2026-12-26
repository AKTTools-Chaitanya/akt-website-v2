import { NextResponse } from 'next/server';
import { validatedSession } from '@/lib/session';
import { readIdentity } from '@/lib/checkout-identity';
import { getOrderDetail } from '@/lib/orders-api';
import { resumeEligibility } from '@/lib/resume';
import { toPaise } from '@/lib/checkout-api';

/**
 * Resume detail — AKT-ORDERRESUME (New-App parity: features/checkout "Continue payment").
 *
 * Returns the FROZEN outstanding order (its line items, money and held wallet, as it was placed) plus
 * whether its original Cashfree session can be re-opened. The web Checkout calls this when a resumable
 * outstanding order exists so that, after a Cashfree/UPI redirect remounts the page, it re-presents the
 * SAME order instead of re-pricing the live (possibly drifted) cart — the exact state the New App keeps
 * in memory on its never-unmounting native screen.
 *
 * It reuses V2's EXISTING, tested order-detail infrastructure: `getOrderDetail` (lib/orders-api,
 * api-view-order, owner-scoped by token) now reads the resume fields, and `resumeEligibility`
 * (lib/resume, ported verbatim from the New App + unit-tested) is the single fail-closed gate. This
 * closes the wiring gap documented in lib/resume.ts — no new client, no duplicated eligibility logic.
 *
 * SAFETY / SCOPE:
 *   - READ-ONLY. It reads the signed, httpOnly identity cookie (bound to this user, F7) and the shared
 *     api-view-order (owner-scoped by the token, AKT-IDOR). It creates/releases NO wallet hold, places
 *     NO order, mints NO ref, and prices NOTHING — the summary and place routes remain the sole money
 *     authorities, and the backend remains the sole hold/settlement authority.
 *   - Gated on `orderId` set AND not `terminal`: a terminal order must not be re-presented as resumable.
 *   - `readIdentity(uid)` already rejects an expired, wrong-user, tampered or unsigned-env cookie.
 *   - The frozen money comes verbatim from api-view-order; the client never recomputes it. The wallet
 *     shown is `resume_wallet_applied` (already DEBITED against this unpaid order), never the live,
 *     hold-unaware settled balance.
 *   - `resume.ok` is fail-closed (resumeEligibility): a sheet is re-opened ONLY for an unpaid, unblocked,
 *     unexpired order that still carries its original session. Otherwise the reason tells the UI to offer
 *     a fresh start rather than silently re-pricing a different basket.
 */
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET() {
  const session = await validatedSession();
  if (!session) return NextResponse.json({ ok: false, code: 'unauthorized', message: 'Please sign in.' }, { status: 401, headers: NO_STORE });

  const uid = String(session.user.id);
  const id = readIdentity(uid);
  // No identity, no order under it yet, or a terminal order → nothing to resume (start fresh).
  if (!id || !id.orderId || id.terminal === true) {
    return NextResponse.json({ ok: true, data: null }, { headers: NO_STORE });
  }

  const order = await getOrderDetail(session.token, uid, id.orderId);
  if (!order) {
    // The order could not be read (not found / not owned / backend empty). Do not fabricate a resume;
    // let the client fall back to the ordinary checkout flow.
    return NextResponse.json({ ok: true, data: null }, { headers: NO_STORE });
  }

  // The one fail-closed gate (lib/resume), fed the resume fields getOrderDetail now carries.
  const elig = resumeEligibility({
    lane: order.lane,
    resumeSessionId: order.resumeSessionId,
    resumeExpiresAt: order.resumeExpiresAt,
    resumeBlockedReason: order.resumeBlockedReason,
  });

  const online = Math.max(0, order.money.total - order.walletApplied);
  return NextResponse.json(
    {
      ok: true,
      data: {
        order_id: order.id,
        status_label: order.statusLabel,
        payment_status_label: order.paid ? 'Paid' : 'Unpaid',
        items: order.lines.map((l) => ({
          pid: l.pid,
          name: l.name,
          image: l.image,
          qty: l.qty,
          unit_paise: toPaise(l.price),
          line_total_paise: toPaise(l.price * l.qty),
        })),
        totals: {
          subtotal_paise: toPaise(order.money.items),
          discount_paise: toPaise(order.money.discount),
          shipping_paise: toPaise(order.money.shipping),
          tax_paise: toPaise(order.money.gst),
          grand_paise: toPaise(order.money.total),
        },
        wallet: {
          applied_paise: toPaise(order.walletApplied),
          online_paise: toPaise(online),
        },
        unavailable_pids: order.unavailablePids,
        resume: elig.ok
          ? { ok: true, session_id: elig.sessionId }
          : { ok: false, reason: elig.reason, ...(elig.reason === 'blocked' ? { message: elig.message } : {}) },
      },
    },
    { headers: NO_STORE },
  );
}
