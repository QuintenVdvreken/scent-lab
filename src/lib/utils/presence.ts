'use client';

import { useEffect, useRef, useState } from 'react';

export interface Presence<T> {
  item: T;
  key: string;
  leaving: boolean;
}

/**
 * Houdt verwijderde items nog even in de lijst (met `leaving: true`), zodat ze rustig
 * kunnen uitfaden in plaats van weg te springen. Nieuwe items krijgen gewoon hun plek.
 */
export function usePresence<T>(items: T[], keyOf: (item: T) => string, duration = 180): Presence<T>[] {
  const [rendered, setRendered] = useState<Presence<T>[]>(() => items.map((item) => ({ item, key: keyOf(item), leaving: false })));
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const nextKeys = new Set(items.map(keyOf));
    setRendered((previous) => {
      const merged: Presence<T>[] = items.map((item) => ({ item, key: keyOf(item), leaving: false }));
      previous.forEach((entry, index) => {
        if (nextKeys.has(entry.key)) return;
        /* Een verdwenen item blijft staan na zijn vorige buur, zodat er niets verspringt. */
        const before = previous.slice(0, index).reverse().find((candidate) => nextKeys.has(candidate.key));
        const at = before ? merged.findIndex((candidate) => candidate.key === before.key) + 1 : 0;
        merged.splice(at, 0, { ...entry, leaving: true });
      });
      return merged;
    });
    for (const [key, timer] of timers.current) {
      if (nextKeys.has(key)) {
        clearTimeout(timer);
        timers.current.delete(key);
      }
    }
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    for (const entry of rendered) {
      if (!entry.leaving || timers.current.has(entry.key)) continue;
      timers.current.set(
        entry.key,
        setTimeout(() => {
          timers.current.delete(entry.key);
          setRendered((list) => list.filter((candidate) => !(candidate.key === entry.key && candidate.leaving)));
        }, duration),
      );
    }
  }, [rendered, duration]);

  useEffect(() => () => timers.current.forEach((timer) => clearTimeout(timer)), []);

  return rendered;
}
