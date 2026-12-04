import type { OrderStage } from './orders-api';

/**
 * Order status labelling — the New App OrderCard rules, as pure logic (no JSX) so it is unit-tested.
 *   - UNPAID  → "Payment pending" in AMBER (amber is reserved for money owed).
 *   - shipped → "Shipped" in GREEN.
 *   - else    → the stage label in NEUTRAL (a paid order at `placed` reads "Payment pending" neutral,
 *               never amber — nothing is owed). There is deliberately NO "Delivered" value.
 */
export const STAGE_LABEL: Record<OrderStage, string> = {
  placed: 'Payment pending',
  confirmed: 'Confirmed',
  packed: 'Packed',
  shipped: 'Shipped',
};

export type StatusTone = 'amber' | 'green' | 'neutral';

export function resolveStatus(paid: boolean, stage: OrderStage): { label: string; tone: StatusTone } {
  if (!paid) return { label: 'Payment pending', tone: 'amber' };
  if (stage === 'shipped') return { label: 'Shipped', tone: 'green' };
  return { label: STAGE_LABEL[stage], tone: 'neutral' };
}

export const TONE_CLASS: Record<StatusTone, string> = {
  amber: 'bg-signal-soft text-signal',
  green: 'bg-success-soft text-success',
  neutral: 'bg-surface-strong text-ink-soft',
};
