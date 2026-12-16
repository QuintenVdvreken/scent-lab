import { LABEL_MM, QR_MIN_MM, clampMm, layoutLabel } from '@/lib/batches/labelLayout';

/*
 * Een etiketontwerp dat je zelf schikt: losse onderdelen met een plaats in millimeter.
 * Tekst kan velden bevatten zoals {name}; die vullen we per batch in, zodat één ontwerp voor elke batch werkt.
 */

export type LabelTheme = 'paper' | 'kraft' | 'dark';
export type LabelFont = 'sans' | 'serif' | 'mono';
export type LabelTone = 'ink' | 'muted';
export type LabelAlign = 'start' | 'middle' | 'end';

interface Base {
  id: string;
  x: number;
  y: number;
  hidden?: boolean;
}
export interface TextEl extends Base {
  kind: 'text';
  /** Tekst met velden, bv. „{name}” of „Batch {code}”. Een nieuwe regel mag. */
  text: string;
  /** Korpsgrootte in mm. */
  size: number;
  weight: 400 | 600 | 700;
  font: LabelFont;
  tone: LabelTone;
  align: LabelAlign;
  caps: boolean;
  /** Letterspatiëring als deel van de korpsgrootte. */
  track: number;
}
export interface QrEl extends Base {
  kind: 'qr';
  size: number;
}
export interface LogoEl extends Base {
  kind: 'logo';
  w: number;
  h: number;
}
export interface LineEl extends Base {
  kind: 'line';
  w: number;
}
export type LabelEl = TextEl | QrEl | LogoEl | LineEl;

export interface LabelDesign {
  v: 1;
  w: number;
  h: number;
  theme: LabelTheme;
  frame: boolean;
  els: LabelEl[];
}

export const TOKENS = ['name', 'conc', 'ml', 'batch', 'code', 'date'] as const;
export type Token = (typeof TOKENS)[number];
export type TokenValues = Record<Token, string>;

/** Hoe een veld in de editor heet. */
export const TOKEN_NAMES: Record<Token, { nl: string; en: string }> = {
  name: { nl: 'naam', en: 'name' },
  conc: { nl: 'concentratie', en: 'concentration' },
  ml: { nl: 'inhoud', en: 'volume' },
  batch: { nl: 'batch', en: 'batch' },
  code: { nl: 'code', en: 'code' },
  date: { nl: 'datum', en: 'date' },
};

/** Velden invullen; een leeg veld laat geen losse leestekens achter aan het begin of einde van een regel. */
export function fillText(text: string, values: Partial<TokenValues>): string {
  return text
    .replace(/\{(\w+)\}/g, (all, key: string) => ((TOKENS as readonly string[]).includes(key) ? (values[key as Token] ?? '') : all))
    .split('\n')
    .map((line) => line.replace(/^[\s·•|,-]+|[\s·•|,-]+$/g, ''))
    .join('\n');
}

/** Velden tonen in de taal van de gebruiker ({naam}) en terugzetten bij bewaren ({name}). */
export function toLocalTokens(text: string, nl: boolean): string {
  if (!nl) return text;
  return text.replace(/\{(\w+)\}/g, (all, key: string) => ((TOKENS as readonly string[]).includes(key) ? `{${TOKEN_NAMES[key as Token].nl}}` : all));
}
export function fromLocalTokens(text: string): string {
  return text.replace(/\{([\wëï]+)\}/gi, (all, key: string) => {
    const k = key.toLowerCase();
    const hit = TOKENS.find((t) => t === k || TOKEN_NAMES[t].nl === k || TOKEN_NAMES[t].en === k);
    return hit ? `{${hit}}` : all;
  });
}

/** Wat een onderdeel is, voor de lijst in de editor. */
export function elName(el: LabelEl, nl: boolean): string {
  if (el.kind === 'qr') return nl ? 'QR-code' : 'QR code';
  if (el.kind === 'logo') return 'Logo';
  if (el.kind === 'line') return nl ? 'Lijn' : 'Line';
  const only = /^\{(\w+)\}$/.exec(el.text.trim());
  if (only && (TOKENS as readonly string[]).includes(only[1])) {
    const t = only[1] as Token;
    const n = nl ? TOKEN_NAMES[t].nl : TOKEN_NAMES[t].en;
    return n.charAt(0).toUpperCase() + n.slice(1);
  }
  const plain = toLocalTokens(el.text, nl).replace(/\s+/g, ' ').trim();
  return plain ? (plain.length > 22 ? `${plain.slice(0, 21)}…` : plain) : nl ? 'Lege tekst' : 'Empty text';
}

