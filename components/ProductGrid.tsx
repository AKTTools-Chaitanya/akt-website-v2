import { ProductCard } from './ProductCard';
import type { Product } from '@/lib/types';

export function ProductGrid({ products, listName }: { products: Product[]; listName?: string }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {products.map((p) => (
        <ProductCard key={String(p.pro_id ?? (p as any).id)} p={p} listName={listName} />
      ))}
    </div>
  );
}
