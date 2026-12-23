import { describe, expect, it } from 'vitest';
import { mapOrderDetail, mapTracking } from '../orders-api';
import { resolveStatus, STAGE_LABEL } from '../order-status';
import { formatOrderDate } from '../order-format';

/**
 * Acceptance criteria ported from the New App staging tests (orders.adapter / orderDetailDate /
 * couponDiscountRow / orderTrack). These are the Step-1 contract for Order Detail / Tracking / Invoice.
 */
const DETAIL = {
  orders: [
    { pro_id: 101, pro_name: 'Sunshine SS-908E Rework Station', pro_image: 'a.jpg', qty: 1, price: 3399, tax: 540, discount: 0, order_status: 3, payment_status: 1, courior_name: 'Delhivery' },
    { pro_id: 102, pro_name: '2UUL Nozzle Set', pro_image: 'b.jpg', qty: 2, price: 349, tax: 60, discount: 0 },
  ],
  order_status: 'Order In Transit',
  payment_status: 'Paid',
  confirmed_order: '28-11-2026 16:28:00',
  packed: '29-11-2026 10:00:00',
  shipped: '30-11-2026 09:10:00',
  tracking_link: 'https://track.example/abc',
  shipping_address: 'Shop 14, Karol Bagh, New Delhi 110005',
  billing_address: 'Shop 14, Karol Bagh',
  order_sale_price: 4097,
  order_promotional_discount: 0,
  order_shipping_charge: 151,
  order_taxable_amount: 3648,
  order_gst: 600,
  order_total: 4248,
};

