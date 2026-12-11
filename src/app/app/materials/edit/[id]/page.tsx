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
import { PageHeader } from '@/components/ui';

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
    supabase.from('profiles').select('layout').single(),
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
        <p className="mt-0.5 text-[13px] text-muted">
          <Link href="/app/materials" className="hover:text-ink hover:underline">
            {t('matTitle')}
          </Link>
          <span aria-hidden="true"> / </span>
          <span>{initial ? t('matEdit') : t('matNew')}</span>
          {initial?.cas && (
            <>
              <span aria-hidden="true"> · </span>
              <span className="font-mono text-[12px] tabular-nums">{initial.cas}</span>
            </>
          )}
        </p>
      </PageHeader>
      <MaterialForm
        key={initial?.id ?? 'new'}
        L={dict[l]}
        locale={l}
        initial={initial}
        prefill={prefill}
        returnTo={returnTo}
        tags={ownTags}
        tagSuggestions={tagSuggestions}
        ownFamilies={parseFamilies(profile?.layout)}
        parents={(parents ?? []).filter((parent) => parent.id !== initial?.id) as { id: string; name: string }[]}
      />
      {initial && (
        <div id="stock" className="mt-6 max-w-[960px] scroll-mt-20">
          <MaterialStock materialId={initial.id} lots={(lots ?? []) as unknown as Lot[]} L={dict[l]} locale={l} />
        </div>
      )}
    </>
  );
}
