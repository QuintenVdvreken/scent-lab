'use client';

import { useEffect, useState } from 'react';

/** Hoogte van het Lumen-paneel: op een computer in px (320 tot het hele scherm), op een telefoon 60 of 92 %. */
const KEY = 'scent:lumen-h';
const PHONE_KEY = 'scent:lumen-h-phone';
const MIN = 320;
const DEFAULT = 560;
const STOPS = [0.6, 0.92] as const;

const read = (key: string) => {
  try {
    return Number(window.localStorage.getItem(key)) || null;
  } catch {
    return null;
  }
};
const write = (key: string, value: number) => {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    /* privémodus: dan onthouden we het niet */
  }
};

export function useLumenHeight(phone: boolean) {
  const [wanted, setWanted] = useState<number | null>(null);
  const [screen, setScreen] = useState(800);

  useEffect(() => {
    const measure = () => setScreen(window.innerHeight);
    measure();
    setWanted(read(phone ? PHONE_KEY : KEY));
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [phone]);

  const min = phone ? Math.round(screen * STOPS[0]) : Math.min(MIN, screen - 40);
  const max = phone ? Math.round(screen * STOPS[1]) : screen - 40;
  const clamp = (h: number) => Math.round(Math.min(max, Math.max(min, h)));
  const height = clamp(phone ? (wanted ?? STOPS[0]) * screen : (wanted ?? DEFAULT));

  /** Tijdens het slepen alleen tonen; `done` klikt op een telefoon vast op een stand en bewaart. */
  const resize = (h: number, done = true) => {
    const next = clamp(h);
    if (!phone) {
      setWanted(next);
      if (done) write(KEY, next);
      return;
    }
    const stop = next > (min + max) / 2 ? STOPS[1] : STOPS[0];
    setWanted(done ? stop : next / screen);
    if (done) write(PHONE_KEY, stop);
  };

  return { height, min, max, full: height >= max, resize, toggle: () => resize(height >= max ? (phone ? min : DEFAULT) : max) };
}
