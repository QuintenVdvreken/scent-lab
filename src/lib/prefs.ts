import type { IdeaPrefs } from '@/lib/batches/calc';
import type { Fmt } from '@/lib/utils/format';

/*
 * Accountvoorkeuren die in profiles.layout.prefs leven: een nieuwe voorkeur kost zo geen migratie.
 * Elke waarde heeft een veilige standaard, zodat een leeg of oud profiel gewoon werkt.
 */

export const ACCENTS = ['blue', 'violet', 'rose', 'amber', 'green', 'graphite'] as const;
export type Accent = (typeof ACCENTS)[number];

export const DENSITIES = ['comfortable', 'compact'] as const;
export type Density = (typeof DENSITIES)[number];

/** Uitstraling: het rustige werkschrift (classic) of doorschijnend glas over een zachte kleurgloed (liquid). */
export const LOOKS = ['classic', 'liquid'] as const;
export type Look = (typeof LOOKS)[number];

/** Glassterkte bij Liquid glass, 0 (bijna dekkend) tot 100 (zo doorschijnend als het leesbaar blijft). */
export const GLASS_RANGE = [0, 100] as const;
export const DEFAULT_GLASS = 65;
/** Een geldige glassterkte (geheel getal 0–100), anders de standaard. Leest ook tekst uit een cookie of formulier. */
export function parseGlass(v: unknown): number {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) return DEFAULT_GLASS;
  return Math.round(Math.min(GLASS_RANGE[1], Math.max(GLASS_RANGE[0], n)));
}

export const START_PAGES = {
  dashboard: '/app',
  atelier: '/app/atelier',
  batches: '/app/batches',
  materials: '/app/materials',
} as const;
export type StartPage = keyof typeof START_PAGES;

export const LUMEN_LENGTHS = ['short', 'detailed'] as const;
export const LUMEN_STYLES = ['technical', 'balanced', 'evocative'] as const;
export const LUMEN_INITIATIVES = ['quiet', 'normal', 'active'] as const;
export type LumenLength = (typeof LUMEN_LENGTHS)[number];
export type LumenStyle = (typeof LUMEN_STYLES)[number];
export type LumenInitiative = (typeof LUMEN_INITIATIVES)[number];

export interface LumenPrefs {
  length: LumenLength;
  style: LumenStyle;
  /** Hoe vaak Lumen zelf iets voorstelt: stil, af en toe of actief. */
  initiative: LumenInitiative;
}

export interface NotifyPrefs {
  /** Batch klaar om te filteren (of bijna). */
  mature: boolean;
  /** Grondstof op, bijna op of te kort voor gepland werk. */
  stock: boolean;
  /** Hoeveel dagen vooraf je een seintje krijgt over rijping. */
  soonDays: number;
  /** Elke ochtend een e-mail met wat nieuw is. */
  email: boolean;
  /** Ruikschema: dag 1, dag 7 en einde rijping. */
  smell: boolean; // WP-F
}

/** Een eigen concentratieknop in The Lab, bv. „EDP” op 18%. */
export interface ConcPreset {
  label: string;
  pct: number;
}

export const DEFAULT_CONCENTRATIONS: readonly ConcPreset[] = [
  { label: 'EDT', pct: 10 },
  { label: 'EDP', pct: 18 },
  { label: 'Extrait', pct: 25 },
];
export const MAX_CONCENTRATIONS = 6;
export const CONC_RANGE = [0.5, 100] as const;

export interface AccountPrefs {
  accent: Accent;
  density: Density;
  look: Look;
  /** Glassterkte in procent; geldt alleen bij Liquid glass. */
  glass: number;
  startPage: StartPage;
  /** Mijlpalen, badges en het kleine feestje bij een gehaalde stap. */
  playful: boolean;
  defaultTargetG: number | null;
  defaultBottleMl: number | null;
  defaultMaturationDays: number | null;
  tolerancePct: number | null;
  /** De concentratieknoppen in The Lab, van zwak naar sterk. */
  concentrations: ConcPreset[];
  lumen: LumenPrefs;
  notify: NotifyPrefs;
}

