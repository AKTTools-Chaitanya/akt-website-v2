import { beforeEach, describe, expect, it } from 'vitest';
import {
  EMAIL_GATE_KEY, EMAIL_GATE_RESUMABLE_MS,
  emailGateResumable, encodeEmailGate, parseEmailGate,
  rememberEmailGate, readResumableEmailGate, clearEmailGate,
} from '../email-gate';

type Store = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };
function fakeStore(): Store & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => { map.set(k, v); },
    removeItem: (k) => { map.delete(k); },
  };
}
const PHONE = '9000000104';

describe('emailGateResumable (pure window check)', () => {
  it('true at save time and just before the window closes', () => {
    expect(emailGateResumable({ phone: PHONE, at: 1000 }, 1000)).toBe(true);
    expect(emailGateResumable({ phone: PHONE, at: 1000 }, 1000 + EMAIL_GATE_RESUMABLE_MS - 1)).toBe(true);
  });
  it('false at/after the window, for a negative age, a bad phone, or null', () => {
    expect(emailGateResumable({ phone: PHONE, at: 1000 }, 1000 + EMAIL_GATE_RESUMABLE_MS)).toBe(false);
    expect(emailGateResumable({ phone: PHONE, at: 1000 }, 500)).toBe(false); // clock skew
    expect(emailGateResumable({ phone: '123', at: 1000 }, 1000)).toBe(false);
    expect(emailGateResumable(null, 1000)).toBe(false);
  });
});

describe('encode / parse', () => {
  it('round-trips a valid gate', () => {
    expect(parseEmailGate(encodeEmailGate(PHONE, 42))).toEqual({ phone: PHONE, at: 42 });
  });
  it('rejects malformed, non-10-digit, or junk payloads', () => {
    expect(parseEmailGate(null)).toBeNull();
    expect(parseEmailGate('not json')).toBeNull();
    expect(parseEmailGate(JSON.stringify({ phone: '12345', at: 1 }))).toBeNull();
    expect(parseEmailGate(JSON.stringify({ phone: PHONE, at: 'x' }))).toBeNull();
  });
});

describe('remember / read / clear (injected store + clock)', () => {
  let store: ReturnType<typeof fakeStore>;
  beforeEach(() => { store = fakeStore(); });

  it('remembers a gate and resumes within the window', () => {
    rememberEmailGate(PHONE, 1000, store);
    expect(readResumableEmailGate(1000 + 1000, store)).toEqual({ phone: PHONE, at: 1000 });
  });

  it('a lapsed gate reads null AND is pruned from storage (never resurfaces)', () => {
    rememberEmailGate(PHONE, 1000, store);
    expect(readResumableEmailGate(1000 + EMAIL_GATE_RESUMABLE_MS, store)).toBeNull();
    expect(store.map.has(EMAIL_GATE_KEY)).toBe(false);
  });

  it('clearEmailGate removes it (completed sign-in / changed number)', () => {
    rememberEmailGate(PHONE, 1000, store);
    clearEmailGate(store);
    expect(readResumableEmailGate(1000, store)).toBeNull();
  });

  it('no gate → null', () => {
    expect(readResumableEmailGate(1000, store)).toBeNull();
  });
});
