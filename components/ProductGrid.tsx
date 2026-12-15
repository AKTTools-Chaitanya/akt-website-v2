import { ProductCard } from './ProductCard';
import type { Product } from '@/lib/types';

export function ProductGrid({
  products,
  listName,
  meta,
}: {
  products: Product[];
  listName?: string;
  /** Optional per-product line keyed by `pro_id` (e.g. the "Order again" history line). */
  meta?: Record<string, string | undefined>;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {products.map((p) => {
        const id = String(p.pro_id ?? (p as any).id);
        return <ProductCard key={id} p={p} listName={listName} meta={meta?.[id]} />;
      })}
    </div>
  );
}
