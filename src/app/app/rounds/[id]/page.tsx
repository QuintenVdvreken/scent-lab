import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/db/server';
import { readRound, type RoundInfo } from '@/lib/rounds';
import RoundSession, { type Strip, type RoundEval } from '@/components/rounds/RoundSession';
import { PageHeader } from '@/components/ui';

export const metadata = { title: 'Proefronde' };

export default async function RoundPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { l } = await getT();
  const nl = l === 'nl';
  const supabase = await createClient();

  const { data: rows } = await supabase
    .from('batches')
    .select('id,number,status,snapshot,formula_version_id')
    .contains('snapshot', { round: { id } });
  const batches = ((rows ?? []) as { id: string; number: string; status: string; snapshot: unknown; formula_version_id: string | null }[])
    .map((row) => ({ ...row, round: readRound(row.snapshot) as RoundInfo }))
    .filter((row) => row.round?.id === id)
    .sort((a, b) => (a.round.mod < b.round.mod ? -1 : 1));
  if (!batches.length) notFound();

  const versionIds = batches.map((b) => b.formula_version_id).filter((v): v is string => Boolean(v));
  const batchIds = batches.map((b) => b.id);
  const [{ data: versionRows }, { data: itemRows }, { data: evalRows }] = await Promise.all([
    supabase.from('formula_versions').select('id,formula_id,version').in('id', versionIds),
    supabase.from('batch_items').select('batch_id,material_id,planned_g,actual_g,materials(name,note_position,is_solvent)').in('batch_id', batchIds),
    supabase.from('evaluations').select('batch_id,timepoint_min,intensity,notes,created_at').in('batch_id', batchIds).order('created_at'),
  ]);
  const versions = new Map(((versionRows ?? []) as { id: string; formula_id: string; version: number }[]).map((v) => [v.id, v]));
  const formulaId = versions.get(batches[0].formula_version_id ?? '')?.formula_id ?? null;
  const { data: formula } = formulaId ? await supabase.from('formulas').select('id,name,code').eq('id', formulaId).single() : { data: null };

  const items = (itemRows ?? []) as unknown as { batch_id: string; material_id: string; planned_g: number; actual_g: number | null; materials: { name: string; note_position: string | null; is_solvent: boolean } | null }[];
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

  return (
    <>
      <PageHeader
        title={nl ? 'Proefronde' : 'Trial round'}
        sub={
          formula
            ? nl
              ? `${formula.name}, vanaf versie ${baseVersion}`
              : `${formula.name}, from version ${baseVersion}`
            : undefined
        }
      >
        {formula && (
          <p className="text-[13px] text-muted">
            <Link href="/app/atelier">Atelier</Link>
            {' / '}
            <Link href={`/app/atelier/${formula.id}?tab=lab`}>{formula.name}</Link>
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
        nl={nl}
      />
    </>
  );
}
