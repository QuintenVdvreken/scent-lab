'use client';

import { useId, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, Plus } from 'lucide-react';
import { newMaterialHref } from '@/components/atelier/scentIdeasModel';
import ScentTile from '@/components/materials/ScentTile';
import { ScentPhotoCard } from '@/components/materials/ScentPhoto';
import { SCENT_GROUPS, byPhoto } from '@/lib/materials/gallery';
import { galleryRows, knownScents } from '@/lib/materials/known';
import { photoLabel, type MotifKey } from '@/lib/materials/photos';
import { fill, kText } from '@/lib/i18n/wp/k';
import { makeFormat } from '@/lib/utils/format';
import type { MaterialRow } from '@/lib/types/materials';
import { Button, Drawer, Empty, chipClass, cx } from '@/components/ui';

const LIST = 'm-0 list-none divide-y divide-line p-0';
const ROW = 'flex min-h-11 items-center justify-between gap-3 py-2 text-sm font-medium text-ink hover:text-accent-ink hover:no-underline';

/**
 * Alle geuren als foto's: in kleur wat je in huis hebt, vaal wat er nog meer kan. Een foto opent wat er zo ruikt.
 * `shown` volgt alle filters van de lijst, `unsearched` dezelfde zonder het zoekwoord. Wat je nog niet hebt volgt plek en familie,
 * en valt alleen weg als een filter over je eigen grondstoffen gaat (`ownOnly`).
 */
export default function ScentGallery({
  rows,
  shown,
  unsearched,
  term,
  pos,
  fam,
  ownOnly,
  onList,
  stock,
  tierLabels,
  nl,
}: {
  rows: MaterialRow[];
  shown: MaterialRow[];
  unsearched: MaterialRow[];
  term: string;
  pos: string;
  fam: string;
  ownOnly: boolean;
  /** Naar de lijst, met dezelfde filters. */
  onList: () => void;
  stock: Record<string, number>;
  tierLabels: Record<'top' | 'heart' | 'base', string>;
  nl: boolean;
}) {
  const k = kText(nl);
  const f = makeFormat(nl ? 'nl' : 'en');
  const id = useId();
  const [picked, setPicked] = useState<MotifKey | null>(null);
  const [open, setOpen] = useState(false);

  const all = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]);
  const owned = useMemo(() => byPhoto(rows, all), [rows, all]);
  const matched = useMemo(() => byPhoto(shown, all), [shown, all]);
  const loose = useMemo(() => byPhoto(unsearched, all), [unsearched, all]);
  const bare = shown.filter((row) => !row.is_solvent).length - [...matched.values()].reduce((sum, list) => sum + list.length, 0);

  const query = { term, pos, fam, ownOnly, owned, matched, unsearched: loose };
  const groups = SCENT_GROUPS.map((group) => ({
    ...group,
    tiles: group.motifs.flatMap((motif) => {
      const here = galleryRows(motif, query);
      return here ? [{ motif, here }] : [];
    }),
  })).filter((group) => group.tiles.length);

  const mine = picked ? owned.get(picked) ?? [] : [];
  /* Op CAS én naam: zo telt "Limoneen" ook als je hem als "Limonene" hebt. */
  const have = new Set(rows.flatMap((row) => [row.name.toLowerCase(), row.cas]));
  /* Alleen de foto zelf ("Cherry", zonder stof erachter) heeft geen zin meer als je al iets hebt dat zo ruikt. */
  const others = picked ? knownScents(picked, nl).filter((scent) => (scent.cas ? !have.has(scent.cas) && !have.has(scent.name.toLowerCase()) : !mine.length)) : [];

  const jump = (key: string) => {
    const heading = document.getElementById(`${id}-${key}`)!;
    heading.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    heading.focus({ preventScroll: true });
  };

  return (
    <>
      {groups.length ? (
        <div className="space-y-7">
          {groups.length > 1 && (
            <nav aria-label={k.kGalJump} className="mb-4 flex gap-1.5 overflow-x-auto py-1.5 [scrollbar-width:none] max-md:sticky max-md:top-12 max-md:z-30 max-md:-mx-4 max-md:border-b max-md:border-line/60 max-md:bg-app max-md:px-4">
              {groups.map((group) => (
                <button key={group.key} type="button" onClick={() => jump(group.key)} className={cx(chipClass(false), 'shrink-0 pointer-coarse:h-11')}>
                  {nl ? group.nl : group.en}
                </button>
              ))}
            </nav>
          )}
          {groups.map((group) => (
            <section key={group.key} aria-labelledby={`${id}-${group.key}`}>
              <h2 id={`${id}-${group.key}`} tabIndex={-1} className="m-0 mb-3 scroll-mt-32 md:scroll-mt-6 text-md font-semibold text-ink outline-none">
                {nl ? group.nl : group.en}
              </h2>
              <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
                {group.tiles.map(({ motif, here }) => (
                  <ScentTile
                    key={motif}
                    motif={motif}
                    nl={nl}
                    dim={!here.length}
                    onClick={() => {
                      setPicked(motif);
                      setOpen(true);
                    }}
                  >
                    <span className="line-clamp-2 text-xs text-muted">{here.length ? here.map((row) => row.name).join(', ') : k.kGalNotYet}</span>
                  </ScentTile>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <Empty>
          {bare > 0 ? (
            <>
              <p className="mt-0 mb-4">{bare === 1 ? k.kGalOnlyBare1 : fill(k.kGalOnlyBare, { n: bare })}</p>
              <Button onClick={onList}>{k.kGalToList}</Button>
            </>
          ) : (
            <p className="m-0">{k.kGalNone}</p>
          )}
        </Empty>
      )}
      {bare > 0 && groups.length > 0 && <p className="m-0 mt-5 text-xs text-muted">{bare === 1 ? k.kGalBare1 : fill(k.kGalBare, { n: bare })}</p>}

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
                      <Link href={newMaterialHref({ ...scent, ...(!scent.cas && { lookup: false }) }, '/app/materials?view=photos')} className={ROW}>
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
