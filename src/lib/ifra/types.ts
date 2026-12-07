export type IfraExtractForm =
  | 'oil'
  | 'absolute'
  | 'concrete'
  | 'resinoid'
  | 'terpenes'
  | 'tincture'
  | 'co2'
  | 'extract'
  | 'schiff';

export interface IfraConstituent {
  cas: string;
  name: string;
  /** Typical percentage (0–100) of the IFRA-regulated constituent in the natural oil or Schiff base. */
  pct: number;
}

export interface NormalizedIfraStandard {
  key: string;
  name: string;
  amendment: string;
  type: string;
  cas: string[];
  synonyms: string[];
  limits: Record<string, number>;
  unsure: string[];
}

export interface IfraLimitingConstituent {
  cas: string;
  name: string;
  pct: number;
  stdLimitPct: number;
  derivedLimitPct: number;
}

export interface NormalizedIfraSource {
  id: string;
  kind: 'natural' | 'schiff';
  name: string;
  botanicalName: string | null;
  iso9235: string | null;
  extractForm: IfraExtractForm;
  amendment: string;
  principalCas: string | null;
  cas: string[];
  aliases: string[];
  constituents: IfraConstituent[];
  /** Indicative limits across IFRA categories 1–12 derived from official Annex constituent levels. */
  derivedLimits: Record<string, number>;
  /** Strictest constituent driving Category 4 fine fragrance limit, if below 100%. */
  limitingCat4: IfraLimitingConstituent | null;
}

export interface IfraDataset {
  meta: {
    amendment: string;
    sources: string[];
    counts: {
      standards: number;
      naturals: number;
      schiffBases: number;
      constituentLinks: number;
    };
  };
  standards: NormalizedIfraStandard[];
  contributions: NormalizedIfraSource[];
}
