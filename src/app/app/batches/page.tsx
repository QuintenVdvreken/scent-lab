import { titled } from '@/lib/site/meta';
import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import BatchBoard, { type BoardItem } from '@/components/batches/BatchBoard';
import NewBatchButton, { type BatchIdea } from '@/components/batches/NewBatchButton';
import { BatchWorkflowButton } from '@/components/batches/BatchWorkflowDialog';
import { parseBoard, parseStageModules, type BatchStageLabelHint } from '@/lib/batches/calc';
import { batchNext, weighCounts } from '@/lib/batches/overview';
import { todayIso } from '@/lib/batches/primary';
import { baseIds } from '@/lib/batches/add';
import { foldBase } from '@/lib/batches/mix';
import { batchSchema } from '@/lib/batches/schema';
import { parseAccountPrefs } from '@/lib/prefs';
import { loadSmellMany } from '@/lib/smell';
import { ButtonLink, Empty, PageHeader, Pill, listCard } from '@/components/ui';

interface Batch {
  id: string;
  number: string;
  product_name: string | null;
  status: string;
  target_g: number | null;
  snapshot: { formula_name?: string; version?: number } | null;
  label: BatchStageLabelHint | null;
  maturation_until: string | null;
}

export const generateMetadata = titled('batchesTitle');

export default async function BatchesPage() {
  const { t, l } = await getT();
  const supabase = await createClient();

  const [{ data }, { data: profile }, { data: formulaRows }, { data: itemRows }] = await Promise.all([
    supabase.from('batches').select('id,number,product_name,status,target_g,snapshot,label,maturation_until').order('created_at', { ascending: false }),
    supabase.from('profiles').select('layout').single(),
    supabase.from('formulas').select('id,code,name,status,created_at,updated_at,formula_versions(id,version)').neq('status', 'archived'),
    supabase.from('formula_items').select('version_id,grams'),
  ]);

  /* Voor "Nieuwe batch": elk lopend idee met zijn laatste versie, laatst aangeraakt bovenaan. */
  const linesPer = new Map<string, number>();
  for (const item of (itemRows ?? []) as { version_id: string; grams: number | null }[]) {
    if (Number(item.grams ?? 0) > 0) linesPer.set(item.version_id, (linesPer.get(item.version_id) ?? 0) + 1);
  }
  const ideas: BatchIdea[] = ((formulaRows ?? []) as unknown as {
    id: string;
    code: string;
    name: string;
    status: string;
    created_at: string;
    updated_at: string | null;
    formula_versions: { id: string; version: number }[];
  }[])
    .filter((formula) => formula.status !== 'archived')
    .sort((a, b) => (b.updated_at ?? b.created_at).localeCompare(a.updated_at ?? a.created_at))
    .flatMap((formula) => {
      const latest = formula.formula_versions.slice().sort((a, b) => b.version - a.version)[0];
      return latest
        ? [{ id: formula.id, code: formula.code, name: formula.name, status: formula.status, version: latest.version, lines: linesPer.get(latest.id) ?? 0 }]
        : [];
    });

  const rows = (data ?? []) as unknown as Batch[];
  const ids = rows.map((batch) => batch.id);
  /* Dezelfde telling als de batchpagina: regels met een geplande hoeveelheid, in de volgorde van de batch (B6). */
  const lineQuery = () => supabase.from('batch_items').select('id,batch_id,planned_g,actual_g').in('batch_id', ids);
  const { data: lineData } = ids.length
    ? (await batchSchema(supabase)).position
      ? await lineQuery().order('position')
      : await lineQuery()
    : { data: [] as { batch_id: string; planned_g: number | null; actual_g: number | null }[] };

  const fromBase = baseIds(rows);
  const linesPerBatch = new Map<string, { planned_g: number | null; actual_g: number | null }[]>();
  for (const line of (lineData ?? []) as unknown as { batch_id: string; planned_g: number | null; actual_g: number | null }[]) {
    linesPerBatch.set(line.batch_id, [...(linesPerBatch.get(line.batch_id) ?? []), line]);
  }
  const progress = new Map([...linesPerBatch].map(([id, list]) => [id, weighCounts(foldBase(list, fromBase))]));
  /* Rijpende batches: dezelfde dagtelling en hetzelfde ruikmoment als het Nu-paneel. */
  const smell = await loadSmellMany(
    supabase,
    rows.filter((batch) => batch.status === 'maturing').map((batch) => batch.id),
  );
  const today = todayIso();
  const defaultDays = parseAccountPrefs(profile?.layout).defaultMaturationDays ?? undefined;

  const items: BoardItem[] = rows
    .filter((batch) => batch.status !== 'rejected')
    .map((batch) => {
      const entry = progress.get(batch.id);
      const next = batchNext(batch, {
        today,
        maturationDays: smell.maturationDays[batch.id] ?? null,
        evals: smell.evals[batch.id] ?? [],
        weigh: entry ?? { done: 0, total: 0, next: null },
        defaultDays,
      });
      return {
        id: batch.id,
        number: batch.number,
        name: batch.snapshot?.formula_name ?? batch.product_name ?? batch.number,
        version: batch.snapshot?.version,
        status: batch.status,
        label: batch.label,
        target: batch.target_g == null ? null : Number(batch.target_g),
        done: entry?.done ?? 0,
        total: entry?.total ?? 0,
        maturationUntil: batch.maturation_until,
        next: entry?.next ?? null,
        dayOf: next.dayOf,
        smellDue: next.smellDue,
      };
    });

  const board = parseBoard(profile?.layout);
  const stageModules = parseStageModules(profile?.layout);
  const rejected = rows.filter((batch) => batch.status === 'rejected');

  return (
    <>
      <PageHeader
        title={t('batchesTitle')}
        actions={
          <>
            <BatchWorkflowButton stages={board} modules={stageModules} L={dict[l]} />
            {items.length > 0 && (
              <NewBatchButton ideas={ideas} label={t('newBatch')} nl={l === 'nl'} />
            )}
          </>
        }
      />

      {items.length ? (
        <BatchBoard items={items} L={dict[l]} loc={l === 'nl' ? 'nl-BE' : 'en-GB'} board={board} />
      ) : (
        <Empty className="max-w-[520px]">
          {/* Eén zin en één knop. Heb je al een idee met een formule, dan begin je meteen een batch. */}
          <p>{t('boardEmpty')}</p>
          <div className="mt-4">
            {ideas.some((idea) => idea.lines > 0) ? (
              <NewBatchButton ideas={ideas} label={t('newBatch')} nl={l === 'nl'} />
            ) : (
              <ButtonLink href="/app/atelier" variant="primary">
                {t('batchGoAtelier')}
              </ButtonLink>
            )}
          </div>
        </Empty>
      )}

      {rejected.length > 0 && (
        <section className="card mt-6 rounded-card p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2>{t('bsRejected')}</h2>
            <Pill>{rejected.length}</Pill>
          </div>
          <ul className={`m-0 list-none p-0 ${listCard}`}>
            {rejected.map((batch) => (
              <li key={batch.id} className="border-b border-line last:border-0">
                <Link href={`/app/batches/${batch.id}`} className="flex items-center gap-3 px-3 py-2 no-underline hover:bg-fill">
                  <span className="font-mono text-sm text-accent-ink">{batch.number}</span>
                  <span className="min-w-0 flex-1">{batch.snapshot?.formula_name ?? batch.product_name ?? ''}</span>
                  <span className="text-xs text-muted">{t('bsRejected')}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
