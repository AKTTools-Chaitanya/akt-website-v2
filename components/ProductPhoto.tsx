'use client';

import { useState } from 'react';
import Image, { type ImageProps } from 'next/image';

/** Shown when a product has no photo, or its photo cannot be loaded. */
export function NoPhoto({ small = false, onDark = false }: { small?: boolean; onDark?: boolean }) {
  return (
    <span className={`flex h-full w-full flex-col items-center justify-center gap-1.5 rounded-[inherit] ${onDark ? 'text-white' : 'bg-surface-alt text-ink-muted'}`} data-testid="no-photo">
      <svg className={small ? 'h-6 w-6' : 'h-9 w-9'} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="m21 16-5-5-8.5 9" />
      </svg>
      {!small && <span className="text-[12px] leading-none">No photo</span>}
    </span>
  );
}

/** A product photo that turns into a neutral placeholder instead of a broken picture. */
export function ProductPhoto({ small, onDark, src, alt, ...rest }: ImageProps & { src: string; small?: boolean; onDark?: boolean }) {
  const [failed, setFailed] = useState('');
  if (!src || failed === src) return <NoPhoto small={small} onDark={onDark} />;
  return <Image {...rest} src={src} alt={alt} onError={() => setFailed(src)} />;
}
