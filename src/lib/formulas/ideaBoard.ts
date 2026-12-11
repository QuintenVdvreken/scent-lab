/** Het ideeënbord: vrije kaartjes, vraagkaartjes (doel, moment…) en een reden per noot. */

export const QUESTION_KEYS = ['goal', 'moment', 'feeling', 'wearer', 'reference', 'avoid'] as const;
export type QuestionKey = (typeof QUESTION_KEYS)[number];

export interface IdeaNote {
  id: string;
  text: string;
  x: number;
  y: number;
  color: 'sun' | 'rose' | 'mint' | 'sky' | 'lilac';
  /** Vraagkaartje: het antwoord staat in `answers[q]`, het kaartje bewaart enkel de plek. */
  q?: QuestionKey;
  /** Eigen vraag: de vraag staat op het kaartje, het antwoord is `text`. */
  ask?: string;
  /** Komt de eigen vraag uit je vaste lijst (instellingen), dan staat hier de sleutel. */
  cq?: string;
  /** Waar de vraag vandaan komt: een getrokken kaartje, het spel dit-of-dat of een doorvraag van Lumen. */
  src?: NoteSource;
  /** Moodboard: een foto, een kleur of een link (muziek, beeld, plek). De tekst is dan het onderschrift. */
  kind?: NoteKind;
  /** Pad van de foto in je privé mediamap. */
  img?: string;
  /** Kleur als #rrggbb. */
  hex?: string;
  url?: string;
}

export const NOTE_KINDS = ['image', 'swatch', 'link'] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

export const HEX_RE = /^#[0-9a-f]{6}$/i;

/** Alleen gewone webadressen; alles anders (javascript:, data:…) valt weg. */
export function cleanUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname.includes('.')) return null;
    return url.toString().slice(0, 500);
  } catch {
    return null;
  }
}

/** Herkent muziek, zodat een link naar een liedje er ook zo uitziet. */
export function isMusicUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return /(^|\.)(spotify\.com|music\.apple\.com|soundcloud\.com|youtube\.com|youtu\.be|deezer\.com|bandcamp\.com|tidal\.com)$/.test(host);
  } catch {
    return false;
  }
}

export const NOTE_SOURCES = ['spark', 'pick', 'lumen'] as const;
export type NoteSource = (typeof NOTE_SOURCES)[number];

/** Een vraag die je zelf toevoegt, voor al je ideeën. */
export interface CustomQuestion {
  id: string;
  label: string;
  question: string;
}

/** Welke vragen je op elk bord aangeboden krijgt: ingebouwde die je verbergt en eigen vragen. */
export interface BoardQuestionPrefs {
  hidden: QuestionKey[];
  custom: CustomQuestion[];
}

export const MAX_CUSTOM_QUESTIONS = 12;

const isQuestionKey = (v: unknown): v is QuestionKey => typeof v === 'string' && (QUESTION_KEYS as readonly string[]).includes(v);

/** Leest de vraagvoorkeuren uit profiles.layout.questions; onbekende of kapotte waarden vallen weg. */
export function parseBoardQuestions(layout: unknown): BoardQuestionPrefs {
  const raw = layout && typeof layout === 'object' ? (layout as Record<string, unknown>).questions : null;
  if (!raw || typeof raw !== 'object') return { hidden: [], custom: [] };
  const r = raw as Record<string, unknown>;
  const hidden = Array.isArray(r.hidden) ? [...new Set(r.hidden.filter(isQuestionKey))] : [];
  const custom: CustomQuestion[] = [];
  for (const item of Array.isArray(r.custom) ? r.custom : []) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    const id = typeof c.id === 'string' ? c.id.slice(0, 40) : '';
    const question = typeof c.question === 'string' ? c.question.trim().slice(0, 160) : '';
    const label = typeof c.label === 'string' ? c.label.trim().slice(0, 30) : '';
    if (id && question && !custom.some((q) => q.id === id)) custom.push({ id, question, label: label || question.slice(0, 30) });
    if (custom.length >= MAX_CUSTOM_QUESTIONS) break;
  }
  return { hidden, custom };
}

export interface IdeaBoardData {
  /** Kaartjes op het bord, vrij of als vraag. */
  notes: IdeaNote[];
  answers?: Partial<Record<QuestionKey, string>>;
  /** Waarom een noot in de piramide zit, per genormaliseerde naam. */
  why?: Record<string, string>;
}

