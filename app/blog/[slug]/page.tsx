import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { GuideBody } from '@/components/GuideBody';
import { JsonLd } from '@/components/JsonLd';
import { findArticle } from '@/lib/guide-lookup';
import { SetMobileTitle } from '@/lib/mobile-header';
import { absoluteUrl, buildMetadata } from '@/lib/seo';
import styles from './guide.module.css';

type Props = { params: { slug: string } };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = await findArticle(params.slug);
  if (!a) notFound();
  // Always this page's own address: many articles name another one in the admin, and some of those do not exist.
  const meta = buildMetadata({ title: a.metaTitle, description: a.description, path: `/blog/${params.slug}`, images: a.shareImage ? [a.shareImage] : undefined });
  const title = a.metaTitle; // unchanged: it is in Google already
  const publishedTime = typeof a.schema.datePublished === 'string' ? a.schema.datePublished : undefined;
  return { ...meta, title: { absolute: title }, openGraph: { ...meta.openGraph, title, type: 'article', publishedTime }, twitter: { ...meta.twitter, title } };
}

export default async function GuideArticlePage({ params }: Props) {
  const a = await findArticle(params.slug);
  if (!a) notFound();
  const url = absoluteUrl(`/blog/${params.slug}`);
  return (
    <div className="container-x py-6">
      <SetMobileTitle title="Repair guide" />
      {a.schema['@type'] ? <JsonLd data={{ ...a.schema, mainEntityOfPage: { '@type': 'WebPage', '@id': url } }} /> : null}
      <article className="mx-auto max-w-3xl">
        <nav className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-ink-muted" aria-label="Breadcrumb">
          <Link href="/" className="hover:text-brand">Home</Link>
          <span>/</span>
          <Link href="/blog" className="hover:text-brand">Repair guide</Link>
        </nav>
        {a.category && <span className="inline-block rounded-full bg-surface-alt px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-ink-soft">{a.category}</span>}
        <h1 className="mt-3 font-display text-[26px] font-bold leading-tight tracking-[-0.01em] text-ink sm:text-[34px]">{a.title}</h1>
        <p className="mt-2 text-[13px] text-ink-muted">{a.by}</p>
        <GuideBody>
          {a.hero && <Image src={a.hero.src} alt={a.hero.alt} width={1200} height={675} priority sizes="(min-width: 800px) 768px, 100vw" className="mt-4 h-auto w-full rounded-2xl border border-surface-border bg-white" />}
          <div className={`${styles.guide} mt-5 text-ink`} dangerouslySetInnerHTML={{ __html: a.body }} />
        </GuideBody>
        {a.related.length > 0 && (
          <>
            <h2 className="mt-8 text-[19px] font-bold text-ink">More guides</h2>
            <ul className="mt-3 grid gap-3 sm:grid-cols-3">
              {a.related.map((r) => (
                <li key={r.href}>
                  <Link href={r.href} className="block h-full rounded-2xl border border-surface-border bg-surface p-4 text-[14px] font-bold leading-snug text-ink transition hover:text-brand">{r.title}</Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </article>
    </div>
  );
}
