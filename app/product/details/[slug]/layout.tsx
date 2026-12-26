import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { findProduct } from '@/lib/product-lookup';

/**
 * Gives a missing product a real 404 (and a failed lookup a 500). It has to happen here: loading.tsx streams
 * a 200 before the page or its metadata runs, and only the layout sits outside that boundary.
 *
 * In-app navigation fetches with `Sec-Fetch-Dest: empty` and has no status to get right, so it skips the
 * check and keeps the instant skeleton. The page still handles a missing product itself in that case.
 */
export default async function ProductLayout({ children, params }: { children: ReactNode; params: { slug: string } }) {
  if (headers().get('sec-fetch-dest') !== 'empty' && !(await findProduct(params.slug))) notFound();
  return children;
}
