import type { IdeaPrefs } from '@/lib/batches/calc';

/*
 * Accountvoorkeuren die in profiles.layout.prefs leven: een nieuwe voorkeur kost zo geen migratie.
 * Elke waarde heeft een veilige standaard, zodat een leeg of oud profiel gewoon werkt.
 */

export const ACCENTS = ['blue', 'violet', 'rose', 'amber', 'green', 'graphite'] as const;
export type Accent = (typeof ACCENTS)[number];

export const DENSITIES = ['comfortable', 'compact'] as const;
export type Density = (typeof DENSITIES)[number];

export const START_PAGES = {
  dashboard: '/app',
  atelier: '/app/atelier',
  batches: '/app/batches',
  materials: '/app/materials',
} as const;
export type StartPage = keyof typeof START_PAGES;

export interface AccountPrefs {
  accent: Accent;
  density: Density;
  startPage: StartPage;
  /** Mijlpalen, badges en het kleine feestje bij een gehaalde stap. */
  playful: boolean;
  defaultTargetG: number | null;
  defaultBottleMl: number | null;
  defaultMaturationDays: number | null;
  tolerancePct: number | null;
}

export const DEFAULT_PREFS: AccountPrefs = {
  accent: 'blue',
  density: 'comfortable',
  startPage: 'dashboard',
  playful: true,
  defaultTargetG: null,
  defaultBottleMl: null,
  defaultMaturationDays: null,
  tolerancePct: null,
};

export const isAccent = (v: unknown): v is Accent => typeof v === 'string' && (ACCENTS as readonly string[]).includes(v);
export const isDensity = (v: unknown): v is Density => typeof v === 'string' && (DENSITIES as readonly string[]).includes(v);
export const isStartPage = (v: unknown): v is StartPage => typeof v === 'string' && v in START_PAGES;

/** Bereiken: dezelfde grenzen als de instellingen per idee. */
export const PREF_RANGES = {
  defaultTargetG: [0.5, 1_000_000],
  defaultBottleMl: [0.5, 10_000],
  defaultMaturationDays: [1, 365],
  tolerancePct: [0.1, 25],
} as const;

const num = (v: unknown, [min, max]: readonly [number, number]): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v.replace(',', '.')) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 100) / 100;
};

export function parseAccountPrefs(layout: unknown): AccountPrefs {
  const raw = layout && typeof layout === 'object' ? (layout as Record<string, unknown>).prefs : null;
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREFS };
  const p = raw as Record<string, unknown>;
  return {
    accent: isAccent(p.accent) ? p.accent : DEFAULT_PREFS.accent,
    density: isDensity(p.density) ? p.density : DEFAULT_PREFS.density,
    startPage: isStartPage(p.startPage) ? p.startPage : DEFAULT_PREFS.startPage,
    playful: p.playful !== false,
    defaultTargetG: num(p.defaultTargetG, PREF_RANGES.defaultTargetG),
    defaultBottleMl: num(p.defaultBottleMl, PREF_RANGES.defaultBottleMl),
    defaultMaturationDays: num(p.defaultMaturationDays, PREF_RANGES.defaultMaturationDays),
    tolerancePct: num(p.tolerancePct, PREF_RANGES.tolerancePct),
  };
}

/** Leest voorkeuren uit een formulier: ongeldige of lege getallen vallen terug op "geen standaard". */
export function prefsFromForm(fd: FormData): AccountPrefs {
  const get = (key: string) => fd.get(key);
  return {
    accent: isAccent(get('accent')) ? (get('accent') as Accent) : DEFAULT_PREFS.accent,
    density: isDensity(get('density')) ? (get('density') as Density) : DEFAULT_PREFS.density,
    startPage: isStartPage(get('start_page')) ? (get('start_page') as StartPage) : DEFAULT_PREFS.startPage,
    playful: get('playful') === 'on',
    defaultTargetG: num(get('default_target_g'), PREF_RANGES.defaultTargetG),
    defaultBottleMl: num(get('default_bottle_ml'), PREF_RANGES.defaultBottleMl),
    defaultMaturationDays: num(get('default_maturation_days'), PREF_RANGES.defaultMaturationDays),
    tolerancePct: num(get('tolerance_pct'), PREF_RANGES.tolerancePct),
  };
}

/** Wat per idee is ingesteld wint; daarna je accountstandaard. */
export function withAccountDefaults(idea: IdeaPrefs, account: AccountPrefs): IdeaPrefs {
  return {
    ...idea,
    defaultTargetG: idea.defaultTargetG ?? account.defaultTargetG,
    defaultBottleMl: idea.defaultBottleMl ?? account.defaultBottleMl,
    defaultMaturationDays: idea.defaultMaturationDays ?? account.defaultMaturationDays,
    tolerancePct: idea.tolerancePct ?? account.tolerancePct,
  };
}
