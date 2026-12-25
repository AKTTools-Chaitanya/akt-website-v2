'use client';

import { useEffect, useRef } from 'react';

/**
 * Very light falling snow (seasonal, see lib/theme). Decoration only: it never takes a tap, sits
 * BEHIND the page content (`page`) or inside the hero (`hero`), stops while the tab is hidden, and
 * does not run for people who prefer reduced motion.
 */
export function SnowFall({ variant }: { variant: 'page' | 'hero' }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const color = variant === 'hero' ? '#FFFFFF' : '#A9C0D3';
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    let flakes: { x: number; y: number; r: number; v: number; p: number; s: number; a: number }[] = [];

    const size = () => {
      const nw = canvas.clientWidth;
      const nh = canvas.clientHeight;
      if (nw === w && nh === h) return;
      // A phone's address bar changes the height constantly; keep the flakes unless the width changed.
      const reseed = nw !== w || !flakes.length;
      w = nw;
      h = nh;
      const d = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = w * d;
      canvas.height = h * d;
      g.setTransform(d, 0, 0, d, 0, 0);
      if (!reseed) return;
      flakes = Array.from({ length: Math.round((w * h) / (w > 700 ? 15000 : 13000)) }, () => {
        const z = Math.random();
        return { x: Math.random() * w, y: Math.random() * h, r: 1 + z * 2.1, v: 10 + z * 17, p: Math.random() * 6.3, s: 4 + z * 9, a: (0.4 + z * 0.45) * (variant === 'hero' ? 1 : 0.8) };
      });
    };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      if (t - last < 32) return; // ~30fps is plenty for slow snow, and half the work
      const dt = last ? Math.min(0.06, (t - last) / 1000) : 0;
      last = t;
      size();
      g.clearRect(0, 0, w, h);
      g.fillStyle = color;
      for (const f of flakes) {
        f.y += f.v * dt;
        f.p += dt * 0.55;
        if (f.y > h + 6) {
          f.y = -6;
          f.x = Math.random() * w;
        }
        g.globalAlpha = f.a;
        g.beginPath();
        g.arc(f.x + Math.sin(f.p) * f.s, f.y, f.r, 0, 6.3);
        g.fill();
      }
    };

    const sync = () => {
      cancelAnimationFrame(raf);
      last = 0;
      if (reduced.matches) g.clearRect(0, 0, w, h);
      else if (!document.hidden) raf = requestAnimationFrame(frame);
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    reduced.addEventListener?.('change', sync);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', sync);
      reduced.removeEventListener?.('change', sync);
    };
  }, [variant]);

  return <canvas ref={ref} aria-hidden="true" className={variant === 'hero' ? 'snowfall-hero' : 'snowfall-page'} />;
}