export const whyKey = (name: string) => name.trim().toLowerCase().slice(0, 100);

export const QUESTIONS: Record<QuestionKey, { nl: { label: string; question: string; hint: string }; en: { label: string; question: string; hint: string } }> = {
  goal: {
    nl: { label: 'Doel', question: 'Wat moet deze geur doen?', hint: 'bv. me rustig maken na een lange dag' },
    en: { label: 'Purpose', question: 'What should this scent do?', hint: 'e.g. calm me down after a long day' },
  },
  moment: {
    nl: { label: 'Moment', question: 'Wanneer en waar draag je hem?', hint: 'bv. een zomeravond op een terras' },
    en: { label: 'Moment', question: 'When and where do you wear it?', hint: 'e.g. a summer evening on a terrace' },
  },
  feeling: {
    nl: { label: 'Gevoel', question: 'Welk beeld of gevoel roept hij op?', hint: 'bv. warme huid, zout, zachte schemering' },
    en: { label: 'Feeling', question: 'What image or feeling does it evoke?', hint: 'e.g. warm skin, salt, soft dusk' },
  },
  wearer: {
    nl: { label: 'Voor wie', question: 'Voor wie is hij?', hint: 'bv. voor mezelf, ingetogen en dichtbij' },
    en: { label: 'For whom', question: 'Who is it for?', hint: 'e.g. for me, quiet and close to the skin' },
  },
  reference: {
    nl: { label: 'Inspiratie', question: 'Welke geur, plek of herinnering hoort erbij?', hint: 'bv. vakantie in Ligurië, vijgenbomen' },
    en: { label: 'Reference', question: 'Which scent, place or memory belongs to it?', hint: 'e.g. holidays in Liguria, fig trees' },
  },
  avoid: {
    nl: { label: 'Vermijden', question: 'Wat wil je absoluut niet?', hint: 'bv. te zoet of poederig' },
    en: { label: 'Avoid', question: 'What do you definitely not want?', hint: 'e.g. too sweet or powdery' },
  },
};

/** Het bord als korte regels, als context voor Lumen elders in het atelier. */
export function boardLines(board: IdeaBoardData, nl: boolean): string[] {
  const lines: string[] = [];
  for (const key of QUESTION_KEYS) {
    const answer = board.answers?.[key]?.trim();
    if (answer) lines.push(`${QUESTIONS[key][nl ? 'nl' : 'en'].label}: ${answer}`.slice(0, 300));
  }
  for (const [name, reason] of Object.entries(board.why ?? {})) {
    if (reason.trim()) lines.push(`${name} ${nl ? 'voor' : 'for'} ${reason.trim()}`.slice(0, 300));
  }
  for (const note of board.notes ?? []) {
    const text = note.text.trim();
    if (note.kind === 'swatch' && note.hex) {
      lines.push(`${nl ? 'Kleur' : 'Colour'} ${note.hex}${text ? `: ${text}` : ''}`.slice(0, 300));
      continue;
    }
    if (!text) continue;
    lines.push((note.ask?.trim() ? `${note.ask.trim()} ${text}` : text).slice(0, 300));
  }
  return lines.slice(0, 30);
}

/**
 * Heeft de maker zelf al iets gezegd? Pas dan denkt Lumen mee: Lumen begint nooit vanaf een leeg blad.
 * Een vraag van Lumen of een getrokken kaartje telt pas mee zodra je er zelf iets bij schreef.
 */
export function hasOwnWords(board: IdeaBoardData, brief = ''): boolean {
  if (brief.trim()) return true;
  if (Object.values(board.answers ?? {}).some((value) => value?.trim())) return true;
  if (Object.values(board.why ?? {}).some((value) => value?.trim())) return true;
  return (board.notes ?? []).some((note) => note.text.trim() || (note.ask?.trim() && !note.src) || Boolean(note.img || note.hex || note.url));
}

/* ---------- Speelse starters: zonder AI, jij vult in ---------- */

