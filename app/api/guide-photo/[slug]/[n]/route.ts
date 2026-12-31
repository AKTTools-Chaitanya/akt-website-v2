import { getArticle } from '@/lib/guide';

/** A photo that an article carries inside its text. */
export async function GET(_req: Request, { params }: { params: { slug: string; n: string } }) {
  const photo = /^\d{1,2}$/.test(params.n) ? (await getArticle(params.slug))?.photos[Number(params.n)] : undefined;
  if (!photo) return new Response(null, { status: 404 });
  return new Response(Buffer.from(photo.base64, 'base64'), {
    headers: { 'Content-Type': photo.type, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' },
  });
}