export const labelPad = (w: number, h: number) => Math.min(4, Math.max(1.4, Math.min(w, h) * 0.1));

/** De automatische schikking als ontwerp: het vertrekpunt dat je daarna zelf verschuift. */
export function autoDesign(w: number, h: number, values: TokenValues, theme: LabelTheme = 'paper'): LabelDesign {
  const lay = layoutLabel(w, h, {
    name: values.name,
    conc: values.conc || undefined,
    ml: values.ml,
    batch: values.batch,
    qr: true,
  });
  const text = (id: string, box: { x: number; y: number; size: number; anchor: 'start' | 'middle' }, t: string, extra: Partial<TextEl>): TextEl => ({
    id,
    kind: 'text',
    x: round(box.x),
    y: round(box.y),
    text: t,
    size: round(box.size),
    weight: 400,
    font: 'sans',
    tone: 'ink',
    align: box.anchor,
    caps: false,
    track: 0,
    ...extra,
  });
  const els: LabelEl[] = [];
  if (lay.conc)
    els.push(
      text('conc', lay.conc, '{conc}', {
        weight: 600,
        tone: 'muted',
        caps: true,
        track: 0.16,
      }),
    );
  els.push(text('name', lay.name, '{name}', { weight: 700, track: -0.02 }));
  if (lay.ml) els.push(text('ml', lay.ml, '{ml}', { weight: 600, font: 'mono' }));
  if (lay.batch) els.push(text('batch', lay.batch, '{batch}', { font: 'mono', tone: 'muted' }));
  if (lay.qr)
    els.push({
      id: 'qr',
      kind: 'qr',
      x: round(lay.qr.x),
      y: round(lay.qr.y),
      size: round(lay.qr.size),
    });
  /* Het standaardetiket mag nooit meteen zijn eigen waarschuwing tonen: te kleine extra regels verbergen we
     (je kunt ze weer tonen), de naam krijgt minstens 3 pt en een QR die niet scant blijft verborgen. */
  const safe = els.map((el): LabelEl => {
    if (el.kind === 'text' && el.size < MIN_TEXT_MM) return el.id === 'name' ? { ...el, size: MIN_TEXT_MM } : { ...el, hidden: true };
    if (el.kind === 'qr' && el.size < QR_MIN_MM) return { ...el, hidden: true };
    return el;
  });
  return { v: 1, w, h, theme, frame: true, els: safe };
}

/** 3 pt in millimeter (afgerond naar boven): kleiner is op papier moeilijk te lezen. */
export const MIN_TEXT_MM = 1.06;

const round = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Een ontwerp naar een andere maat: plaatsen schalen mee met de maat, groottes met de kleinste verhouding. */
export function rescaleDesign(d: LabelDesign, w: number, h: number): LabelDesign {
  const sx = w / d.w;
  const sy = h / d.h;
  const s = Math.min(sx, sy);
  return {
    ...d,
    w,
    h,
    els: d.els.map((el) => {
      const x = round(el.x * sx);
      const y = round(el.y * sy);
      if (el.kind === 'text') return { ...el, x, y, size: round(clamp(el.size * s, 0.6, 60)) };
      if (el.kind === 'qr') {
        const size = round(clamp(el.size * s, 3, Math.min(w, h)));
        return {
          ...el,
          x: clamp(x, 0, w - size),
          y: clamp(y, 0, h - size),
          size,
        };
      }
      if (el.kind === 'logo') return { ...el, x, y, w: round(el.w * s), h: round(el.h * s) };
      return { ...el, x, y, w: round(el.w * sx) };
    }),
  };
}

/**
 * Als standaard bewaren: wat letterlijk de naam van deze batch is, wordt weer {name},
 * zodat het ontwerp bij de volgende batch de juiste naam toont.
 */
export function templatize(d: LabelDesign, values: TokenValues): LabelDesign {
  const name = values.name.trim();
  return {
    ...d,
    els: d.els.map((el) => (el.kind === 'text' && name && el.text.includes(name) ? { ...el, text: el.text.split(name).join('{name}') } : el)),
  };
}

const num = (v: unknown, min: number, max: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : fallback);

