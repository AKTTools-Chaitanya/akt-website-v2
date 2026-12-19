import { beforeEach, describe, expect, it } from 'vitest';
import { getRecentSearches, pushRecentSearch, removeRecentSearch, clearRecentSearches } from '../recent-searches';

beforeEach(() => {
  try { localStorage.clear(); } catch { /* */ }
});

describe('recent-searches (per-device history)', () => {
  it('starts empty and records most-recent-first', () => {
    expect(getRecentSearches()).toEqual([]);
    pushRecentSearch('microscope');
    pushRecentSearch('oca glass');
    expect(getRecentSearches()).toEqual(['oca glass', 'microscope']);
  });

  it('de-dupes case-insensitively and promotes the repeated term to the front', () => {
    pushRecentSearch('Microscope');
    pushRecentSearch('Soldering');
    pushRecentSearch('microscope'); // same term, different case → one entry, moved to front
    expect(getRecentSearches()).toEqual(['microscope', 'Soldering']);
  });

  it('caps the history at 8 (drops the oldest)', () => {
    for (let i = 1; i <= 10; i++) pushRecentSearch(`term ${i}`);
    const list = getRecentSearches();
    expect(list).toHaveLength(8);
    expect(list[0]).toBe('term 10'); // newest first
    expect(list).not.toContain('term 1'); // oldest two dropped
    expect(list).not.toContain('term 2');
  });

  it('ignores blank/whitespace terms', () => {
    pushRecentSearch('   ');
    pushRecentSearch('');
    expect(getRecentSearches()).toEqual([]);
  });

  it('removes one term case-insensitively and returns the new list', () => {
    pushRecentSearch('a'); pushRecentSearch('b'); pushRecentSearch('c');
    const after = removeRecentSearch('B');
    expect(after).toEqual(['c', 'a']);
    expect(getRecentSearches()).toEqual(['c', 'a']);
  });

  it('clears all history', () => {
    pushRecentSearch('x'); pushRecentSearch('y');
    clearRecentSearches();
    expect(getRecentSearches()).toEqual([]);
  });

  it('tolerates a corrupt stored value (returns empty, never throws)', () => {
    localStorage.setItem('akt_recent_searches', '{not json');
    expect(getRecentSearches()).toEqual([]);
  });
});
