import { useSyncExternalStore } from 'react';

/** Shared by the New Year strip and the search box: one pause button stops both. */
interface MovingText {
  /** Hot Selling names, given by the home page. Empty until then: the search box shows its normal text. */
  names: string[];
  paused: boolean;
}
const NONE: MovingText = { names: [], paused: false };
let state = NONE;
const listeners = new Set<() => void>();

export function setMovingText(change: Partial<MovingText>) {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const useMovingText = () => useSyncExternalStore(subscribe, () => state, () => NONE);

export const prefersLessMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
