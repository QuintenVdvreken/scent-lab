/** Neustraining: welke flesjes komen aan de beurt, en hoe stel je de vraag? */
import type { Level } from '@/lib/experience';

export type TrainMode = 'family' | 'name' | 'free';

export interface TrainMaterial {
  id: string;
  name: string;
  family: string | null;
  code: string;
}
export interface TrainAnswer {
  material_id: string;
  correct: boolean;
  created_at: string;
}

/** Wie net begint, leert eerst families herkennen; daarna namen; ervaren neuzen typen zelf. */
export function modeForLevel(level: Level | null | undefined): TrainMode {
  if (level === 'advanced' || level === 'pro') return 'name';
  return 'family';
}

/** Zonder verwarrende tekens (O/0, I/1): een letter en een cijfer, bv. K7. */
const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
const DIGITS = '23456789';
export function nextCodes(taken: Iterable<string>, count: number, rand: () => number = Math.random): string[] {
  const used = new Set(taken);
  const out: string[] = [];
  let guard = 0;
  while (out.length < count && guard++ < 10000) {
    const code = LETTERS[Math.floor(rand() * LETTERS.length)] + DIGITS[Math.floor(rand() * DIGITS.length)] + (used.size > 150 ? DIGITS[Math.floor(rand() * DIGITS.length)] : '');
    if (used.has(code)) continue;
    used.add(code);
    out.push(code);
  }
  return out;
}

/**
 * Gewicht per flesje, als eenvoudige spreiding in de tijd: nooit geoefend of recent fout komt vaker,
 * wat je een paar keer goed had zakt weg, en wat je net deed wacht even.
 */
export function weightFor(id: string, answers: TrainAnswer[], now = Date.now()): number {
  const mine = answers.filter((a) => a.material_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (!mine.length) return 3;
  const recent = mine.slice(0, 3);
  const wrong = recent.filter((a) => !a.correct).length;
  let streak = 0;
  for (const a of mine) {
    if (!a.correct) break;
    streak++;
  }
  const hours = (now - new Date(mine[0].created_at).getTime()) / 36e5;
  const rest = hours < 1 ? 0.15 : hours < 24 ? 0.6 : 1;
  return Math.max(0.2, (1 + wrong * 2.5) / (1 + streak * 0.7)) * rest;
}

/** Kies `count` verschillende flesjes, gewogen. */
export function pickRound(materials: TrainMaterial[], answers: TrainAnswer[], count: number, rand: () => number = Math.random, now = Date.now()): TrainMaterial[] {
  const pool = materials.map((m) => ({ m, w: weightFor(m.id, answers, now) }));
  const out: TrainMaterial[] = [];
  while (out.length < count && pool.length) {
    const total = pool.reduce((s, p) => s + p.w, 0);
    let r = rand() * total;
    let index = 0;
    for (; index < pool.length - 1; index++) {
      r -= pool[index].w;
      if (r <= 0) break;
    }
    out.push(pool[index].m);
    pool.splice(index, 1);
  }
  return out;
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Vier keuzes met het goede antwoord ertussen; bij namen liefst uit dezelfde familie (moeilijker, leerzamer). */
export function choicesFor(target: TrainMaterial, all: TrainMaterial[], mode: 'family' | 'name', rand: () => number = Math.random): string[] {
  const shuffle = <T,>(list: T[]) => {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  if (mode === 'family') {
    const right = target.family ?? '';
    const others = shuffle([...new Set(all.map((m) => m.family).filter((f): f is string => Boolean(f) && f !== right))]).slice(0, 3);
    return shuffle([right, ...others]);
  }
  const same = shuffle(all.filter((m) => m.id !== target.id && m.family && m.family === target.family)).map((m) => m.name);
  const rest = shuffle(all.filter((m) => m.id !== target.id && m.family !== target.family)).map((m) => m.name);
  return shuffle([target.name, ...[...same.slice(0, 2), ...rest].slice(0, 3)]);
}

/** Is een getypt antwoord goed genoeg? Hoofdletters, accenten en tekens tellen niet; een deel van de naam mag. */
export function isRight(answer: string, target: TrainMaterial, mode: TrainMode): boolean {
  const a = norm(answer);
  if (!a) return false;
  if (mode === 'family') return a === norm(target.family ?? '');
  const name = norm(target.name);
  return a === name || (a.length >= Math.max(4, name.length * 0.6) && (name.startsWith(a) || name.includes(a)));
}

/** Score per familie over je antwoorden, voor “waar ben je sterk in?”. */
export function familyScores(materials: TrainMaterial[], answers: TrainAnswer[]): { family: string; right: number; total: number }[] {
  const fam = new Map(materials.map((m) => [m.id, m.family ?? '—']));
  const out = new Map<string, { right: number; total: number }>();
  for (const a of answers) {
    const f = fam.get(a.material_id);
    if (!f) continue;
    const cur = out.get(f) ?? { right: 0, total: 0 };
    cur.total++;
    if (a.correct) cur.right++;
    out.set(f, cur);
  }
  return [...out].map(([family, v]) => ({ family, ...v })).sort((a, b) => b.total - a.total);
}
