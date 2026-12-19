import Link from 'next/link';
import type { AnnouncementView } from '@/lib/home';

/**
 * The admin's one-line notice strip — the website mirror of the New App's AnnouncementSection:
 * a green band with a delivery (truck) glyph · the admin's text · a chevron when it links somewhere.
 * Rendered in its server-chosen position by HomeSections. Text wraps to at most two lines (as in the
 * app's numberOfLines={2}); an internal target makes the whole strip a link, otherwise it is a plain
 * notice. External URL targets never reach here — lib/home's intentHref drops them, like every other
 * home section — so the strip only ever links in-site.
 */
function TruckIcon() {
  return (
    <svg
      className="h-5 w-5 shrink-0 text-success"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M10 17h4V5H2v12h3" />
      <path d="M20 17h-5V9h4l3 4v4h-2" />
      <circle cx="7.5" cy="17.5" r="2.5" />
      <circle cx="17.5" cy="17.5" r="2.5" />
    </svg>
  );
}

function Chevron() {
  return (
    <svg
      className="ml-auto h-4 w-4 shrink-0 text-success"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}

export function AnnouncementStrip({ announcement }: { announcement: AnnouncementView }) {
  const { text, ctaLabel, href } = announcement;
  const body = (
    <>
      <TruckIcon />
      <span className="line-clamp-2 text-[13.5px] font-semibold text-ink">{text}</span>
      {href ? <Chevron /> : null}
    </>
  );
  const strip =
    'flex min-h-[56px] items-center gap-3 rounded-2xl border border-success/20 bg-success/[0.08] px-4 py-2.5';

  return (
    <section className="container-x mt-8">
      {href ? (
        <Link
          href={href}
          aria-label={ctaLabel ? `${text}. ${ctaLabel}` : text}
          className={`${strip} transition hover:bg-success/[0.12]`}
        >
          {body}
        </Link>
      ) : (
        <div className={strip} aria-label={text} role="status">
          {body}
        </div>
      )}
    </section>
  );
}
