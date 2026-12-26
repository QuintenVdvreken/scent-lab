'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Plus } from 'lucide-react';
import { newMaterialHref } from '@/components/atelier/scentIdeasModel';
import ScentTile from '@/components/materials/ScentTile';
import { ScentPhotoCard } from '@/components/materials/ScentPhoto';
import { SCENT_GROUPS, byPhoto, knownScents } from '@/lib/materials/gallery';
import { photoLabel, type MotifKey } from '@/lib/materials/photos';
import { fill, kText } from '@/lib/i18n/wp/k';
import { makeFormat } from '@/lib/utils/format';
import type { MaterialRow } from '@/lib/types/materials';
import { Drawer, Empty } from '@/components/ui';

const LIST = 'm-0 list-none divide-y divide-line p-0';
const ROW = 'flex min-h-11 items-center justify-between gap-3 py-2 text-sm font-medium text-ink hover:text-accent-ink hover:no-underline';

/**
 * Alle geuren als foto's: in kleur wat je in huis hebt, vaal wat er nog meer kan. Een foto opent wat er zo ruikt.
 * `shown` volgt de filters van de lijst; `term` is null zodra een filter alleen over je eigen grondstoffen gaat.
 */
export default function ScentGallery({
  rows,
  shown,
  term,
  stock,
  tierLabels,
  nl,
}: {
  rows: MaterialRow[];
  shown: MaterialRow[];
  term: string | null;
  stock: Record<string, number>;
  tierLabels: Record<'top' | 'heart' | 'base', string>;
  nl: boolean;
}) {
  const k = kText(nl);
  const f = makeFormat(nl ? 'nl' : 'en');
  const [picked, setPicked] = useState<MotifKey | null>(null);
  const [open, setOpen] = useState(false);

  const all = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]);
  const owned = useMemo(() => byPhoto(rows, all), [rows, all]);
  const visible = useMemo(() => byPhoto(shown, all), [shown, all]);
  const bare = shown.filter((row) => !row.is_solvent).length - [...visible.values()].reduce((sum, list) => sum + list.length, 0);

  /** Wat je nog niet hebt hoort er alleen bij als je zoekterm erop past. */
  const possible = (motif: MotifKey) =>
    term !== null &&
    !owned.has(motif) &&
    [photoLabel(motif, nl), ...knownScents(motif, nl).map((scent) => scent.name)].some((text) => text.toLowerCase().includes(term));

  const groups = SCENT_GROUPS.map((group) => ({ ...group, motifs: group.motifs.filter((motif) => visible.has(motif) || possible(motif)) })).filter((group) => group.motifs.length);

  const mine = picked ? owned.get(picked) ?? [] : [];
  /* Op CAS én naam: zo telt "Limoneen" ook als je hem als "Limonene" hebt. */
  const have = new Set(rows.flatMap((row) => [row.name.toLowerCase(), row.cas]));
  const others = picked ? knownScents(picked, nl).filter((scent) => !have.has(scent.name.toLowerCase()) && !(scent.cas && have.has(scent.cas))) : [];

  return (
    <>
      {groups.length ? (
        <div className="space-y-7">
          {groups.map((group) => (
            <section key={group.key} aria-label={nl ? group.nl : group.en}>
              <h2 className="m-0 mb-3 text-md font-semibold text-ink">{nl ? group.nl : group.en}</h2>
              <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
                {group.motifs.map((motif) => {
                  const here = visible.get(motif);
                  return (
                    <ScentTile
                      key={motif}
                      motif={motif}
                      nl={nl}
                      dim={!here}
                      onClick={() => {
                        setPicked(motif);
                        setOpen(true);
                      }}
                    >
                      <span className="line-clamp-2 text-xs text-muted">{here ? here.map((row) => row.name).join(', ') : k.kGalNotYet}</span>
                    </ScentTile>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <Empty>
          <p className="m-0">{k.kGalNone}</p>
        </Empty>
      )}
      {bare > 0 && <p className="m-0 mt-5 text-xs text-muted">{bare === 1 ? k.kGalBare1 : fill(k.kGalBare, { n: bare })}</p>}

      <Drawer open={open} onClose={() => setOpen(false)} title={picked && <span className="block first-letter:uppercase">{photoLabel(picked, nl)}</span>}>
        {picked && (
          <>
            <ScentPhotoCard photo={picked} nl={nl} className="mb-5" />
            {mine.length > 0 && (
              <section className="mb-5">
                <h3 className="m-0 mb-1 text-sm font-semibold text-ink">{k.kGalMine}</h3>
                <ul className={LIST}>
                  {mine.map((row) => {
                    const position = row.note_position ?? all.get(row.parent_id ?? '')?.note_position;
                    return (
                      <li key={row.id}>
                        <Link href={`/app/materials/edit/${row.id}`} className={ROW}>
                          <span className="min-w-0">
                            <span className="block truncate">{row.name}</span>
                            <span className="block text-xs font-normal text-muted">
                              {[position && tierLabels[position], stock[row.id] != null && f.g(stock[row.id], { dp: 1 })].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                          <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {others.length > 0 && (
              <section>
                <h3 className="m-0 mb-1 text-sm font-semibold text-ink">{k.kGalOthers}</h3>
                <ul className={LIST}>
                  {others.map((scent) => (
                    <li key={scent.name}>
                      <Link href={newMaterialHref(scent, '/app/materials?view=photos')} className={ROW}>
                        <span className="min-w-0">
                          <span className="block truncate">{scent.name}</span>
                          <span className="block text-xs font-normal text-muted">{tierLabels[scent.position]}</span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 text-accent-ink">
                          <Plus className="size-3.5" aria-hidden="true" />
                          {k.kGalAdd}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </Drawer>
    </>
  );
}
