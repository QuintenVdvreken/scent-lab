/** Identiteit van een grondstof opzoeken bij PubChem (NIH). Gratis, geen sleutel, wel rate-limited. */
export interface PubChemHit {
  cid: number;
  cas: string | null;
  formula: string | null;
  molWeight: number | null;
  iupac: string | null;
}

const CAS_RE = /^\d{2,7}-\d{2}-\d$/;
const UA = { 'user-agent': 'Geurlab/1.0 (+https://scent-lab-zeta.vercel.app)' };

/** Puur, zodat het te testen is zonder netwerk. */
export function parsePubChemHit(props: unknown, syn: unknown): PubChemHit | null {
  const p = (props as { PropertyTable?: { Properties?: Record<string, unknown>[] } } | null)?.PropertyTable?.Properties?.[0];
  if (!p || typeof p.CID !== 'number') return null;
  const list = (syn as { InformationList?: { Information?: { Synonym?: string[] }[] } } | null)?.InformationList?.Information?.[0]?.Synonym ?? [];
  const cas = list.find((s) => CAS_RE.test(String(s).trim())) ?? null;
  const mw = p.MolecularWeight == null ? null : Number(p.MolecularWeight);
  return {
    cid: p.CID,
    cas,
    formula: typeof p.MolecularFormula === 'string' ? p.MolecularFormula : null,
    molWeight: mw != null && Number.isFinite(mw) ? mw : null,
    iupac: typeof p.IUPACName === 'string' ? p.IUPACName : null,
  };
}

export async function lookupPubChem(query: string): Promise<PubChemHit | null> {
  const q = query.trim().slice(0, 120);
  if (!q) return null;
  const base = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug';
  const get = async (url: string) => {
    const r = await fetch(url, { headers: UA, cache: 'no-store', signal: AbortSignal.timeout(8000) });
    return r.ok ? r.json() : null;
  };
  try {
    const ids = await get(`${base}/compound/name/${encodeURIComponent(q)}/cids/JSON`);
    const cid = (ids as { IdentifierList?: { CID?: number[] } } | null)?.IdentifierList?.CID?.[0];
    if (!cid) return null;
    const [props, syn] = await Promise.all([
      get(`${base}/compound/cid/${cid}/property/IUPACName,MolecularFormula,MolecularWeight/JSON`),
      get(`${base}/compound/cid/${cid}/synonyms/JSON`).catch(() => null),
    ]);
    return parsePubChemHit(props, syn);
  } catch {
    return null;
  }
}
