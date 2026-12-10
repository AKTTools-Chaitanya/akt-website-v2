// jsdom-project setup (loaded only by the `dom` vitest project — see vitest.workspace.ts).
// Adds Testing-Library's DOM matchers (toBeInTheDocument, toHaveTextContent, …) and unmounts React
// trees after every test so component tests stay isolated.
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom has no layout engine; stub the APIs components commonly call so a render never throws.
if (typeof window !== 'undefined') {
  window.scrollTo = window.scrollTo ?? (() => {});
  if (!window.matchMedia) {
    window.matchMedia = (query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList;
  }
  if (!('ResizeObserver' in window)) {
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  }
}

afterEach(() => cleanup());