/** Prikkels om op te reageren als je nog geen idee hebt. */
export const SPARKS: { nl: string; en: string }[] = [
  { nl: 'Een plek uit je kindertijd. Hoe rook het daar?', en: 'A place from your childhood. What did it smell like?' },
  { nl: 'Een kleur, maar dan als geur.', en: 'A colour, but as a scent.' },
  { nl: 'Wat ruikt voor jou naar zondagochtend?', en: 'What smells like Sunday morning to you?' },
  { nl: 'Een geur met een geheim.', en: 'A scent with a secret.' },
  { nl: 'Het moment net na de regen.', en: 'The moment just after the rain.' },
  { nl: 'Een kamer waar je graag binnenloopt.', en: 'A room you love walking into.' },
  { nl: 'Iemand die je mist. Wat droeg die persoon?', en: 'Someone you miss. What did they wear?' },
  { nl: 'Een seizoen dat net begint.', en: 'A season that is just beginning.' },
  { nl: 'Een geluid. Hoe zou het ruiken?', en: 'A sound. How would it smell?' },
  { nl: 'Een stof die je graag aanraakt.', en: 'A fabric you love to touch.' },
  { nl: 'Een reis die je nooit vergeet.', en: 'A trip you never forget.' },
  { nl: 'Het uur waarop alles stil wordt.', en: 'The hour when everything goes quiet.' },
  { nl: 'Een keuken, ergens ter wereld.', en: 'A kitchen, somewhere in the world.' },
  { nl: 'Een plant of boom die je opvalt op je wandeling.', en: 'A plant or tree you notice on your walk.' },
  { nl: 'Een film of boek dat je een geur wil geven.', en: 'A film or book you want to give a scent.' },
  { nl: 'Iets wat je nooit zou dragen. En het omgekeerde?', en: 'Something you would never wear. And its opposite?' },
  { nl: 'Een woord dat je mooi vindt klinken.', en: 'A word you love the sound of.' },
  { nl: 'Je huid na een dag aan zee.', en: 'Your skin after a day by the sea.' },
  { nl: 'Een feest, of juist de ochtend erna.', en: 'A party, or the morning after.' },
  { nl: 'Een herinnering die warm aanvoelt.', en: 'A memory that feels warm.' },
  { nl: 'Een stad bij nacht.', en: 'A city at night.' },
  { nl: 'Iets wat je zelf maakt met je handen.', en: 'Something you make with your hands.' },
  { nl: 'Een gevoel waar je meer van wil.', en: 'A feeling you want more of.' },
  { nl: 'Een plek waar je je veilig voelt.', en: 'A place where you feel safe.' },
];

/** Trekt een prikkel die nog niet op het bord ligt. */
export function drawSpark(board: IdeaBoardData, nl: boolean, random: () => number = Math.random): string {
  const used = new Set((board.notes ?? []).filter((note) => note.src === 'spark').map((note) => note.ask));
  const lang = nl ? 'nl' : 'en';
  const open = SPARKS.map((spark) => spark[lang]).filter((text) => !used.has(text));
  const pool = open.length ? open : SPARKS.map((spark) => spark[lang]);
  return pool[Math.floor(random() * pool.length) % pool.length];
}

/** Dit of dat: snelle keuzes die je idee een richting geven. */
export const PAIRS: { nl: [string, string]; en: [string, string] }[] = [
  { nl: ['Licht', 'Donker'], en: ['Light', 'Dark'] },
  { nl: ['Warm', 'Koel'], en: ['Warm', 'Cool'] },
  { nl: ['Zoet', 'Droog'], en: ['Sweet', 'Dry'] },
  { nl: ['Dag', 'Nacht'], en: ['Day', 'Night'] },
  { nl: ['Huid', 'Bos'], en: ['Skin', 'Forest'] },
  { nl: ['Dichtbij', 'Opvallend'], en: ['Close', 'Bold'] },
  { nl: ['Zacht', 'Scherp'], en: ['Soft', 'Sharp'] },
  { nl: ['Zee', 'Bergen'], en: ['Sea', 'Mountains'] },
  { nl: ['Bloemen', 'Hout'], en: ['Flowers', 'Wood'] },
  { nl: ['Stad', 'Platteland'], en: ['City', 'Countryside'] },
  { nl: ['Fris', 'Kruidig'], en: ['Fresh', 'Spicy'] },
  { nl: ['Nostalgisch', 'Nieuw'], en: ['Nostalgic', 'New'] },
];

export const PAIR_ROUNDS = 5;

/** Kiest willekeurig een aantal paren voor één spelletje. */
export function pickPairs(random: () => number = Math.random, rounds = PAIR_ROUNDS) {
  const pool = PAIRS.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, rounds);
}
