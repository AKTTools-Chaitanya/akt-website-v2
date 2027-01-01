'use client';

import Image from 'next/image';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { channel, hasFollowed, markChannel, rememberClose, rememberFollow, type ChannelPlace } from '@/lib/whatsapp';
import { track } from '@/lib/gtm';

/** Every WhatsApp Channel invitation and link. The address and the words are in lib/whatsapp. */

export function WhatsAppIcon({ className }: { className: string }) {
  return (
    <svg className={`flex-none ${className}`} viewBox="0 0 24 24" fill="#25D366" aria-hidden>
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  );
}

/** Before the browser paints; on the server there is nothing to paint. */
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * The only link to the channel. A tap is counted once; it is not a follow, which only WhatsApp can see.
 * The tap is remembered at once, but places hide only when the customer leaves or comes back,
 * so nothing vanishes under the finger or moves while they read.
 */
export function ChannelLink({ place, className, children }: { place: ChannelPlace; className?: string; children: ReactNode }) {
  useBeforePaint(() => {
    markChannel();
    document.addEventListener('visibilitychange', markChannel);
    window.addEventListener('pageshow', markChannel);
    return () => {
      document.removeEventListener('visibilitychange', markChannel);
      window.removeEventListener('pageshow', markChannel);
    };
  }, []);
  if (!channel.url) return null;
  const tapped = () => { track.channelTap(place); rememberFollow(); };
  return (
    <a href={channel.url} target="_blank" rel="noopener noreferrer" className={className} onClick={tapped} onAuxClick={(e) => { if (e.button === 1) tapped(); }}>
      {children}
      <span className="sr-only">{channel.opens}</span>
    </a>
  );
}

/** One view per page view: at least half of it on the screen for one second. */
function useSeen<T extends HTMLElement>(place: ChannelPlace) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    let t: ReturnType<typeof setTimeout>;
    let onScreen = false;
    const look = () => {
      clearTimeout(t);
      if (onScreen && !document.hidden) t = setTimeout(() => { track.channelView(place); stop(); }, 1000);
    };
    const io = new IntersectionObserver((es) => { onScreen = es[es.length - 1]!.intersectionRatio >= 0.5; look(); }, { threshold: 0.5 });
    const stop = () => { clearTimeout(t); io.disconnect(); document.removeEventListener('visibilitychange', look); };
    io.observe(el);
    document.addEventListener('visibilitychange', look);
    return stop;
  }, [place]);
  return ref;
}

/** Keeps the second half of a sentence on one line. */
const Words = ({ of: [first, ...rest] }: { of: readonly string[] }) => <>{first}{rest.map((r) => <span key={r}> <span className="whitespace-nowrap">{r}</span></span>)}</>;

function Scanner({ className = '' }: { className?: string }) {
  if (!channel.qr) return null;
  return (
    <div className={`hidden items-center gap-3.5 lg:flex ${className}`}>
      <span className="text-right text-sm leading-[19px] text-frost-ink">{channel.scan[0]}<br />{channel.scan[1]}</span>
      <Image src={channel.qr} alt="Scanner for our WhatsApp Channel" width={112} height={112} unoptimized className="h-28 w-28 rounded-xl bg-white" />
    </div>
  );
}

/** One slim line on the homepage, in the New Year strip's place. globals.css shows it only with LINE_MARK's mark. */
export function WhatsAppLine() {
  const ref = useSeen<HTMLElement>('home_top');
  if (!channel.url) return null;
  const close = () => { track.channelClose('home_top'); rememberClose(); markChannel(); };
  return (
    <section ref={ref} aria-label={channel.name} data-nosnippet="" className="wa-line container-x pt-2 sm:pt-3.5 print:hidden">
      <div className="flex h-11 items-center justify-between rounded-[14px] border border-frost-border bg-frost">
        <ChannelLink place="home_top" className="flex h-full min-w-0 flex-1 items-center gap-2 pl-[11px] max-[374px]:gap-[7px] max-[374px]:pl-[9px] sm:flex-none sm:gap-3 sm:pl-[18px]">
          <WhatsAppIcon className="h-5 w-5" />
          <span className="min-w-0 truncate text-sm font-bold text-ink max-[374px]:text-[13px] max-[339px]:text-[12.5px] sm:text-[15px]">
            <span className="sm:hidden">{channel.line.phone}</span>
            <span className="hidden sm:inline">{channel.line.computer}</span>
          </span>{' '}
          <span className="ml-auto flex-none rounded-[14px] border border-[#C5D5E2] bg-white px-2.5 text-[13px] font-bold leading-[26px] text-ink max-[374px]:px-2 max-[374px]:text-[12.5px] max-[339px]:border-0 max-[339px]:bg-transparent max-[339px]:px-0 sm:ml-1.5 sm:px-4 sm:text-sm sm:leading-7">{channel.follow}</span>
        </ChannelLink>
        <button type="button" onClick={close} aria-label="Close WhatsApp Channel message" className="grid h-11 w-11 flex-none place-items-center text-frost-ink">
          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden><path d="M5 5l14 14M19 5L5 19" /></svg>
        </button>
      </div>
    </section>
  );
}

