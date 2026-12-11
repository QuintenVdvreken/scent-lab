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
}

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
    if (!text) continue;
    lines.push((note.ask?.trim() ? `${note.ask.trim()} ${text}` : text).slice(0, 300));
  }
  return lines.slice(0, 30);
}
