import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const getArticle = vi.hoisted(() => vi.fn());
vi.mock('react', () => ({ cache: (f: unknown) => f })); // React shares calls only while it draws a page
vi.mock('../guide', () => ({ getArticle }));
import { findArticle } from '../guide-lookup';

beforeEach(() => { vi.useFakeTimers(); getArticle.mockReset(); });
afterEach(() => vi.useRealTimers());

it('after a fault the error page does not ask the shop again, the next visit does', async () => {
  getArticle.mockRejectedValueOnce(new Error('down')).mockResolvedValue({ title: 'A' });
  await expect(findArticle('a')).rejects.toThrow('down');
  await expect(findArticle('a')).rejects.toThrow('down');
  expect(getArticle).toHaveBeenCalledTimes(1);
  expect(await findArticle('b')).toEqual({ title: 'A' });
  vi.advanceTimersByTime(2001);
  expect(await findArticle('a')).toEqual({ title: 'A' });
});

it('"no such article" is an answer, not a fault', async () => {
  getArticle.mockResolvedValue(null);
  expect(await findArticle('gone')).toBeNull();
});