/** The card near the bottom of the homepage. */
export function WhatsAppCard() {
  const ref = useSeen<HTMLDivElement>('homepage');
  if (!channel.url) return null;
  return (
    <section aria-label={channel.name} className="container-x mt-14 sm:mt-20">
      <div ref={ref} className="flex flex-col gap-4 rounded-2xl border border-frost-border bg-frost px-4 pb-4 pt-[18px] sm:flex-row sm:items-center sm:justify-between sm:px-7 sm:py-[22px]">
        <div className="flex items-center gap-3.5 sm:gap-[18px]">
          <span className="grid h-[52px] w-[52px] flex-none place-items-center rounded-[13px] bg-white shadow-frost"><WhatsAppIcon className="h-[30px] w-[30px]" /></span>
          <div>
            <h2 className="text-lg font-bold leading-[23px] tracking-[-.01em] text-ink sm:text-[22px] sm:leading-7"><Words of={channel.card.title} /></h2>
            <p className="mt-[3px] text-sm leading-[19px] text-frost-ink sm:text-[15px] sm:leading-[21px]"><Words of={channel.card.text} /></p>
          </div>
        </div>
        <Scanner className="ml-auto mr-8" />
        <ChannelLink place="homepage" className="flex h-12 flex-none items-center justify-center rounded-full bg-ink px-[26px] text-[15px] font-bold text-white">{channel.card.button}</ChannelLink>
      </div>
    </section>
  );
}

const ROW = 'flex w-full items-center gap-3 rounded-2xl border border-frost-border bg-frost py-3 pl-3.5 pr-3 text-left';
const PILL = 'flex h-11 flex-none items-center rounded-full border border-[#C5D5E2] bg-white px-[18px] text-sm font-bold text-ink';

function RowWords({ title, text }: { title: string; text: readonly string[] }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block text-[15px] font-bold leading-5 text-ink">{title}</span>{' '}
      <span className="block text-[13px] leading-[18px] text-frost-ink"><Words of={text} /></span>
    </span>
  );
}

/**
 * One quiet row under the buttons of a paid order. Display only. After Follow it is not there on the next paid
 * order; on the page that is open it only turns invisible (globals.css) and keeps its space, so nothing moves.
 */
export function WhatsAppPaidRow() {
  const ref = useSeen<HTMLDivElement>('order_success');
  const [followed, setFollowed] = useState(false);
  useBeforePaint(() => setFollowed(hasFollowed()), []);
  if (!channel.url || followed) return null;
  return (
    <div ref={ref} className="wa-paid-row mt-7 w-full">
      <ChannelLink place="order_success" className={ROW}>
        <WhatsAppIcon className="h-7 w-7" />
        <RowWords {...channel.paid} />{' '}
        <span className={PILL}>{channel.follow}</span>
      </ChannelLink>
    </div>
  );
}

/** The channel on the Contact page, apart from the support number. */
export function WhatsAppContactBox() {
  if (!channel.url) return null;
  return (
    <div className={`mt-3 ${ROW}`}>
      <WhatsAppIcon className="h-7 w-7" />
      <RowWords title={channel.contact.title} text={channel.contact.text} />
      <Scanner className="mr-1.5" />
      <ChannelLink place="contact" className={PILL}>{channel.follow}<span className="sr-only"> our {channel.name}</span></ChannelLink>
    </div>
  );
}