describe('mapOrderDetail', () => {
  const d = mapOrderDetail('AKT248813-07', DETAIL);

  it('derives paid/lane/stage from the numeric line-row fields, label from the top level', () => {
    expect(d.paid).toBe(true);
    expect(d.lane).toBe('paid');
    expect(d.stage).toBe('shipped'); // order_status 3
    expect(d.statusLabel).toBe('Order In Transit');
  });

  it('maps order_status 0-3 → stage and treats 4 (a stray prod value) as placed', () => {
    const stages = [0, 1, 2, 3, 4].map((c) => mapOrderDetail('x', { orders: [{ order_status: c, payment_status: 1 }] }).stage);
    expect(stages).toEqual(['placed', 'confirmed', 'packed', 'shipped', 'placed']);
  });

  it('is FAIL-CLOSED on paid: a missing payment_status is unpaid (so invoice stays hidden)', () => {
    expect(mapOrderDetail('x', { orders: [{ order_status: 3 }] }).paid).toBe(false);
    expect(mapOrderDetail('x', { orders: [{ order_status: 1, payment_status: 0 }] }).lane).toBe('unpaid');
  });

  it('passes the server money through untouched and keeps the two decompositions separate', () => {
    expect(d.money).toEqual({ items: 4097, discount: 0, shipping: 151, taxable: 3648, gst: 600, total: 4248 });
    // Both decompositions equal the total; the mapper never adds taxable+gst on top of items+shipping.
    expect(d.money.items + d.money.shipping).toBe(d.money.total);
    expect(d.money.taxable + d.money.gst).toBe(d.money.total);
  });

  it('keeps the line UNIT price (not qty×price) and drops empty lines', () => {
    expect(d.lines).toHaveLength(2);
    expect(d.lines[1]).toMatchObject({ name: '2UUL Nozzle Set', qty: 2, price: 349 });
    expect(mapOrderDetail('x', { orders: [{ pro_name: '', qty: 0 }] }).lines).toHaveLength(0);
  });

  it('timeline: only placed + shipped carry real times; packed and delivered stay null', () => {
    expect(d.timeline.placedAt).toBe('28-11-2026 16:28:00');
    expect(d.timeline.shippedAt).toBe('30-11-2026 09:10:00');
    expect(d.timeline.packedAt).toBeNull();
    expect(d.timeline.deliveredAt).toBeNull(); // order_status never means "delivered"
  });

  it('collapses empty segments in the backend address string (no "Flat, , City" double comma)', () => {
    // The backend joins fields with ", " even when the second area line is blank.
    const withGap = mapOrderDetail('x', {
      ...DETAIL,
      shipping_address: 'A-302, Sunrise Apartments, , Vaishali, BIHAR — 844101',
      billing_address: ', Shop 14, , New Delhi,',
    });
    expect(withGap.shippingAddress).toBe('A-302, Sunrise Apartments, Vaishali, BIHAR — 844101');
    expect(withGap.billingAddress).toBe('Shop 14, New Delhi'); // leading/trailing commas dropped too
    // A clean address is unchanged.
    expect(d.shippingAddress).toBe('Shop 14, Karol Bagh, New Delhi 110005');
  });

  it('surfaces the coupon discount from order_promotional_discount', () => {
    const withCoupon = mapOrderDetail('x', { ...DETAIL, order_promotional_discount: 100 });
    expect(withCoupon.money.discount).toBe(100);
  });

  it('returns a null-ish detail shape with no lines when orders is empty', () => {
    const empty = mapOrderDetail('x', {});
    expect(empty.lines).toEqual([]);
    expect(empty.paid).toBe(false);
  });

  it('carries the line pid through (resume needs it for keys + unavailable matching)', () => {
    expect(d.lines[0].pid).toBe(101);
    expect(d.lines[1].pid).toBe(102);
  });

  // AKT-ORDERRESUME: the resume fields api-view-order carries for an UNPAID order, fed to resumeEligibility.
  describe('resume fields (AKT-ORDERRESUME)', () => {
    const UNPAID = {
      orders: [{ pro_id: 12455, pro_name: 'MT30', pro_image: 'm.jpg', qty: 2, price: 1017, order_status: 0, payment_status: 0 }],
      order_status: 'Payment Pending',
      payment_status: 'Pending',
      order_total: 2034,
      order_sale_price: 2034,
      payment_session_id: 'session_abc123',
      order_expiry_time: '2026-12-25T10:00:00.000Z',
      resume_wallet_applied: 500,
      resume_block_reason: '',
      resume_block_pids: '',
    };

    it('reads session / expiry / wallet / block from an unpaid order', () => {
      const u = mapOrderDetail('o1', UNPAID);
      expect(u.lane).toBe('unpaid');
      expect(u.resumeSessionId).toBe('session_abc123');
      expect(u.resumeExpiresAt).toBe('2026-12-25T10:00:00.000Z');
      expect(u.walletApplied).toBe(500);
      expect(u.resumeBlockedReason).toBeNull(); // empty string → null
      expect(u.unavailablePids).toEqual([]);
    });

    it('parses resume_block_pids into a number list and carries the block reason', () => {
      const blocked = mapOrderDetail('o2', { ...UNPAID, resume_block_reason: 'Some items are out of stock', resume_block_pids: '12455, 12738 , x, 0' });
      expect(blocked.resumeBlockedReason).toBe('Some items are out of stock');
      expect(blocked.unavailablePids).toEqual([12455, 12738]); // non-numeric + zero dropped
    });

    it('NULLS every resume field on the paid lane — a paid order is never resumable', () => {
      const paid = mapOrderDetail('o3', { ...UNPAID, orders: [{ ...UNPAID.orders[0], payment_status: 1 }] });
      expect(paid.lane).toBe('paid');
      expect(paid.resumeSessionId).toBeNull();
      expect(paid.resumeExpiresAt).toBeNull();
      expect(paid.resumeBlockedReason).toBeNull();
      expect(paid.walletApplied).toBe(0);
    });

    it('defaults cleanly when the backend omits the resume fields (older rows / flag off)', () => {
      const u = mapOrderDetail('o4', { orders: [{ pro_id: 1, pro_name: 'X', qty: 1, price: 10, payment_status: 0 }] });
      expect(u.resumeSessionId).toBeNull();
      expect(u.resumeExpiresAt).toBeNull();
      expect(u.walletApplied).toBe(0);
      expect(u.unavailablePids).toEqual([]);
    });
  });
});

