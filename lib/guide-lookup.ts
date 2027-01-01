import { cache } from 'react';
import { getArticle } from './guide';

const FAULT_MS = 2000;
const faults = new Map<string, { at: number; error: unknown }>();

/**
 * The article page's lookup. Its metadata and its body both need the article; `cache` makes them share one call per
 * visit. After a fault Next draws the page a second time, for the error page: that one gets the same answer at once,
 * because asking again doubled the wait when the shop did not answer.
 */
export const findArticle = cache(async (slug: string) => {
  const fault = faults.get(slug);
  if (fault && Date.now() - fault.at < FAULT_MS) throw fault.error;
  faults.delete(slug);
  try {
    return await getArticle(slug);
  } catch (error) {
    if (faults.size > 100) faults.clear();
    faults.set(slug, { at: Date.now(), error });
    throw error;
  }
});
