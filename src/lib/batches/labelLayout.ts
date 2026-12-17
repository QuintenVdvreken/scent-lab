/*
 * Etiketten op ware grootte. Alles hier is in millimeter, zodat wat je ziet ook is wat er uit de printer komt.
 * De opmaak past zich aan de maat aan: breed en laag zet de QR rechts, smal en hoog zet hem onder de naam.
 */

export interface LabelSize {
  id: string;
  /** Korte naam in de keuzelijst. */
  nl: string;
  en: string;
  w: number;
  h: number;
}

/** Gangbare maten; „eigen maat” vult de gebruiker zelf in. */
export const LABEL_SIZES: readonly LabelSize[] = [
  { id: 'vial', nl: 'Proefbuisje 2–5 ml', en: 'Sample vial 2–5 ml', w: 40, h: 14 },
  { id: 'ml10', nl: 'Flesje 10 ml', en: 'Bottle 10 ml', w: 38, h: 22 },
  { id: 'ml30', nl: 'Flacon 30 ml', en: 'Bottle 30 ml', w: 50, h: 30 },
  { id: 'ml50', nl: 'Flacon 50 ml', en: 'Bottle 50 ml', w: 60, h: 38 },
  { id: 'ml100', nl: 'Flacon 100 ml', en: 'Bottle 100 ml', w: 70, h: 45 },
];

export const LABEL_MM = { min: 10, max: 150 } as const;

/** De maat die bij een flesje past, als vertrekpunt. */
export function sizeForBottle(ml: number): LabelSize {
  const id = ml <= 5 ? 'vial' : ml <= 15 ? 'ml10' : ml <= 35 ? 'ml30' : ml <= 70 ? 'ml50' : 'ml100';
  return LABEL_SIZES.find((s) => s.id === id)!;
}

export const clampMm = (n: number) => Math.min(LABEL_MM.max, Math.max(LABEL_MM.min, Math.round(n * 2) / 2));

export interface LabelContent {
  name: string;
  conc?: string;
  ml?: string;
  batch?: string;
  qr: boolean;
}

export interface TextBox {
  text: string;
  x: number;
  y: number;
  size: number;
  anchor: 'start' | 'middle';
}

export interface LabelLayout {
  w: number;
  h: number;
  pad: number;
  radius: number;
  frame: { x: number; y: number; w: number; h: number; r: number; stroke: number };
  qr: { x: number; y: number; size: number } | null;
  conc: TextBox | null;
  name: TextBox;
  ml: TextBox | null;
  batch: TextBox | null;
  /** Kleiner dan dit scant een gewone telefoon een QR niet meer betrouwbaar. */
  qrTooSmall: boolean;
  /** Tekst die we flink moesten verkleinen om te passen. */
  textTiny: boolean;
}

/** Benadering van de tekstbreedte per teken, als deel van de korpsgrootte. */
const SANS = 0.6;
const SANS_CAPS = 0.78;
const MONO = 0.62;

const fit = (text: string, width: number, k: number) => width / (text.length * k); // an empty text gives Infinity: no limit

export const QR_MIN_MM = 10;

