import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { scentChoices } from '@/lib/scentFamilies';
import { createClient } from '@/lib/supabase/server';
import { MATERIAL_COLS, analyse, resolveMaterials, type Line, type MaterialRow } from '@/lib/calc/atelier';
import { COLORS } from '@/lib/types';
import IdeaBrief from '@/components/IdeaBrief';
import IdeaBoard, { type IdeaBoardData } from '@/components/IdeaBoard';
import ScentIdeas, { type ScentIdeaData } from '@/components/ScentIdeas';
import BatchBoard, { type BoardItem } from '@/components/BatchBoard';
import { parseBoard } from '@/lib/batchcalc';
import { ButtonLink, Empty, PageHeader, Pill, cx, listCard, table, td, th } from '@/components/ui';

interface Version {
  id: string;
  version: number;
  notes: string | null;
  ifra_category: string;
  created_at: string;
}

const FLEX_HIDE = 'max-md:hidden';

export default async function IdeaPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const { t, l } = await getT();
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const { data: formula } = await supabase.from('formulas').select('id,code,name,status,created_at,board,scent_ideas').eq('id', id).single();
  if (!formula) notFound();

  const { data: versionRows } = await supabase
    .from('formula_versions')
    .select('id,version,notes,ifra_category,created_at')
    .eq('formula_id', id)
    .order('version');
  const versions = (versionRows ?? []) as Version[];
  if (!versions.length) notFound();

  const wanted = Number(sp.v);
  const version = versions.find((item) => item.version === wanted) ?? versions[versions.length - 1];
  const versionIds = versions.map((item) => item.id);

  const [{ data: items }, { data: materials }, { data: refs }, { data: batchRows }, { data: evalRows }, { data: profile }] = await Promise.all([
    supabase.from('formula_items').select('material_id,grams,flag').eq('version_id', version.id).order('position'),
    supabase.from('materials').select(MATERIAL_COLS),
    supabase.from('allergen_refs').select('cas,inci,threshold_leave_on,threshold_rinse_off'),
    supabase
      .from('batches')
      .select('id,number,status,target_g,created_at,snapshot')
      .in('formula_version_id', versionIds)
      .order('created_at', { ascending: false })
      .limit(40),
    supabase.from('evaluations').select('timepoint_min,intensity,notes,created_at').in('formula_version_id', versionIds).order('created_at', { ascending: false }).limit(3),
    supabase.from('profiles').select('currency,layout').single(),
  ]);

  const by = new Map(resolveMaterials((materials ?? []) as unknown as MaterialRow[]).map((material) => [material.id, material]));
  const lines: Line[] = (items ?? []).flatMap((item) => {
    const material = by.get(item.material_id as string);
    return material
      ? [{ key: item.material_id as string, material, grams: Number(item.grams), flag: (item.flag as 'strong' | 'weak' | null) ?? null }]
      : [];
  });

  const analysis = analyse(
    lines,
    version.ifra_category,
    (refs ?? []).map((reference) => ({
      cas: reference.cas as string,
      inci: reference.inci as string,
      thresholdLeaveOn: Number(reference.threshold_leave_on),
      thresholdRinseOff: Number(reference.threshold_rinse_off),
    })),
  );

  const totals = analysis.totals;
  const loc = l === 'nl' ? 'nl-BE' : 'en-GB';
  const fmt = (value: number, digits = 2) => value.toLocaleString(loc, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const when = (minutes: number) => {
    const hours = minutes / 60;
    if (hours >= 24) {
      const days = Math.round((hours / 24) * 10) / 10;
      return `${days} ${days === 1 ? t('day') : t('days')}`;
    }
    return `${Math.round(hours * 10) / 10} ${t('hours')}`;
  };
  const money = (value: number, digits = 2) => {
    try {
      return new Intl.NumberFormat(loc, {
        style: 'currency',
        currency: (profile?.currency as string) ?? 'EUR',
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      }).format(value);
    } catch {
      return fmt(value, digits);
    }
  };

  const over = analysis.ifra.results.filter((result) => result.status === 'over').length;
  const warn = analysis.ifra.results.filter((result) => result.status === 'warn').length;
  const unknown = analysis.ifra.results.filter((result) => result.status === 'unknown').length;
  const statusLabel: Record<string, string> = { draft: t('stDraft'), testing: t('stTesting'), approved: t('stApproved'), archived: t('stArchived') };
  const tiers = [
    ['top', 'noteTop'],
    ['heart', 'noteHeart'],
    ['base', 'noteBase'],
  ] as const;
  const sorted = lines.filter((line) => line.grams > 0).sort((a, b) => b.grams - a.grams);
  const color = (key: string) => COLORS[Math.max(0, sorted.findIndex((line) => line.key === key)) % COLORS.length];

  const batches = (batchRows ?? []) as { id: string; number: string; status: string; target_g: number | null; created_at: string; snapshot: { version?: number } | null }[];
  const batchIds = batches.map((batch) => batch.id);
  const { data: batchItems } = batchIds.length
    ? await supabase.from('batch_items').select('batch_id,actual_g').in('batch_id', batchIds)
    : { data: [] as { batch_id: string; actual_g: number | null }[] };

  const progress = new Map<string, { done: number; total: number }>();
  for (const item of (batchItems ?? []) as unknown as { batch_id: string; actual_g: number | null }[]) {
    const entry = progress.get(item.batch_id) ?? { done: 0, total: 0 };
    entry.total += 1;
    if (item.actual_g != null) entry.done += 1;
    progress.set(item.batch_id, entry);
  }

  const boardItems: BoardItem[] = batches
    .filter((batch) => batch.status !== 'rejected')
    .map((batch) => {
      const entry = progress.get(batch.id);
      return {
        id: batch.id,
        number: batch.number,
        name: formula.name,
        version: batch.snapshot?.version,
        status: batch.status,
        target: batch.target_g == null ? null : Number(batch.target_g),
        done: entry?.done ?? 0,
        total: entry?.total ?? 0,
      };
    });

  const evaluations = (evalRows ?? []) as { timepoint_min: number; intensity: number | null; notes: string | null; created_at: string }[];

  return (
    <>
      <PageHeader
        title={<>{formula.name} <Pill>{formula.code}</Pill></>}
        children={<p className="text-[13px] text-muted"><Link href="/app/atelier">{t('atTitle')}</Link></p>}
        sub={`${statusLabel[formula.status] ?? formula.status} · ${t('version')} ${version.version} · ${new Date(version.created_at).toLocaleDateString(loc)}`}
        actions={
          <>
            <ButtonLink href={`/app/atelier/${formula.id}/edit?v=${version.version}#make-batch`}>{t('batchNew')}</ButtonLink>
            <ButtonLink href={`/app/atelier/${formula.id}/edit?v=${version.version}`} variant="primary">
              {t('openEditor')}
            </ButtonLink>
          </>
        }
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          {/* Inspiratie en de geuren die je voor ogen hebt, naast elkaar: tekst links, noten rechts. */}
          <div className="grid items-stretch gap-4 md:grid-cols-2">
            <IdeaBrief versionId={version.id} initial={version.notes ?? ''} L={dict[l]} />
            <ScentIdeas
              formulaId={formula.id as string}
              initial={(formula.scent_ideas as ScentIdeaData | null) ?? { items: [] }}
              materials={(materials ?? []).map((material) => ({
                name: String(material.name),
                position: (material.note_position as string | null) ?? null,
                family: (material.family as string | null) ?? null,
              }))}
              L={dict[l]}
              locale={l}
              families={scentChoices(l)}
            />
          </div>

          <div className="mt-4">
            <IdeaBoard formulaId={formula.id as string} initial={(formula.board as IdeaBoardData | null) ?? { notes: [] }} L={dict[l]} />
          </div>

          <section className="mb-4 rounded-card border border-line bg-surface p-5 backdrop-blur-xl" aria-labelledby="sc">
            <div className="flex items-center justify-between gap-2">
              <h2 id="sc">{t('scentsTitle')}</h2>
              <Pill>{lines.length}</Pill>
            </div>

            {lines.length ? (
              <>
                <div className="mt-4 mb-4 grid gap-1.5">
                  {tiers.map(([tier, label]) => (
                    <div key={tier} className="mx-auto mb-2 w-full rounded-card bg-[linear-gradient(90deg,var(--fill),transparent)] px-3 py-2">
                      <small className="block text-[12px] font-medium text-muted">{t(label)}</small>
                      {analysis.pyramid[tier].length ? (
                        analysis.pyramid[tier].map((note) => (
                          <span key={note.key} className="mr-1 inline-block rounded-full border-[1.5px] bg-solid px-3 leading-[1.7]" style={{ borderColor: color(note.key) }}>
                            {note.name}
                          </span>
                        ))
                      ) : (
                        <span className="text-[12px] text-muted">{t('noNotes')}</span>
                      )}
                    </div>
                  ))}
                </div>

                <table className={cx(table, 'text-[13px]')}>
                  <thead>
                    <tr>
                      <th className={th}>{t('colMaterial')}</th>
                      <th className={th}>{t('colGrams')}</th>
                      <th className={th}>{t('concentrate')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sorted.slice(0, 10).map((line) => (
                      <tr key={line.key}>
                        <td className={td}>
                          <span className="mr-2 inline-block size-2 rounded-full align-middle" style={{ background: color(line.key) }} aria-hidden="true" />
                          {line.material.name}
                          {line.material.dilutionPct < 100 && <span className="text-muted"> · {line.material.dilutionPct}%</span>}
                        </td>
                        <td className={td}>{fmt(line.grams, 2)} g</td>
                        <td className={td}>{totals.totalGrams > 0 ? `${fmt((line.grams / totals.totalGrams) * 100, 1)}%` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {sorted.length > 10 && (
                  <p className="text-[12px] text-muted">
                    +{sorted.length - 10} · <Link href={`/app/atelier/${formula.id}/edit?v=${version.version}`}>{t('openEditor')}</Link>
                  </p>
                )}
              </>
            ) : (
              <Empty className="mt-4">
                <p>{t('noScents')}</p>
                <ButtonLink href={`/app/atelier/${formula.id}/edit`} variant="primary" className="mt-3">
                  {t('openEditor')}
                </ButtonLink>
              </Empty>
            )}
          </section>
        </div>

        <aside className="grid gap-4">
          <section className="rounded-card border border-line bg-surface p-5 backdrop-blur-xl">
            <h2 className="mb-3">{t('factsTitle')}</h2>
            <dl className="m-0">
              {[
                [t('concentrate'), `${fmt(totals.concentratePct, 1)}%`],
                [t('totalGrams'), `${fmt(totals.totalGrams, 1)} g`],
                [t('costPerMl'), analysis.cost.perMl != null ? money(analysis.cost.perMl, 3) : '—'],
                [t('costTitle'), money(analysis.cost.total)],
              ].map(([label, value], index) => (
                <div key={label} className={cx('flex justify-between gap-2 py-1.5', index < 3 && 'border-b border-line')}>
                  <dt className="m-0 text-[13px] text-muted">{label}</dt>
                  <dd className="m-0 font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3">
              <p className="mt-3 mb-1.5">
                <strong>{t('ifraTitle')}</strong> <Pill>{version.ifra_category}</Pill>
              </p>
              {analysis.ifra.results.length ? (
                <p className={cx('m-0', over ? 'text-danger' : warn ? 'text-[#B25E00]' : 'text-muted')}>
                  {over ? `${over} ${t('ifraOver').toLowerCase()}` : warn ? `${warn} ${t('ifraWarn').toLowerCase()}` : unknown ? `${unknown} ?` : '✓'}
                  {' · '}
                  <Link href={`/app/atelier/${formula.id}/edit?v=${version.version}`}>{t('openEditor')}</Link>
                </p>
              ) : (
                <p className="m-0 text-muted">{t('ifraNone')}</p>
              )}
            </div>
          </section>

          <section className="rounded-card border border-line bg-surface p-5 backdrop-blur-xl">
            <h2 className="mb-3">{t('evalTitle')}</h2>
            {evaluations.length ? (
              <ul className={`m-0 list-none p-0 ${listCard}`}>
                {evaluations.map((evaluation, index) => (
                  <li key={index} className="flex items-center justify-between gap-3 border-b border-line px-3 py-2 text-[13px] last:border-0">
                    <div className="min-w-0 flex-1">
                      <span>{when(evaluation.timepoint_min)}</span>
                      {evaluation.notes && <small className="block text-muted">{evaluation.notes}</small>}
                    </div>
                    {evaluation.intensity != null && <strong>{evaluation.intensity}/5</strong>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted">{t('evalEmpty')}</p>
            )}
          </section>

          {versions.length > 1 && (
            <section className="rounded-card border border-line bg-surface p-5 backdrop-blur-xl">
              <h2 className="mb-3">{t('version')}</h2>
              <ul className={`m-0 list-none p-0 ${listCard}`}>
                {versions
                  .slice()
                  .reverse()
                  .map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 border-b border-line px-3 py-2 text-[13px] last:border-0">
                      <Link href={`/app/atelier/${formula.id}?v=${item.version}`} className="flex-1">
                        {t('version')} {item.version}
                      </Link>
                      {item.id === version.id && <Pill>●</Pill>}
                    </li>
                  ))}
              </ul>
            </section>
          )}
        </aside>
      </div>

      <section className="mt-6 rounded-card border border-line bg-surface p-5 backdrop-blur-xl" aria-labelledby="bf">
        <div className="flex items-center justify-between gap-2">
          <h2 id="bf">{t('iterations')}</h2>
          <ButtonLink href="/app/batches" size="sm">
            {t('batchesTitle')}
          </ButtonLink>
        </div>
        <p className="mt-1 mb-3 text-[12px] text-muted">{t('iterationsHelp')}</p>
        {boardItems.length ? (
          <BatchBoard items={boardItems} L={dict[l]} loc={loc} variant="idea" board={parseBoard(profile?.layout)} />
        ) : (
          <p className="text-muted">{t('noBatchesFormula')}</p>
        )}
      </section>
    </>
  );
}
