import Link from 'next/link';
import { notFound } from 'next/navigation';
import { lumenReady } from '@/lib/ai/providers';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/db/server';
import { readRound, type RoundInfo } from '@/lib/rounds';
import { readAdds, readBase } from '@/lib/batches/add';
import { resolveBatchWorkflow, stageOf } from '@/lib/batches/calc';
import { mixInfoOf, tuneLog } from '@/lib/batches/mixInfo';
import { stageLabel } from '@/lib/batches/now';
import { maturationDay } from '@/lib/batches/overview';
import { todayIso } from '@/lib/batches/primary';
import { batchSchema } from '@/lib/batches/schema';
import { isFreshNote } from '@/lib/smell';
import { makeFormat } from '@/lib/utils/format';
import { glassOf, leftOf, round3, strengthOf } from '@/lib/batches/mix';
import { loadParts } from '@/lib/batches/parts';
import { asSnapshot } from '@/lib/batches/snapshot';
import { dict } from '@/lib/i18n/dict';
import { fill, kText } from '@/lib/i18n/wp/k';
import { parseAccountPrefs } from '@/lib/prefs';
import type { SplitStrip } from '@/components/rounds/SplitWeigh';
import type { BoardCard } from '@/components/rounds/VariantBoard';
import RoundSession, { type Strip, type RoundEval } from '@/components/rounds/RoundSession';
import { PageHeader } from '@/components/ui';

export async function generateMetadata() {
  const { l } = await getT();
  return { title: l === 'nl' ? 'Proefronde' : 'Trial round' };
}

export default async function RoundPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { l } = await getT();
  const nl = l === 'nl';
  const supabase = await createClient();

  const { maturationDays } = await batchSchema(supabase);
  const { data: rows } = await supabase
    .from('batches')
    .select(`id,number,status,snapshot,formula_version_id,ifra_category,label,maturation_until,locked${maturationDays ? ',maturation_days' : ''}`)
    .contains('snapshot', { round: { id } });
  const batches = ((rows ?? []) as unknown as BatchRow[])
    .map((row) => ({ ...row, round: readRound(row.snapshot) as RoundInfo }))
    .filter((row) => row.round?.id === id)
    .sort((a, b) => (a.round.mod < b.round.mod ? -1 : 1));
  if (!batches.length) notFound();

  const versionIds = batches.map((b) => b.formula_version_id).filter((v): v is string => Boolean(v));
  const batchIds = batches.map((b) => b.id);
  const [{ data: versionRows }, { data: itemRows }, { data: evalRows }] = await Promise.all([
    supabase.from('formula_versions').select('id,formula_id,version').in('id', versionIds),
    supabase.from('batch_items').select('id,batch_id,material_id,planned_g,actual_g,materials(name,note_position,is_solvent)').in('batch_id', batchIds),
    supabase.from('evaluations').select('batch_id,timepoint_min,intensity,notes,created_at').in('batch_id', batchIds).order('created_at'),
  ]);
  const versions = new Map(((versionRows ?? []) as { id: string; formula_id: string; version: number }[]).map((v) => [v.id, v]));
  const formulaId = versions.get(batches[0].formula_version_id ?? '')?.formula_id ?? null;
  const { data: formula } = formulaId ? await supabase.from('formulas').select('id,name,code').eq('id', formulaId).single() : { data: null };

  const items = (itemRows ?? []) as unknown as { id: string; batch_id: string; material_id: string; planned_g: number; actual_g: number | null; materials: { name: string; note_position: string | null; is_solvent: boolean } | null }[];
  const strips: Strip[] = batches.map((b) => {
    const mine = items.filter((item) => item.batch_id === b.id);
    return {
      batchId: b.id,
      number: b.number,
      mod: b.round.mod,
      change: b.round.change,
      version: versions.get(b.formula_version_id ?? '')?.version ?? null,
      status: b.status,
      weighed: mine.length > 0 && mine.every((item) => item.actual_g != null),
      items: mine.map((item) => ({ material_id: item.material_id, name: item.materials?.name ?? '?', planned_g: Number(item.planned_g) })),
    };
  });
  const round = batches[0].round;
  const baseVersion = strips[0]?.version;
  const split = round.split ? await loadSplit(supabase, batches, items, (evalRows ?? []) as RoundEval[], (b) => versions.get(b ?? '') ?? null, Boolean(round.solo), l) : null;
  const k = kText(nl);

  return (
    <>
      <PageHeader
        title={split ? k.kVariants : nl ? 'Proefronde' : 'Trial round'}
        sub={
          split
            ? fill(k.kSwFrom, { number: split.parent.number })
            : formula
              ? nl
                ? `${formula.name}, vanaf versie ${baseVersion}`
                : `${formula.name}, from version ${baseVersion}`
              : undefined
        }
      >
        {formula && (
          <p className="text-sm text-muted">
            <Link href="/app/atelier">Atelier</Link>
            {' / '}
            <Link href={`/app/atelier/${formula.id}?tab=lab`}>{formula.name}</Link>
            {split && (
              <>
                {' / '}
                <Link href={`/app/batches/${split.parent.id}`}>{split.parent.number}</Link>
              </>
            )}
          </p>
        )}
      </PageHeader>
      <RoundSession
        roundId={id}
        formulaId={formulaId}
        strips={strips}
        dippedAt={round.dipped_at ?? null}
        winner={round.winner ?? null}
        evaluations={(evalRows ?? []) as RoundEval[]}
        split={split}
        nl={nl}
      />
    </>
  );
}

