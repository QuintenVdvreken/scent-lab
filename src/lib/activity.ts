/** Het logboek: alles wat je in het lab deed, afgeleid uit je eigen data (geen aparte tabel nodig). */

export type ActivityKind = 'idea' | 'version' | 'batch' | 'release' | 'evaluation' | 'material' | 'perfume' | 'mix';
export type ActivityGroup = 'ideas' | 'batches' | 'evaluations' | 'library';

export const GROUP_OF: Record<ActivityKind, ActivityGroup> = {
  idea: 'ideas',
  version: 'ideas',
  batch: 'batches',
  release: 'batches',
  evaluation: 'evaluations',
  material: 'library',
  perfume: 'library',
  mix: 'library',
};

export interface ActivityEvent {
  id: string;
  kind: ActivityKind;
  at: string;
  title: string;
  detail?: string;
  href?: string;
}

export interface ActivitySource {
  formulas: { id: string; name: string; code: string; created_at: string }[];
  versions: { id: string; formula_id: string; version: number; created_at: string }[];
  batches: { id: string; number: string; product_name: string | null; created_at: string; released_at: string | null; formula_version_id: string | null }[];
  evaluations: { id: string; batch_id: string | null; timepoint_min: number; intensity: number | null; notes: string | null; created_at: string }[];
  materials: { id: string; name: string; created_at: string }[];
  perfumes: { id: string; name: string; house: string | null; created_at: string }[];
  mixes: { id: string; name: string; created_at: string }[];
}

const day = (iso: string) => iso.slice(0, 10);

