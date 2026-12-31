import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { OldSiteLink } from '@/components/OldSiteLink';
import { Pagination } from '@/components/Pagination';
import { GUIDE, getGuides, type Guide } from '@/lib/guide';
import { parseCatalogParams } from '@/lib/query';
import { buildMetadata } from '@/lib/seo';

type Props = { searchParams: Record<string, string | string[] | undefined> };
const pageOf = ({ searchParams }: Props) => parseCatalogParams({ page: searchParams.page }).page;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { page } = await getGuides(pageOf(props)); // a number past the end shows the last page
  const meta = buildMetadata({ title: GUIDE.title, description: GUIDE.intro, path: `/blog${page > 1 ? `?page=${page}` : ''}` });
  const title = `${GUIDE.title} | AKT`; // the title this address already has in Google
  return { ...meta, title: { absolute: title }, openGraph: { ...meta.openGraph, title }, twitter: { ...meta.twitter, title } };
}

export default async function RepairGuidePage(props: Props) {
  const { guides, page, totalPages } = await getGuides(pageOf(props));
  return (
    <div className="container-x py-6">
      <nav className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-brand">Home</Link>
        <span>/</span>
        <span className="text-ink">Repair guide</span>
      </nav>
      <h1 className="font-display text-2xl font-bold tracking-[-0.01em] text-ink">{GUIDE.title}</h1>
      <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">{GUIDE.intro}</p>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
        {guides.map((g, i) => <GuideCard key={g.href} g={g} first={i < 2} />)}
      </div>
      <Pagination basePath="/blog" params={{ ...parseCatalogParams({}), page }} totalPages={totalPages} />
    </div>
  );
}

/** Each guide opens at its own address, still a page of the older site. */
function GuideCard({ g, first }: { g: Guide; first: boolean }) {
  return (
    <OldSiteLink href={g.href} className="flex flex-col overflow-hidden rounded-2xl border border-surface-border bg-surface transition">
      {/* Close to the shape of most guide pictures, which are banners with words on them: each is shown whole. */}
      <span className="relative grid aspect-[2/1] place-items-center overflow-hidden border-b border-surface-border bg-white">
        {g.image ? (
          <Image src={g.image.src} alt={g.image.alt} fill priority={first} sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw" className="object-contain" />
        ) : (
          <span className="grid h-full w-full place-items-center bg-[#F3F7FB] text-ink-muted">
            <svg className="h-11 w-11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 6.5C10 5 7 4.5 3.5 4.5v13c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-13C17 4.5 14 5 12 6.5Zm0 0v13" /></svg>
          </span>
        )}
      </span>
      <span className="flex flex-1 flex-col p-4">
        {g.category && <span className="w-fit rounded-full bg-surface-alt px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-ink-soft">{g.category}</span>}
        <h2 className="mt-2.5 text-[16px] font-bold leading-snug text-ink">{g.title}</h2>
        {g.excerpt && <span className="mt-1.5 text-[13.5px] leading-relaxed text-ink-soft">{g.excerpt}</span>}
        <span className="mt-auto pt-3 text-[12px] text-ink-muted">{g.by}</span>
      </span>
    </OldSiteLink>
  );
}