export function layoutLabel(w: number, h: number, c: LabelContent): LabelLayout {
  const u = Math.min(w, h);
  const pad = Math.min(4, Math.max(1.4, u * 0.1));
  const radius = Math.min(3, u * 0.08);
  const inset = Math.max(0.6, pad * 0.4);
  const frame = { x: inset, y: inset, w: w - 2 * inset, h: h - 2 * inset, r: Math.max(0, radius - inset * 0.5), stroke: 0.2 };
  const horizontal = w / h >= 1.2;

  const name = c.name.trim() || '—';
  let qr: LabelLayout['qr'] = null;
  let textX = pad;
  let textW = w - 2 * pad;

  if (horizontal) {
    if (c.qr) {
      const size = Math.min(h - 2 * pad, w * 0.42);
      qr = { x: w - pad - size, y: (h - size) / 2, size };
      textW = w - 2 * pad - size - pad * 0.8;
    }
    const avail = h - 2 * pad;
    /* Verhoudingen tussen de regels; daarna alles samen schalen tot het past. */
    let n = Math.min(avail * 0.34, fit(name, textW, SANS));
    let cs = c.conc ? Math.min(n * 0.42, fit(c.conc, textW, SANS_CAPS)) : 0;
    let ms = c.ml ? Math.min(n * 0.62, fit(c.ml, textW, MONO)) : 0;
    let bs = c.batch ? Math.min(n * 0.4, fit(c.batch, textW, MONO)) : 0;
    const gap = () => n * 0.35;
    const need = () => cs * (cs ? 1.35 : 0) + n * 1.05 + gap() + ms * (ms ? 1.1 : 0) + bs * (bs ? 1.3 : 0);
    const k = Math.min(1, avail / need());
    n *= k; cs *= k; ms *= k; bs *= k;

    const top = pad;
    const concY = cs ? top + cs : 0;
    const nameY = (cs ? concY + cs * 0.5 : top) + n * 0.85;
    const bottom = h - pad;
    const batchY = bs ? bottom - bs * 0.15 : 0;
    const mlY = ms ? (bs ? batchY - bs * 1.3 : bottom - ms * 0.1) : 0;
    return {
      w, h, pad, radius, frame, qr,
      conc: cs ? { text: c.conc!, x: textX, y: concY, size: cs, anchor: 'start' } : null,
      name: { text: name, x: textX, y: nameY, size: n, anchor: 'start' },
      ml: ms ? { text: c.ml!, x: textX, y: mlY, size: ms, anchor: 'start' } : null,
      batch: bs ? { text: c.batch!, x: textX, y: batchY, size: bs, anchor: 'start' } : null,
      qrTooSmall: Boolean(qr && qr.size < QR_MIN_MM),
      textTiny: n < 2.2,
    };
  }

  /* Staand: alles gecentreerd, QR in het midden. */
  textX = w / 2;
  let n = Math.min(u * 0.15, fit(name, textW, SANS));
  let cs = c.conc ? Math.min(n * 0.42, fit(c.conc, textW, SANS_CAPS)) : 0;
  let ms = c.ml ? Math.min(n * 0.62, fit(c.ml, textW, MONO)) : 0;
  let bs = c.batch ? Math.min(n * 0.4, fit(c.batch, textW, MONO)) : 0;
  const avail = h - 2 * pad;
  const textH = () => cs * (cs ? 1.35 : 0) + n * 1.1 + ms * (ms ? 1.15 : 0) + bs * (bs ? 1.3 : 0);
  let q = c.qr ? Math.min(textW * 0.92, avail - textH() - n * 0.9) : 0;
  if (c.qr && q < avail * 0.3) {
    /* Te weinig plaats: tekst kleiner zodat de QR nog een derde van de hoogte krijgt. */
    q = Math.min(textW * 0.92, avail * 0.38);
    const k = Math.min(1, (avail - q - n * 0.6) / textH());
    n *= k; cs *= k; ms *= k; bs *= k;
  } else if (!c.qr) {
    const k = Math.min(1, avail / (textH() + n * 0.4));
    n *= k; cs *= k; ms *= k; bs *= k;
  }

  const blockH = textH() + (q ? q + n * 0.6 : n * 0.4);
  let y = pad + Math.max(0, (avail - blockH) / 2);
  const conc = cs ? { text: c.conc!, x: textX, y: (y += cs), size: cs, anchor: 'middle' as const } : null;
  if (cs) y += cs * 0.35;
  const nameBox = { text: name, x: textX, y: (y += n * 0.9), size: n, anchor: 'middle' as const };
  y += n * 0.2;
  if (q) {
    y += n * 0.3;
    qr = { x: (w - q) / 2, y, size: q };
    y += q + n * 0.3;
  } else y += n * 0.4;
  const ml = ms ? { text: c.ml!, x: textX, y: (y += ms), size: ms, anchor: 'middle' as const } : null;
  if (ms) y += ms * 0.15;
  const batch = bs ? { text: c.batch!, x: textX, y: (y += bs * 1.2), size: bs, anchor: 'middle' as const } : null;

  return {
    w, h, pad, radius, frame, qr, conc, name: nameBox, ml, batch,
    qrTooSmall: Boolean(qr && qr.size < QR_MIN_MM),
    textTiny: n < 2.2,
  };
}

/** Hoeveel etiketten op een A4 (210 × 297 mm, 10 mm marge, 3 mm tussenruimte). */
export function perA4(w: number, h: number, gap = 3, margin = 10) {
  const cols = Math.max(1, Math.floor((210 - 2 * margin + gap) / (w + gap)));
  const rows = Math.max(1, Math.floor((297 - 2 * margin + gap) / (h + gap)));
  return { cols, rows, total: cols * rows };
}
