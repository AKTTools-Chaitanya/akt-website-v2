import type { Config } from 'tailwindcss';

/**
 * AKTTOOLS V2 design tokens. This is the single source of truth for the premium look —
 * it will later become the design reference for the app redesign too. Tune the brand
 * palette here; every component reads from these tokens (no hard-coded colors in components).
 */
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // AKT Red — mirrors the New App design tokens (src/design-system/tokens). Mark, one word,
        // CTA, selected tab, badges, savings — never navigation links (those are ink).
        brand: {
          DEFAULT: '#E3170D', // color.primary
          50: '#FDECEA', // color.primarySoft — the one tinted surface (hero) + soft add
          100: '#F3A39E', // color.primaryDisabled
          400: '#ED6D67', // color.primaryOutline — resting outline of a primary control
          600: '#E3170D',
          700: '#C21309', // color.primaryPressed
          900: '#7A0018',
        },
        ink: {
          DEFAULT: '#111111', // color.text
          soft: '#5B5B5B', // color.textSecondary
          muted: '#8A8F98', // color.textMuted
        },
        surface: {
          DEFAULT: '#FFFFFF', // color.bg — white page ground
          alt: '#F5F2EF', // color.surface — warm plate under controls/tiles
          strong: '#ECE7E2', // color.surfaceStrong
          border: '#EDE7E2', // color.border — hairline around plates
        },
        // Cool plate of the New Year strip and the app card.
        frost: { DEFAULT: '#F3F8FC', border: '#D9E6F0', ink: '#4E5B66' },
        danger: '#E3170D', // color.danger
        // The New App DOES use green for success/stock (color.success / successBg).
        success: {
          DEFAULT: '#15803D',
          soft: '#DCFCE7',
        },
        // Signal amber — low-stock / dispatch urgency (color.warning / warningBg).
        signal: {
          DEFAULT: '#B45309', // color.warning
          ink: '#1a1205',
          soft: '#FEF3C7', // color.warningBg
        },
      },
      fontFamily: {
        // Lato — the New App's typeface (src/design-system/tokens: Lato 400/700/900). Loaded via next/font.
        sans: ['var(--font-sans)', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['var(--font-sans)', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'SF Mono', 'Menlo', 'monospace'],
      },
      fontSize: {
        // Mirrors the New App type scale (type.eyebrow 11/14, type.display 32/36).
        eyebrow: ['0.6875rem', { lineHeight: '0.875rem', letterSpacing: '0.11em' }],
        display: ['clamp(1.75rem, 4vw, 2rem)', { lineHeight: '1.08', letterSpacing: '-0.019em' }],
      },
      borderRadius: {
        // New App radius scale: sm 8, md 12, lg 16, xl 20.
        card: '20px', // radius.xl — the product card / editorial block
      },
      boxShadow: {
        // The New App has ONE elevation (elevation.pinned): only the pinned search floats. Cards are
        // flat (hairline borders carry them). Kept for the pinned search block only.
        pinned: '0 4px 12px rgba(42,26,20,0.07)',
        // `card` / `hover` were referenced across 9+ components but never defined (Tailwind silently
        // dropped them, so elevation + hover-lift rendered flat — G3.1 D-01b). Defined here with the
        // same warm ink tint as `pinned`, kept subtle so cards stay hairline-led, not shadow-heavy.
        card: '0 1px 3px rgba(42,26,20,0.06), 0 1px 2px rgba(42,26,20,0.04)',
        frost: '0 0 0 1px #D9E6F0, 0 3px 8px rgba(38,70,100,0.10)',
        hover: '0 6px 18px rgba(42,26,20,0.10)',
      },
      maxWidth: {
        container: '1280px',
      },
    },
  },
  plugins: [],
};

export default config;
