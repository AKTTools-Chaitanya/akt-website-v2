import type { OrderStage } from '@/lib/orders-api';
import { resolveStatus, TONE_CLASS } from '@/lib/order-status';

/** Order status chip — see lib/order-status.ts for the (unit-tested) New App labelling rules. */
export function StatusBadge({ paid, stage, className = '' }: { paid: boolean; stage: OrderStage; className?: string }) {
  const { label, tone } = resolveStatus(paid, stage);
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${TONE_CLASS[tone]} ${className}`}>
      {label}
    </span>
  );
}