describe('mapTracking', () => {
  it('maps live scans, dropping scans with no date/activity', () => {
    const t = mapTracking({
      tracking_url: '',
      shipment: {
        awb: '391', courier_name: 'DELHIVERY', current_status: 'In Transit', etd: '05-12-2026', delivered_date: '',
        scans: [
          { date: '30-11-2026 09:10:00', activity: 'Shipped', location: 'Delhi', label: '' },
          { date: '', activity: 'ignored', location: '', label: '' },
        ],
      },
    });
    expect(t.shipment?.scans).toHaveLength(1);
    expect(t.shipment?.delivered).toBe(false); // no delivered_date and status isn't "Delivered"
    expect(t.trackingUrl).toBeNull();
  });

  it('marks delivered ONLY from the courier (delivered_date or "Delivered"), never order_status', () => {
    expect(mapTracking({ shipment: { delivered_date: '02-12-2026', scans: [] } }).shipment?.delivered).toBe(true);
    expect(mapTracking({ shipment: { current_status: 'Delivered', scans: [] } }).shipment?.delivered).toBe(true);
    expect(mapTracking({ shipment: { current_status: 'Out for delivery', scans: [] } }).shipment?.delivered).toBe(false);
  });

  it('falls back to the external tracking_url when there is no shipment', () => {
    expect(mapTracking({ tracking_url: 'https://t.example/x' })).toEqual({ trackingUrl: 'https://t.example/x', shipment: null });
  });

  it('tolerates a malformed shipment (scans not an array) and empty data', () => {
    expect(mapTracking({ shipment: { scans: 'oops' } }).shipment?.scans).toEqual([]);
    expect(mapTracking({})).toEqual({ trackingUrl: null, shipment: null });
  });
});

describe('resolveStatus (New App badge rules)', () => {
  it('unpaid → amber "Payment pending"', () => {
    expect(resolveStatus(false, 'placed')).toEqual({ label: 'Payment pending', tone: 'amber' });
    expect(resolveStatus(false, 'shipped')).toEqual({ label: 'Payment pending', tone: 'amber' });
  });
  it('paid shipped → green; paid placed → neutral "Payment pending"; paid confirmed → neutral', () => {
    expect(resolveStatus(true, 'shipped')).toEqual({ label: 'Shipped', tone: 'green' });
    expect(resolveStatus(true, 'placed')).toEqual({ label: 'Payment pending', tone: 'neutral' });
    expect(resolveStatus(true, 'confirmed')).toEqual({ label: 'Confirmed', tone: 'neutral' });
  });
  it('never labels anything "Delivered"', () => {
    expect(Object.values(STAGE_LABEL)).not.toContain('Delivered');
  });
});

describe('formatOrderDate (IST, as-written)', () => {
  it('parses DD-MM-YYYY HH:mm without shifting timezone', () => {
    expect(formatOrderDate('28-11-2026 16:28:00')).toBe('28 Nov 2026, 16:28');
    expect(formatOrderDate('28-11-2026', false)).toBe('28 Nov 2026');
    expect(formatOrderDate('28-11-2026 16:28:00', false)).toBe('28 Nov 2026');
  });
  it('parses the DD-Mon-YYYY format the live backend actually sends', () => {
    expect(formatOrderDate('03-Dec-2026 01:37:54')).toBe('3 Dec 2026, 01:37');
    expect(formatOrderDate('03-Dec-2026', false)).toBe('3 Dec 2026');
  });
  it('returns empty for empty, and passes through unparseable input', () => {
    expect(formatOrderDate('')).toBe('');
    expect(formatOrderDate('not a date')).toBe('not a date');
  });
});