export const DEFAULT_PREFS: AccountPrefs = {
  accent: 'blue',
  density: 'comfortable',
  look: 'classic',
  glass: DEFAULT_GLASS,
  startPage: 'dashboard',
  playful: false,
  defaultTargetG: null,
  defaultBottleMl: null,
  defaultMaturationDays: null,
  tolerancePct: null,
  concentrations: DEFAULT_CONCENTRATIONS.map((c) => ({ ...c })),
  lumen: { length: 'short', style: 'balanced', initiative: 'normal' },
  notify: { mature: true, stock: true, soonDays: 3, email: false, smell: true }, // WP-F: smell
};

const pick = <T extends string>(list: readonly T[], v: unknown, fallback: T): T =>
  typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback;

const soon = (v: unknown) => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 14 ? n : DEFAULT_PREFS.notify.soonDays;
};

function parseLumen(raw: unknown): LumenPrefs {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_PREFS.lumen;
  return {
    length: pick(LUMEN_LENGTHS, r.length, d.length),
    style: pick(LUMEN_STYLES, r.style, d.style),
    initiative: pick(LUMEN_INITIATIVES, r.initiative, d.initiative),
  };
}

function parseNotify(raw: unknown): NotifyPrefs {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return { mature: r.mature !== false, stock: r.stock !== false, soonDays: soon(r.soonDays), email: r.email === true, smell: r.smell !== false }; // WP-F: smell
}

export const isAccent = (v: unknown): v is Accent => typeof v === 'string' && (ACCENTS as readonly string[]).includes(v);
export const isDensity = (v: unknown): v is Density => typeof v === 'string' && (DENSITIES as readonly string[]).includes(v);
export const isLook = (v: unknown): v is Look => typeof v === 'string' && (LOOKS as readonly string[]).includes(v);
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

/**
 * Eigen concentraties: naam (mag leeg) en een percentage tussen 0,5 en 100.
 * Ongeldige rijen vallen weg, dubbele percentages tellen één keer en de lijst staat van zwak naar sterk.
 * Blijft er niets over, dan gelden EDT, EDP en Extrait.
 */
export function parseConcentrations(raw: unknown): ConcPreset[] {
  const out: ConcPreset[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const pct = num(r.pct, CONC_RANGE);
      if (pct == null || out.some((c) => c.pct === pct)) continue;
      const label = typeof r.label === 'string' ? r.label.replace(/\s+/g, ' ').trim().slice(0, 16) : '';
      out.push({ label, pct });
      if (out.length >= MAX_CONCENTRATIONS) break;
    }
  }
  if (!out.length) return DEFAULT_CONCENTRATIONS.map((c) => ({ ...c }));
  return out.sort((a, b) => a.pct - b.pct);
}

/** Hoe een concentratieknop heet: „EDP 18%”, of „12%” zonder naam. Het getal volgt de taal van `f` (22.5% / 22,5%). */
export const concLabel = (c: ConcPreset, f: Fmt) => `${c.label ? `${c.label} ` : ''}${f.pct(c.pct)}`;

export function parseAccountPrefs(layout: unknown): AccountPrefs {
  const raw = layout && typeof layout === 'object' ? (layout as Record<string, unknown>).prefs : null;
  if (!raw || typeof raw !== 'object')
    return { ...DEFAULT_PREFS, concentrations: parseConcentrations(null), lumen: { ...DEFAULT_PREFS.lumen }, notify: { ...DEFAULT_PREFS.notify } };
  const p = raw as Record<string, unknown>;
  return {
    accent: isAccent(p.accent) ? p.accent : DEFAULT_PREFS.accent,
    density: isDensity(p.density) ? p.density : DEFAULT_PREFS.density,
    look: isLook(p.look) ? p.look : DEFAULT_PREFS.look,
    glass: parseGlass(p.glass),
    startPage: isStartPage(p.startPage) ? p.startPage : DEFAULT_PREFS.startPage,
    playful: p.playful === true,
    defaultTargetG: num(p.defaultTargetG, PREF_RANGES.defaultTargetG),
    defaultBottleMl: num(p.defaultBottleMl, PREF_RANGES.defaultBottleMl),
    defaultMaturationDays: num(p.defaultMaturationDays, PREF_RANGES.defaultMaturationDays),
    tolerancePct: num(p.tolerancePct, PREF_RANGES.tolerancePct),
    concentrations: parseConcentrations(p.concentrations),
    lumen: parseLumen(p.lumen),
    notify: parseNotify(p.notify),
  };
}

