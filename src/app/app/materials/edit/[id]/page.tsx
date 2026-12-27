import { titled } from '@/lib/site/meta';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getT } from '@/lib/i18n';
import { dict } from '@/lib/i18n/dict';
import { createClient } from '@/lib/db/server';
import { MATERIAL_COLS } from '@/lib/types/materials';
import type { MaterialRow, Tier } from '@/lib/types/materials';
import type { MaterialKind } from '@/lib/materials/pdfParse';
import MaterialForm from '@/components/materials/MaterialForm';
import { materialsHaveTags, parseFamilies, tagCounts } from '@/lib/materials/tags';
import MaterialStock, { type Lot } from '@/components/materials/MaterialStock';
import MaterialDilutions from '@/components/materials/MaterialDilutions';
import MaterialImpressions, { type Impression } from '@/components/materials/MaterialImpressions';
import { ScentPhotoCard } from '@/components/materials/ScentPhoto';
import { scentPhoto } from '@/lib/materials/photos';
import { effectiveIfra } from '@/lib/ifra/effective';
import { PageHeader, cx } from '@/components/ui';

export const generateMetadata = titled('matTitle');

export default async function EditMaterial({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ name?: string; pos?: string; family?: string; lookup?: string; kind?: string; returnTo?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { t, l } = await getT();
  const supabase = await createClient();

  let initial: MaterialRow | null = null;
  if (id !== 'new') {
    if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
    const { data } = await supabase.from('materials').select(MATERIAL_COLS).eq('id', id).single();
    if (!data) notFound();
    initial = data as unknown as MaterialRow;
  }

  /* Tags en eigen families: alleen als de database tags kent (migratie 0010). */
  const hasTags = await materialsHaveTags(supabase);
  const [{ data: tagRows }, { data: profile }] = await Promise.all([
    hasTags ? supabase.from('materials').select('id,tags') : Promise.resolve({ data: [] as { id: string; tags: string[] }[] }),
    supabase.from('profiles').select('layout,solvent').single(),
  ]);
  const ownTags = hasTags ? (((tagRows ?? []) as { id: string; tags: string[] | null }[]).find((r) => r.id === initial?.id)?.tags ?? []) : undefined;
  const tagSuggestions = tagCounts((tagRows ?? []) as { tags: string[] | null }[]).map((entry) => entry.tag);

  const [{ data: parents }, { data: lots }] = await Promise.all([
    supabase.from('materials').select('id,name').is('parent_id', null).order('name'),
    initial
      ? supabase
          .from('material_lots')
          .select('id,qty_g,lot_code,received_on,opened_on,expires_on')
          .eq('material_id', initial.id)
          .order('expires_on', { ascending: true, nullsFirst: false })
      : Promise.resolve({ data: [] as Lot[] }),
  ]);

  /* Verdunningen en indrukken horen bij de pure grondstof, ook op de pagina van een verdunning. */
  const rootId = initial && !initial.is_solvent ? (initial.parent_id ?? initial.id) : null;
  const [{ data: family }, { data: solventRows }, { data: impressionRows }] = rootId
    ? await Promise.all([
        supabase.from('materials').select('id,name,cas,odor_desc,dilution_pct,solvent,parent_id').or(`id.eq.${rootId},parent_id.eq.${rootId}`),
        supabase.from('materials').select('id,name').eq('is_solvent', true).order('name'),
        supabase.from('material_impressions').select('id,dilution_pct,minutes,intensity,words,created_at').eq('material_id', rootId).order('created_at', { ascending: false }),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const familyRows = (family ?? []) as { id: string; name: string; cas: string | null; odor_desc: string | null; dilution_pct: number; solvent: string | null; parent_id: string | null }[];
  const rootRow = familyRows.find((row) => row.id === rootId);
  const stockIds = [...familyRows.map((row) => row.id), ...((solventRows ?? []) as { id: string }[]).map((row) => row.id)];
  const { data: familyLots } = stockIds.length
    ? await supabase.from('material_lots').select('material_id,qty_g').in('material_id', stockIds)
    : { data: [] as { material_id: string; qty_g: number }[] };
  const stockOf = (materialId: string) => {
    const mine = (familyLots ?? []).filter((lot) => lot.material_id === materialId);
    return mine.length ? mine.reduce((total, lot) => total + Number(lot.qty_g ?? 0), 0) : null;
  };
  const dilutions = familyRows
    .filter((row) => row.parent_id === rootId)
    .map((row) => ({ id: row.id, name: row.name, pct: Number(row.dilution_pct), solvent: row.solvent, stock: stockOf(row.id) }));
  const nl = l === 'nl';
  const photo = initial ? scentPhoto(initial, rootRow) : null;
  /* Wat de app zelf al weet uit IFRA 51 (via het CAS-nummer, of via de pure grondstof): dan ontbreekt er niets. */
  const eff = initial ? effectiveIfra(initial, null) : null;
  const knownIfra = initial && eff && (initial.parent_id || eff.basis !== 'not_verified') ? { cat4: eff.limits?.['4'] ?? null } : null;

  const posPrefill: Tier | undefined =
    sp.pos === 'top' || sp.pos === 'heart' || sp.pos === 'base' ? sp.pos : undefined;
  const kindPrefill: MaterialKind | undefined = sp.kind === 'solvent' ? 'solvent' : undefined;
  const returnTo = sp.returnTo && sp.returnTo.startsWith('/app/') && !sp.returnTo.startsWith('//') ? sp.returnTo : undefined;

  const prefill =
    !initial && (sp.name || posPrefill || sp.family || kindPrefill)
      ? {
          name: sp.name?.trim().slice(0, 120) || undefined,
          pos: posPrefill,
          family: sp.family?.trim().slice(0, 60) || undefined,
          kind: kindPrefill,
          autoLookup: sp.lookup === '1' && Boolean(sp.name?.trim()),
        }
      : undefined;

  return (
    <>
      <PageHeader title={initial ? initial.name : t('matNew')}>
        <p className="mt-0.5 text-sm text-muted">
          <Link href="/app/materials" className="hover:text-ink hover:underline">
            {t('matTitle')}
          </Link>
          <span aria-hidden="true"> / </span>
          <span>{initial ? t('matEdit') : t('matNew')}</span>
          {initial?.cas && (
            <>
              <span aria-hidden="true"> · </span>
              <span className="font-mono text-xs tabular-nums">{initial.cas}</span>
            </>
          )}
        </p>
      </PageHeader>
      {/* Info links; voorraad en verdunningen rechts, op een smal scherm bovenaan. */}
      <div className={cx('grid max-w-[1200px] grid-cols-[minmax(0,1fr)] items-start gap-6', initial ? 'min-[1100px]:grid-cols-[minmax(0,1fr)_360px]' : 'max-w-[960px]')}>
        {initial && (
          <aside className={cx('grid grid-cols-[minmax(0,1fr)] items-start gap-4 min-[1100px]:sticky min-[1100px]:top-6 min-[1100px]:col-start-2 min-[1100px]:row-start-1', rootRow && 'md:max-[1099px]:grid-cols-2')}>
            {photo && <ScentPhotoCard photo={photo} nl={nl} className={rootRow && 'md:max-[1099px]:col-span-2'} />}
            {/* #m-stock is het doel van "Voorraad bijwerken" (batchcontrole); #stock blijft werken voor oude links. */}
            <div id="m-stock" className="scroll-mt-20">
              <span id="stock" className="block scroll-mt-20" aria-hidden="true" />
              <MaterialStock materialId={initial.id} lots={(lots ?? []) as unknown as Lot[]} L={dict[l]} locale={l} />
            </div>
            {rootRow && (
              <MaterialDilutions
                root={{ id: rootRow.id, name: rootRow.name, stock: stockOf(rootRow.id) }}
                dilutions={dilutions}
                solvents={((solventRows ?? []) as { id: string; name: string }[]).map((row) => ({ id: row.id, name: row.name, stock: stockOf(row.id) }))}
                defaultSolvent={String(profile?.solvent ?? 'ethanol')}
                lockedPct={initial.parent_id ? Number(initial.dilution_pct) : undefined}
                lockedSolvent={initial.parent_id ? initial.solvent : undefined}
                nl={nl}
              />
            )}
          </aside>
        )}
        <div className="min-w-0 min-[1100px]:col-start-1 min-[1100px]:row-start-1">
          <MaterialForm
            key={initial?.id ?? 'new'}
            L={dict[l]}
            locale={l}
            initial={initial}
            prefill={prefill}
            returnTo={returnTo}
            knownIfra={knownIfra}
            tags={ownTags}
            tagSuggestions={tagSuggestions}
            ownFamilies={parseFamilies(profile?.layout)}
            parents={(parents ?? []).filter((parent) => parent.id !== initial?.id) as { id: string; name: string }[]}
          />
          {rootRow && (
            <div className="mt-6">
              <MaterialImpressions
                materialId={rootRow.id}
                name={rootRow.name}
                impressions={(impressionRows ?? []) as unknown as Impression[]}
                levels={[100, ...dilutions.map((row) => row.pct)]}
                nl={nl}
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
