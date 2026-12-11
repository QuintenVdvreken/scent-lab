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
  for (const note of board.notes ?? []) if (note.text.trim()) lines.push(note.text.trim().slice(0, 300));
  return lines.slice(0, 30);
}
