/**
 * Gesproken opdrachten voor de weegschaal, zonder AI: "voeg 2 gram Iso E Super toe",
 * "Hedione naar 3 gram", "drie druppels linalool erbij", "haal limoneen weg", "maak er een EDP van".
 * Wat de herkenner niet zeker begrijpt, laat hij over aan Lumen.
 */

export type VoiceUnit = 'g' | 'mg' | 'drop';

export type VoiceCommand =
  | { t: 'add'; id: string; amount: number; unit: VoiceUnit }
  | { t: 'set'; id: string; amount: number; unit: VoiceUnit }
  | { t: 'remove'; id: string }
  | { t: 'scale'; grams: number }
  | { t: 'product'; kind?: 'spray' | 'oil'; pct?: number; preset?: string };

export interface VoiceMaterial {
  id: string;
  name: string;
}

export interface VoiceParse {
  commands: VoiceCommand[];
  /** Stukken die niet herkend werden: die gaan naar Lumen. */
  unknown: string[];
}

const WORDS: Record<string, number> = {
  nul: 0, zero: 0, twee: 2, two: 2, drie: 3, three: 3, vier: 4, four: 4, vijf: 5, five: 5,
  zes: 6, six: 6, zeven: 7, seven: 7, acht: 8, eight: 8, negen: 9, nine: 9, tien: 10, ten: 10, elf: 11, eleven: 11,
  twaalf: 12, twelve: 12, vijftien: 15, fifteen: 15, twintig: 20, twenty: 20, dertig: 30, thirty: 30, veertig: 40, vijftig: 50, honderd: 100,
};

const strip = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Maakt van gesproken getallen cijfers: "twee komma vijf" → 2.5, "anderhalve" → 1.5, "een halve" → 0.5. */
export function normalizeSpeech(text: string): string {
  let s = ` ${strip(text.toLowerCase())} `;
  s = s.replace(/[“”"!?]/g, ' ');
  s = s.replace(/(\d)\s*,\s*(\d)/g, '$1.$2');
  s = s.replace(/\banderhalve?\b/g, '1.5').replace(/\bone and a half\b/g, '1.5');
  s = s.replace(/\b(een|1)\s+halve?\b/g, '0.5').replace(/\bhalf an?\b/g, '0.5').replace(/\bhalve?\b/g, '0.5');
  // "een" is meestal een lidwoord; alleen voor een eenheid betekent het 1.
  s = s.replace(/\b(?:een|one|an?)\s+(druppels?|drops?|gram|grammen|milligram|mg|g)\b/g, '1 $1');
  s = s.replace(/\b([a-z]+)\b/g, (word) => (word in WORDS ? String(WORDS[word]) : word));
  s = s.replace(/(\d+)\s+(?:komma|point)\s+(\d+)/g, '$1.$2');
  return s.replace(/\s+/g, ' ').trim();
}

const QTY = String.raw`(\d+(?:\.\d+)?)\s*(milligram|mg|grammen|grams?|gr|g|druppels?|drops?)?`;
const unitOf = (raw?: string): VoiceUnit => (!raw ? 'g' : /^m/.test(raw) ? 'mg' : /^d/.test(raw) ? 'drop' : 'g');
const FILLER = /^(?:nog |dan |ook |even |de |het |wat |some |the |a |an )+/;
const TAIL = /\s+(?:toe|bij|erbij|eraan|erin|in|aan|weg|eruit|uit|extra|please|alsjeblieft|graag)$/;

const cleanName = (raw: string) => {
  let s = raw.trim().replace(FILLER, '');
  for (let i = 0; i < 3; i++) s = s.replace(TAIL, '').trim();
  return s.replace(/^(?:van|of)\s+/, '').trim();
};

const normName = (value: string) => strip(value.toLowerCase()).replace(/[^a-z0-9]+/g, ' ').trim();
const coreName = (value: string) => normName(value.replace(/\([^)]*\)/g, ' '));

/* Only called for strings that differ (equal names score 100 before this). */
function lev(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}

/** Zoekt de grondstof die het best bij een gesproken naam past; stoffen in je formule krijgen voorrang. */
export function matchMaterial(spoken: string, materials: VoiceMaterial[], preferIds: ReadonlySet<string> = new Set()): VoiceMaterial | null {
  const q = normName(spoken);
  if (q.length < 2) return null;
  const qTokens = q.split(' ');
  let best: { m: VoiceMaterial; score: number } | null = null;
  for (const m of materials) {
    const full = normName(m.name);
    const core = coreName(m.name);
    const inner = normName((/\(([^)]*)\)/.exec(m.name)?.[1] ?? ''));
    let score = 0;
    if (full === q || core === q || (inner && inner === q)) score = 100;
    else if (core.startsWith(`${q} `) || full.startsWith(`${q} `)) score = 88;
    else {
      const tokens = full.split(' ');
      if (qTokens.every((t) => tokens.some((w) => w.startsWith(t)))) score = 76;
      const ratio = 1 - lev(q, core) / Math.max(q.length, core.length);
      if (ratio >= 0.72) score = Math.max(score, Math.round(70 * ratio + 10));
    }
    if (score && preferIds.has(m.id)) score += 4;
    if (score && (!best || score > best.score)) best = { m, score };
  }
  return best && best.score >= 60 ? best.m : null;
}