/** Een bewaard ontwerp veilig inlezen; wat niet klopt valt weg. */
export function parseDesign(raw: unknown): LabelDesign | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || !Array.isArray(r.els)) return null;
  const w = clampMm(num(r.w, LABEL_MM.min, LABEL_MM.max, 50));
  const h = clampMm(num(r.h, LABEL_MM.min, LABEL_MM.max, 30));
  const theme: LabelTheme = r.theme === 'kraft' || r.theme === 'dark' ? r.theme : 'paper';
  const els: LabelEl[] = [];
  const seen = new Set<string>();
  for (const item of r.els.slice(0, 40)) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Record<string, unknown>;
    const id = typeof e.id === 'string' && e.id && !seen.has(e.id) ? e.id.slice(0, 40) : null;
    if (!id) continue;
    seen.add(id);
    const base = {
      id,
      x: num(e.x, -w, 2 * w, 0),
      y: num(e.y, -h, 2 * h, 0),
      ...(e.hidden === true ? { hidden: true } : {}),
    };
    if (e.kind === 'text' && typeof e.text === 'string') {
      els.push({
        ...base,
        kind: 'text',
        text: e.text.slice(0, 200),
        size: num(e.size, 0.6, 60, 3),
        weight: e.weight === 600 || e.weight === 700 ? e.weight : 400,
        font: e.font === 'serif' || e.font === 'mono' ? e.font : 'sans',
        tone: e.tone === 'muted' ? 'muted' : 'ink',
        align: e.align === 'middle' || e.align === 'end' ? e.align : 'start',
        caps: e.caps === true,
        track: num(e.track, -0.1, 0.5, 0),
      });
    } else if (e.kind === 'qr') els.push({ ...base, kind: 'qr', size: num(e.size, 3, 150, 12) });
    else if (e.kind === 'logo')
      els.push({
        ...base,
        kind: 'logo',
        w: num(e.w, 1, 150, 10),
        h: num(e.h, 1, 150, 10),
      });
    else if (e.kind === 'line') els.push({ ...base, kind: 'line', w: num(e.w, 1, 150, 20) });
  }
  return { v: 1, w, h, theme, frame: r.frame !== false, els };
}

export interface DesignIssue {
  kind: 'qr-small' | 'text-small' | 'outside';
  ids: string[];
}

/** Wat bij het afdrukken misgaat: een QR die niet scant, onleesbare tekst, of iets buiten het etiket. */
export function designIssues(d: LabelDesign, boxes: Record<string, { x: number; y: number; w: number; h: number }>): DesignIssue[] {
  const out: DesignIssue[] = [];
  const visible = d.els.filter((e) => !e.hidden);
  const qr = visible.filter((e) => e.kind === 'qr' && e.size < QR_MIN_MM).map((e) => e.id);
  if (qr.length) out.push({ kind: 'qr-small', ids: qr });
  const small = visible.filter((e) => e.kind === 'text' && e.size < 1.05).map((e) => e.id);
  if (small.length) out.push({ kind: 'text-small', ids: small });
  const tol = 0.3;
  const outside = visible
    .filter((e) => {
      const b = boxes[e.id];
      return b && (b.x < -tol || b.y < -tol || b.x + b.w > d.w + tol || b.y + b.h > d.h + tol);
    })
    .map((e) => e.id);
  if (outside.length) out.push({ kind: 'outside', ids: outside });
  return out;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Laat een verschoven onderdeel vastklikken aan de rand, het midden of een ander onderdeel.
 * Geeft de bijgestelde verschuiving en de hulplijnen om te tekenen.
 */
export function snapDelta(box: Box, dx: number, dy: number, others: Box[], w: number, h: number, pad: number, thr: number) {
  const pick = (own: number[], cands: number[]) => {
    let best: { d: number; at: number } | null = null;
    for (const o of own)
      for (const c of cands) {
        const d = c - o;
        if (Math.abs(d) <= thr && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: c };
      }
    return best;
  };
  const xs = [pad, w / 2, w - pad, ...others.flatMap((b) => [b.x, b.x + b.w / 2, b.x + b.w])];
  const ys = [pad, h / 2, h - pad, ...others.flatMap((b) => [b.y, b.y + b.h / 2, b.y + b.h])];
  const nx = box.x + dx;
  const ny = box.y + dy;
  const sx = pick([nx, nx + box.w / 2, nx + box.w], xs);
  const sy = pick([ny, ny + box.h / 2, ny + box.h], ys);
  return {
    dx: dx + (sx?.d ?? 0),
    dy: dy + (sy?.d ?? 0),
    guideX: sx ? sx.at : null,
    guideY: sy ? sy.at : null,
  };
}

/** Een onderdeel verschuiven. */
export function moveEl<T extends LabelEl>(el: T, dx: number, dy: number): T {
  return { ...el, x: round(el.x + dx), y: round(el.y + dy) };
}