interface BatchRow {
  id: string;
  number: string;
  status: string;
  snapshot: unknown;
  formula_version_id: string | null;
  ifra_category: string;
  label: { finished_at?: string | null } | null;
  maturation_until: string | null;
  maturation_days?: number | null;
  locked: boolean;
}
type Row = { id: string; batch_id: string; material_id: string; planned_g: number; actual_g: number | null; materials: { name: string } | null };

/** Het weegblad van een splitsing: per variant wat je overgiet en wat erbij komt, en wat er in het glas overblijft. */
async function loadSplit(s: Awaited<ReturnType<typeof createClient>>, batches: (BatchRow & { round: RoundInfo })[], items: Row[], evals: RoundEval[], versionOf: (id: string | null) => { formula_id: string; version: number } | null, solo: boolean, l: 'nl' | 'en') {
  const base = readBase(batches[0].snapshot);
  if (!base) return null;
  const [{ data: parent }, { data: parentItems }, parts, { data: profile }] = await Promise.all([
    s.from('batches').select('snapshot').eq('id', base.batch_id).maybeSingle(),
    s.from('batch_items').select('id,material_id,planned_g,actual_g').eq('batch_id', base.batch_id),
    loadParts(s, base.batch_id),
    s.from('profiles').select('weigh_mode,layout,ai_enabled').single(),
  ]);
  const glass = glassOf((parentItems ?? []) as Omit<Row, 'batch_id' | 'materials'>[], asSnapshot(parent?.snapshot));
  const strips: SplitStrip[] = batches.map((batch) => {
    const snap = asSnapshot(batch.snapshot);
    const mine = readBase(snap)!;
    const from = new Set(mine.item_ids);
    const carriers = new Set((snap.items ?? []).flatMap((item) => (item.carrier && item.item_id ? [item.item_id] : [])));
    const rows = items.filter((item) => item.batch_id === batch.id);
    const poured = rows.filter((row) => from.has(row.id));
    const sum = (list: Row[], key: 'planned_g' | 'actual_g') => round3(list.reduce((a, row) => a + Number(row[key]), 0));
    return {
      batchId: batch.id,
      mod: batch.round.mod,
      change: batch.round.change,
      pour: { planned: sum(poured, 'planned_g'), actual: mine.poured_at ? sum(poured, 'actual_g') : null, oil: sum(poured.filter((row) => !carriers.has(row.id)), 'planned_g') },
      pct: snap.product?.pct ?? null,
      lines: rows
        .filter((row) => !from.has(row.id))
        .map((row) => ({ id: row.id, material_id: row.material_id, name: row.materials?.name ?? '?', planned_g: Number(row.planned_g), actual_g: row.actual_g == null ? null : Number(row.actual_g), carrier: carriers.has(row.id) })),
    };
  });
  const prefs = parseAccountPrefs(profile?.layout);
  const defaultDays = prefs.defaultMaturationDays ?? 28;

  /* Is alles een eerste keer gewogen, dan gaat elke variant zijn eigen weg. */
  const started = (batch: BatchRow) => batch.status !== 'planned' || readAdds(batch.snapshot).length > 0;
  let board: { cards: BoardCard[]; defaultDays: number; aiEnabled: boolean; L: Record<string, string> } | null = null;
  if (!solo && batches.every(started)) {
    const f = makeFormat(l);
    const k = kText(l === 'nl');
    const today = todayIso();
    const own = await Promise.all(batches.map((batch) => loadParts(s, batch.id)));
    const { stages } = resolveBatchWorkflow({ profileLayout: profile?.layout, formulaBoardStages: null, batchLabel: null });
    const cards = batches.map((batch, i): BoardCard => {
      const snap = asSnapshot(batch.snapshot);
      const rows = items.filter((item) => item.batch_id === batch.id).map((row) => ({ ...row, planned_g: Number(row.planned_g), actual_g: row.actual_g == null ? null : Number(row.actual_g) }));
      const names = new Map(rows.map((row) => [row.material_id, row.materials?.name ?? '?']));
      const nameOf = (id: string) => names.get(id)!;
      const mine = glassOf(rows, snap);
      const stage = stageOf(batch.status, batch.label);
      const version = versionOf(batch.formula_version_id);
      const rowOf = new Map(rows.map((row) => [row.id, row]));
      const notes = evals.filter((e) => e.batch_id === batch.id && isFreshNote(e.timepoint_min, null));
      return {
        batchId: batch.id,
        number: batch.number,
        mod: batch.round.mod,
        change: batch.round.change,
        made: `${f.g(mine.total, { dp: 3 })} · ${mine.carrier > 0 ? f.pct(strengthOf(mine.oil, mine.carrier), 1) : k.kBoardOilOnly}`,
        stage: batch.status === 'rejected' ? dict[l].bsRejected : stageLabel(stage!, stages, dict[l]),
        state: batch.locked || batch.status === 'rejected' ? 'later' : stage === 'planned' ? 'weigh' : stage === 'weighed' ? 'ready' : 'later',
        day: stage === 'macerating' && batch.maturation_until ? maturationDay(batch.maturation_until, batch.maturation_days ?? null, today, defaultDays) : null,
        log: tuneLog(snap, rowOf, notes, nameOf, l),
        picked: batch.round.winner === batch.id,
        info: mixInfoOf({ batch, items: rows.length, glass: mine, snap, left: leftOf(mine.total, own[i]), split: own[i].length > 0, nameOf, presets: prefs.concentrations, formulaId: version?.formula_id ?? null, version: version?.version ?? null, weighMode: String(profile?.weigh_mode) }),
      };
    });
    board = { cards, defaultDays, aiEnabled: (profile?.ai_enabled ?? true) && lumenReady(), L: dict[l] };
  }
  return {
    parent: { id: base.batch_id, number: base.number },
    strips,
    left: leftOf(glass.total, parts),
    tolerance: prefs.tolerancePct ?? 1,
    step: profile?.weigh_mode === 'g2' ? 0.01 : 0.001,
    solo,
    board,
    L: { ok: dict[l].devOk, warn: dict[l].devWarn, over: dict[l].devOver },
  };
}