const PRESET_RE = /(eau de parfum|eau de toilette|eau de cologne|extrait|edp|edt|edc|cologne|parfum|olieparfum|olie|oil)/;

function parseSegment(seg: string, materials: VoiceMaterial[], prefer: ReadonlySet<string>): VoiceCommand | null {
  /* Segments are trimmed and never empty (see parseVoice). */
  const s = seg;
  let m: RegExpExecArray | null;

  // Concentratie of soort product.
  if ((m = /(?:concentratie|concentration|sterkte|strength)\D*?(\d+(?:\.\d+)?)\s*(?:%|procent|percent)?/.exec(s))) {
    return { t: 'product', pct: Number(m[1]) };
  }
  if ((m = /^(?:maak|make|zet)\s+(?:er|het|it|dit)?\s*(?:een|an?)?\s*(?:van\s+)?(\d+(?:\.\d+)?)\s*(?:%|procent|percent)/.exec(s))) {
    return { t: 'product', pct: Number(m[1]) };
  }
  if ((m = /^(?:maak|make)\s+(?:er|het|it|dit)\s+(?:een\s+|an?\s+)?(.+?)(?:\s+van)?$/.exec(s)) && PRESET_RE.test(m[1])) {
    const word = PRESET_RE.exec(m[1])![1];
    /* Whole word only: "toilette" contains "oil" and must stay a spray. */
    if (/^(?:olieparfum|olie|oil)$/.test(word)) return { t: 'product', kind: 'oil' };
    const preset = /edt|toilette/.test(word) ? 'edt' : /extrait/.test(word) ? 'extrait' : /edc|cologne/.test(word) ? 'edc' : 'edp';
    return { t: 'product', kind: 'spray', preset };
  }

  // Schalen.
  if ((m = new RegExp(String.raw`^(?:schaal|scale)(?:\s+(?:alles|het|everything|it))?\s+(?:naar|to|op)\s+${QTY}$`).exec(s))) {
    const amount = Number(m[1]);
    return amount > 0 ? { t: 'scale', grams: unitOf(m[2]) === 'mg' ? amount / 1000 : amount } : null;
  }

  // Weghalen.
  if ((m = /^(?:verwijder|schrap|remove|delete|drop)\s+(.+)$/.exec(s)) || (m = /^(?:haal|doe)\s+(.+?)\s+(?:weg|eruit|uit)$/.exec(s))) {
    const hit = matchMaterial(cleanName(m[1]), materials, prefer);
    return hit ? { t: 'remove', id: hit.id } : null;
  }

  // Op een hoeveelheid zetten: "zet hedione op 3 gram", "hedione naar 3 gram".
  if ((m = new RegExp(String.raw`^(?:zet|maak|set|make|change)?\s*(.+?)\s+(?:op|naar|to)\s+${QTY}$`).exec(s))) {
    const hit = matchMaterial(cleanName(m[1]), materials, prefer);
    const amount = Number(m[2]);
    return hit && amount >= 0 ? { t: 'set', id: hit.id, amount, unit: unitOf(m[3]) } : null;
  }

  // Toevoegen, hoeveelheid eerst: "voeg 2 gram iso e super toe", "3 druppels hedione erbij".
  if ((m = new RegExp(String.raw`^(?:voeg|doe|add|put|giet|plus)?\s*(?:er\s+)?(?:nog\s+)?${QTY}\s+(?:van\s+|of\s+)?(.+)$`).exec(s))) {
    const hit = matchMaterial(cleanName(m[3]), materials, prefer);
    const amount = Number(m[1]);
    return hit && amount > 0 ? { t: 'add', id: hit.id, amount, unit: unitOf(m[2]) } : null;
  }
  // Toevoegen, naam eerst: "voeg iso e super 2 gram toe", "hedione 3 gram".
  if ((m = new RegExp(String.raw`^(?:voeg|doe|add|put)?\s*(.+?)\s+${QTY}(?:\s+(?:toe|bij|erbij|in|extra))?$`).exec(s))) {
    const hit = matchMaterial(cleanName(m[1]), materials, prefer);
    const amount = Number(m[2]);
    return hit && amount > 0 ? { t: 'add', id: hit.id, amount, unit: unitOf(m[3]) } : null;
  }
  return null;
}

/** Splitst een zin in opdrachten en herkent ze. */
export function parseVoice(text: string, materials: VoiceMaterial[], preferIds: ReadonlySet<string> = new Set()): VoiceParse {
  const norm = normalizeSpeech(text);
  const segments = norm
    .split(/\s*(?:,|;|\.(?!\d)|\ben dan\b|\bdaarna\b|\bthen\b|\ben\b|\band\b|\bplus\b(?=\s+\d))\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  // "toe" achteraan hoort bij elk deel: "voeg 2 g x en 1 g y toe".
  const commands: VoiceCommand[] = [];
  const unknown: string[] = [];
  for (const seg of segments) {
    const parsed = parseSegment(seg, materials, preferIds) ?? parseSegment(`voeg ${seg}`, materials, preferIds);
    if (parsed) commands.push(parsed);
    else unknown.push(seg);
  }
  return { commands, unknown };
}
