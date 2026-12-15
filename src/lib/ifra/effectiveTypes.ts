/* Contract voor de "effectieve IFRA" per grondstof. Mag in clientcode: importeert nooit data.json. */
export type IfraBasis = 'yours' | 'ifra51' | 'ifra51_annex' | 'specification' | 'no_standard' | 'not_verified';

export interface EffectiveIfra {
  basis: IfraBasis;
  /** % pure stof in het eindproduct per categorie; null = geen getal (geen standaard, specificatie of niet gecontroleerd). */
  limits: Record<string, number> | null;
  /** Schatting uit de IFRA-annex: alleen geldig samen met de cumulatieve som per constituent. */
  indicative: boolean;
  /** Elke categorielimiet is 0. */
  prohibited: boolean;
  /** Het standaardtype bevat SPECIFICATION (kwaliteitseis, bv. peroxidewaarde). */
  specification: boolean;
  matchedName: string | null;
  matchedCas: string | null;
  /** Furocoumarinevrij is alleen uit de naam afgeleid. */
  fcfHint: boolean;
  constituents: { cas: string; name: string; pct: number }[];
  /** Alleen bij basis = not_verified. */
  reason: 'invalid_cas' | 'no_cas' | 'no_match' | null;
}
