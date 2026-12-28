import Image from 'next/image';

/** The Android app on Google Play. Phones only; globals.css hides it on iPhone and iPad (lib/new-year PAGE_MARKS). */
export function AppCard() {
  return (
    <section aria-label="Akinfo app" className="app-card container-x mt-6 sm:hidden">
      <div className="flex h-[88px] items-center gap-3 rounded-2xl border border-frost-border bg-frost px-3.5">
        <Image src="/app-icon.png" alt="" width={52} height={52} className="h-[52px] w-[52px] flex-none rounded-[13px] bg-surface shadow-frost" />
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold leading-[21px] text-ink">Get the Akinfo app</p>
          <p className="text-[13px] leading-[18px] text-frost-ink">Free on Google Play</p>
        </div>
        <a
          href="https://play.google.com/store/apps/details?id=ecom.akinfotools.apps"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Install the Akinfo app from Google Play"
          className="flex h-11 flex-none items-center rounded-full bg-ink px-[18px] text-[15px] font-bold text-white"
        >
          Install
        </a>
      </div>
    </section>
  );
}
