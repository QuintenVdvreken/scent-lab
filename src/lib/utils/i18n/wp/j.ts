/* Teksten voor reviewronde 3 van de batchpagina (E1–E5). Sleutels beginnen met 'r3'. */
export const nl = {
  r3MadeFrom: 'v{n} gemaakt van deze batch · Openen',
  r3FromActualAnother: 'Nog een versie maken uit de gewogen gewichten (v{n})',
  r3Target: 'Doel (g)',
  r3FormulaRescaled: 'Formule {g} g · ×{f} (meegeschaald)',
  r3TopUpAnnounce: 'Bijvullen {name}: voeg {add} toe (nodig {g})',
  r3TopUpAnnounceCum: 'Bijvullen {name}: giet tot {g}',
  r3TopUpIndex: 'Bijvullen · {n}/{total}',
};

export const en: Record<keyof typeof nl, string> = {
  r3MadeFrom: 'v{n} made from this batch · Open',
  r3FromActualAnother: 'Create another version from actual weights (v{n})',
  r3Target: 'Target (g)',
  r3FormulaRescaled: 'Formula {g} g · ×{f} (rescaled)',
  r3TopUpAnnounce: 'Top up {name}: add {add} (needs {g})',
  r3TopUpAnnounceCum: 'Top up {name}: pour until {g}',
  r3TopUpIndex: 'Top up · {n}/{total}',
};