export function buildActivity(src: ActivitySource, nl: boolean): ActivityEvent[] {
  const events: ActivityEvent[] = [];
  const formulaById = new Map(src.formulas.map((formula) => [formula.id, formula]));
  const versionById = new Map(src.versions.map((version) => [version.id, version]));
  const batchById = new Map(src.batches.map((batch) => [batch.id, batch]));

  for (const formula of src.formulas) {
    events.push({ id: `f${formula.id}`, kind: 'idea', at: formula.created_at, title: nl ? `Nieuw idee: ${formula.name}` : `New idea: ${formula.name}`, href: `/app/atelier/${formula.id}` });
  }
  for (const version of src.versions) {
    if (version.version <= 1) continue;
    const formula = formulaById.get(version.formula_id);
    if (!formula) continue;
    events.push({
      id: `v${version.id}`,
      kind: 'version',
      at: version.created_at,
      title: nl ? `Versie ${version.version} van ${formula.name}` : `Version ${version.version} of ${formula.name}`,
      href: `/app/atelier/${formula.id}?tab=lab&v=${version.version}`,
    });
  }
  for (const batch of src.batches) {
    const version = batch.formula_version_id ? versionById.get(batch.formula_version_id) : undefined;
    const name = batch.product_name ?? formulaById.get(version?.formula_id ?? '')?.name ?? batch.number;
    events.push({
      id: `b${batch.id}`,
      kind: 'batch',
      at: batch.created_at,
      title: nl ? `Batch gestart: ${name}` : `Batch started: ${name}`,
      detail: batch.number,
      href: `/app/batches/${batch.id}`,
    });
    if (batch.released_at) {
      events.push({
        id: `r${batch.id}`,
        kind: 'release',
        at: batch.released_at,
        title: nl ? `Klaar om te beoordelen: ${name}` : `Ready for review: ${name}`,
        detail: batch.number,
        href: `/app/batches/${batch.id}`,
      });
    }
  }
  for (const evaluation of src.evaluations) {
    const batch = evaluation.batch_id ? batchById.get(evaluation.batch_id) : undefined;
    const hours = evaluation.timepoint_min / 60;
    const when = hours >= 24 ? `${Math.round((hours / 24) * 10) / 10} ${nl ? 'd' : 'd'}` : `${Math.round(hours * 10) / 10} ${nl ? 'u' : 'h'}`;
    events.push({
      id: `e${evaluation.id}`,
      kind: 'evaluation',
      at: evaluation.created_at,
      title:
        hours === 0
          ? nl ? `Meteen beoordeeld: ${batch?.product_name ?? batch?.number ?? 'batch'}` : `Evaluated straight away: ${batch?.product_name ?? batch?.number ?? 'batch'}`
          : nl ? `Beoordeeld na ${when}: ${batch?.product_name ?? batch?.number ?? 'batch'}` : `Evaluated after ${when}: ${batch?.product_name ?? batch?.number ?? 'batch'}`,
      detail: [evaluation.intensity != null ? `${evaluation.intensity}/5` : null, evaluation.notes].filter(Boolean).join(', ') || undefined,
      href: batch ? `/app/batches/${batch.id}` : undefined,
    });
  }

  /* Grondstoffen komen vaak in groep binnen (startset, CSV): één regel per dag. */
  const materialDays = new Map<string, ActivitySource['materials']>();
  for (const material of src.materials) {
    const list = materialDays.get(day(material.created_at)) ?? [];
    list.push(material);
    materialDays.set(day(material.created_at), list);
  }
  for (const [date, list] of materialDays) {
    const latest = list.reduce((a, b) => (a.created_at > b.created_at ? a : b));
    events.push({
      id: `m${date}`,
      kind: 'material',
      at: latest.created_at,
      title:
        list.length === 1
          ? nl ? `Grondstof toegevoegd: ${latest.name}` : `Material added: ${latest.name}`
          : nl ? `${list.length} grondstoffen toegevoegd` : `${list.length} materials added`,
      detail: list.length > 1 ? list.slice(0, 4).map((m) => m.name).join(', ') + (list.length > 4 ? '…' : '') : undefined,
      href: list.length === 1 ? `/app/materials/edit/${latest.id}` : '/app/materials',
    });
  }
  for (const perfume of src.perfumes) {
    events.push({ id: `p${perfume.id}`, kind: 'perfume', at: perfume.created_at, title: nl ? `In je collectie: ${perfume.name}` : `Added to collection: ${perfume.name}`, detail: perfume.house ?? undefined, href: `/app/collection/edit/${perfume.id}` });
  }
  for (const mix of src.mixes) {
    events.push({ id: `x${mix.id}`, kind: 'mix', at: mix.created_at, title: nl ? `Mix bewaard: ${mix.name}` : `Mix saved: ${mix.name}`, href: `/app/mixlab?mix=${mix.id}` });
  }

  return events.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

/**
 * Aantal acties per dag over de laatste `days` dagen (oudste eerst), voor het activiteitsraster.
 * `dayOf` zet een tijdstip om naar de kalenderdag van de gebruiker (standaard UTC).
 */
export function activityDays(events: ActivityEvent[], days: number, today = new Date(), dayOf: (iso: string) => string = day): { date: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const event of events) counts.set(dayOf(event.at), (counts.get(dayOf(event.at)) ?? 0) + 1);
  const [y, m, d] = dayOf(today.toISOString()).split('-').map(Number);
  const out: { date: string; count: number }[] = [];
  for (let offset = days - 1; offset >= 0; offset--) {
    const date = new Date(Date.UTC(y, m - 1, d - offset)).toISOString().slice(0, 10);
    out.push({ date, count: counts.get(date) ?? 0 });
  }
  return out;
}

/** De langste reeks actieve dagen in het raster. */
export function bestStreak(daysList: { date: string; count: number }[]): number {
  let best = 0;
  let run = 0;
  for (const entry of daysList) {
    run = entry.count > 0 ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

/** Hoeveel dagen op rij (tot vandaag of gisteren) je iets deed in het lab. */
export function streak(daysList: { date: string; count: number }[]): number {
  let index = daysList.length - 1;
  if (index >= 0 && daysList[index].count === 0) index--; // vandaag nog niets gedaan breekt de reeks niet
  let run = 0;
  for (; index >= 0 && daysList[index].count > 0; index--) run++;
  return run;
}