/** Leest voorkeuren uit een formulier: ongeldige of lege getallen vallen terug op "geen standaard". */
export function prefsFromForm(fd: FormData): AccountPrefs {
  const get = (key: string) => fd.get(key);
  return {
    accent: isAccent(get('accent')) ? (get('accent') as Accent) : DEFAULT_PREFS.accent,
    density: isDensity(get('density')) ? (get('density') as Density) : DEFAULT_PREFS.density,
    look: isLook(get('look')) ? (get('look') as Look) : DEFAULT_PREFS.look,
    glass: parseGlass(get('glass')),
    startPage: isStartPage(get('start_page')) ? (get('start_page') as StartPage) : DEFAULT_PREFS.startPage,
    playful: get('playful') === 'on',
    defaultTargetG: num(get('default_target_g'), PREF_RANGES.defaultTargetG),
    defaultBottleMl: num(get('default_bottle_ml'), PREF_RANGES.defaultBottleMl),
    defaultMaturationDays: num(get('default_maturation_days'), PREF_RANGES.defaultMaturationDays),
    tolerancePct: num(get('tolerance_pct'), PREF_RANGES.tolerancePct),
    concentrations: parseConcentrations(
      Array.from({ length: MAX_CONCENTRATIONS }, (_, i) => ({ label: get(`conc_${i}_label`), pct: get(`conc_${i}_pct`) })),
    ),
    lumen: parseLumen({ length: get('lumen_length'), style: get('lumen_style'), initiative: get('lumen_initiative') }),
    notify: {
      mature: get('notify_mature') === 'on',
      stock: get('notify_stock') === 'on',
      soonDays: soon(get('notify_soon_days')),
      email: get('notify_email') === 'on',
      smell: get('notify_smell') === 'on', // WP-F
    },
  };
}

/**
 * Hoe Lumen schrijft, als regel achter elke systeeminstructie. De JSON-vorm van een taak blijft altijd gelden.
 */
export function lumenStyleRule(lumen: LumenPrefs): string {
  const parts: string[] = [];
  parts.push(
    lumen.length === 'short'
      ? 'Stijl: houd "say" kort (hoogstens twee zinnen) en uitleg beknopt.'
      : 'Stijl: je mag uitgebreider antwoorden; leg in "say" en de uitleg je redenering in een paar zinnen uit.',
  );
  if (lumen.style === 'technical')
    parts.push('Toon: technisch en precies. Noem doseringen, percentages, verdunningen, IFRA en molecuulnamen waar dat helpt; geen beeldspraak.');
  else if (lumen.style === 'evocative')
    parts.push('Toon: beeldend en zintuiglijk. Beschrijf hoe iets ruikt en voelt met beelden en associaties; houd cijfers beperkt tot wat nodig is.');
  else parts.push('Toon: een balans tussen beeldende omschrijving en technische precisie.');
  if (lumen.initiative === 'quiet') parts.push('Initiatief: beantwoord enkel wat gevraagd is; doe geen ongevraagde voorstellen.');
  else if (lumen.initiative === 'active')
    parts.push('Initiatief: sluit "say" af met één concreet, ongevraagd voorstel voor een volgende stap of een idee om te proberen.');
  return parts.join('\n');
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
