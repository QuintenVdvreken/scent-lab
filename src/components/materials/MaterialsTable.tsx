'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useToast } from '@/components/common/useToast';
import { deleteMaterial, restoreMaterial, makeDilution } from '@/app/actions/formulas';
import { SCENT_FAMILIES, scentKey, scentLabel } from '@/lib/materials/families';
import type { Locale } from '@/lib/utils/i18n/dict';
import type { MaterialRow } from '@/lib/types/materials';
import { Button, ButtonLink, Empty, Input, Select, cx, listCard, table, td, th, toolbar } from '@/components/ui';

type SortKey = 'name' | 'strength' | 'price';
interface Initial {
  q: string;
  pos: string;
  fam: string;
  sort: SortKey;
  dir: 'asc' | 'desc';
}

const HIDE_MD = 'max-md:hidden';
const HIDE_SM = 'max-sm:hidden';
const tagButton = 'rounded-full bg-tint px-3 py-0.5 text-[13px] text-accent-ink';
const menuLink = 'flex w-full items-center rounded-control px-2.5 py-2 text-left text-[13px] hover:bg-fill';

export default function MaterialsTable({
  rows,
  L,
  category,
  stock,
  initial,
  loadError,
  locale,
}: {
  rows: MaterialRow[];
  L: Record<string, string>;
  category: string;
  stock: Record<string, number>;
  initial: Initial;
  loadError?: boolean;
  locale: Locale;
}) {
  const { flash, node } = useToast();
  const [q, setQ] = useState(initial.q);
  const [pos, setPos] = useState(initial.pos);
  const [fam, setFam] = useState(initial.fam);
  const [sort, setSort] = useState<SortKey>(initial.sort);
  const [dir, setDir] = useState(initial.dir);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [dilution, setDilution] = useState<Record<string, string>>({});

  const byId = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]);
  const visible = rows.filter((row) => !hidden.has(row.id));

  const ownPrice = (row: MaterialRow) => (row.price != null && row.pack_g ? row.price / row.pack_g : null);
  const pricePerGram = (row: MaterialRow): number | null => {
    const own = ownPrice(row);
    if (own != null) return own;
    const parent = row.parent_id ? byId.get(row.parent_id) : undefined;
    const parentPrice = parent ? ownPrice(parent) : null;
    return parentPrice != null ? (parentPrice * row.dilution_pct) / 100 : null;
  };

  /* Een verdunning erft de geurfamilie van het moedermateriaal, net als positie en sterkte. */
  const familyOf = (row: MaterialRow) => scentKey(row.family) || scentKey(row.parent_id ? byId.get(row.parent_id)?.family : '');

  /* Vrije invoer van vroeger blijft filterbaar, ook als de familie niet in de vaste lijst staat. */
  const familyOptions = useMemo(() => {
    const extra = new Set<string>();
    for (const row of rows) {
      const key = familyOf(row);
      if (key && !SCENT_FAMILIES.some((family) => family.key === key)) extra.add(key);
    }
    return [
      ...SCENT_FAMILIES.map((family) => ({ key: family.key, label: locale === 'nl' ? family.nl : family.en })),
      ...[...extra].sort().map((key) => ({ key, label: scentLabel(key, locale) })),
    ];
  }, [rows, locale, byId]);

  const familyLabel = (key: string) => familyOptions.find((family) => family.key === key)?.label ?? key;

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    const matches = (row: MaterialRow) =>
      `${row.name} ${row.cas ?? ''} ${row.inci ?? ''} ${row.odor_desc ?? ''} ${scentLabel(
        row.family ?? (row.parent_id ? byId.get(row.parent_id)?.family : ''),
        locale,
      )}`
        .toLowerCase()
        .includes(term);

    const filtered = visible.filter(
      (row) => (!pos || (row.note_position ?? '') === pos) && (!fam || familyOf(row) === fam) && (!term || matches(row)),
    );
    const value = (row: MaterialRow) =>
      sort === 'name' ? row.name.toLowerCase() : sort === 'strength' ? (row.strength ?? -1) : (pricePerGram(row) ?? -1);
    return [...filtered].sort((a, b) => (value(a) < value(b) ? -1 : value(a) > value(b) ? 1 : 0) * (dir === 'asc' ? 1 : -1));
  }, [visible, q, pos, fam, sort, dir, locale, byId]);

  const syncUrl = (next: { q?: string; pos?: string; fam?: string; sort?: SortKey; dir?: 'asc' | 'desc' }) => {
    const params = new URLSearchParams();
    const value = { q, pos, fam, sort, dir, ...next };
    if (value.q) params.set('q', value.q);
    if (value.pos) params.set('pos', value.pos);
    if (value.fam) params.set('fam', value.fam);
    if (value.sort !== 'name') params.set('sort', value.sort);
    if (value.dir !== 'asc') params.set('dir', value.dir);
    window.history.replaceState(null, '', params.size ? `?${params}` : window.location.pathname);
  };

  const toggleSort = (key: SortKey) => {
    const nextDir = sort === key && dir === 'asc' ? 'desc' : 'asc';
    setSort(key);
    setDir(nextDir);
    syncUrl({ sort: key, dir: nextDir });
  };
  const ariaSort = (key: SortKey) =>
    (sort === key ? (dir === 'asc' ? 'ascending' : 'descending') : 'none') as 'ascending' | 'descending' | 'none';
  const arrow = (key: SortKey) => (sort === key ? (dir === 'asc' ? ' ▲' : ' ▼') : '');
  const sortLabel = (key: SortKey) => (key === 'name' ? L.colName : key === 'strength' ? L.colStrength : L.colPriceG);
  const wipeFilters = () => {
    setQ('');
    setPos('');
    setFam('');
    syncUrl({ q: '', pos: '', fam: '' });
  };

  const unhide = (id: string) =>
    setHidden((current) => {
      const next = new Set(current);
      next.delete(id);
      return next;
    });

  const remove = async (row: MaterialRow) => {
    setHidden((current) => new Set(current).add(row.id));
    const result = await deleteMaterial(row.id);
    if (!result.ok) {
      unhide(row.id);
      return flash(result.inUse ? L.inUse.replace('{name}', row.name) : L.errSave);
    }
    flash(L.deleted.replace('{name}', row.name), {
      label: L.undoAction,
      run: async () => {
        await restoreMaterial(row);
        unhide(row.id);
      },
    });
  };

  const dilute = async (row: MaterialRow) => {
    const pct = Number((dilution[row.id] ?? '').replace(',', '.'));
    const result = await makeDilution(row.id, pct);
    flash(result.ok ? L.dilDone.replace('{name}', result.name ?? '') : L.errMatPct);
  };

  const filtered = Boolean(q.trim() || pos || fam);

  if (loadError) {
    return (
      <Empty role="alert">
        <p>{L.matLoadError}</p>
        <Button className="mt-3" onClick={() => window.location.reload()}>
          {L.matReload}
        </Button>
      </Empty>
    );
  }

  if (!visible.length) {
    return (
      <Empty>
        <p>{L.matEmpty}</p>
      </Empty>
    );
  }

  return (
    <>
      <div className={toolbar}>
        <div>
          <label className="sr-only" htmlFor="mq">
            {L.matSearch}
          </label>
          <Input
            id="mq"
            type="text"
            placeholder={L.matSearch}
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
              syncUrl({ q: event.target.value });
            }}
            className="min-w-[280px] max-sm:min-w-0"
          />
        </div>
        <div>
          <label className="sr-only" htmlFor="mp">
            {L.mPos}
          </label>
          <Select
            id="mp"
            value={pos}
            onChange={(event) => {
              setPos(event.target.value);
              syncUrl({ pos: event.target.value });
            }}
            className="min-w-[160px]"
          >
            <option value="">{L.allPositions}</option>
            <option value="top">{L.noteTop}</option>
            <option value="heart">{L.noteHeart}</option>
            <option value="base">{L.noteBase}</option>
          </Select>
        </div>
        <div>
          <label className="sr-only" htmlFor="mf">
            {L.colFamily}
          </label>
          <Select
            id="mf"
            value={fam}
            onChange={(event) => {
              setFam(event.target.value);
              syncUrl({ fam: event.target.value });
            }}
            className="min-w-[160px]"
          >
            <option value="">{L.matAllFamilies}</option>
            {familyOptions.map((family) => (
              <option key={family.key} value={family.key}>
                {family.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <div className="mb-3 flex min-h-7 flex-wrap items-center gap-2" aria-live="polite">
        <span className="text-muted">{L.matCount.replace('{n}', String(shown.length)).replace('{total}', String(visible.length))}</span>
        {q.trim() && (
          <button className={tagButton} onClick={() => { setQ(''); syncUrl({ q: '' }); }}>
            “{q.trim()}” ×
          </button>
        )}
        {pos && (
          <button className={tagButton} onClick={() => { setPos(''); syncUrl({ pos: '' }); }}>
            {L[pos === 'top' ? 'noteTop' : pos === 'heart' ? 'noteHeart' : 'noteBase']} ×
          </button>
        )}
        {fam && (
          <button className={tagButton} onClick={() => { setFam(''); syncUrl({ fam: '' }); }}>
            {familyLabel(fam)} ×
          </button>
        )}
        {filtered && (
          <Button variant="quiet" size="sm" onClick={wipeFilters}>
            {L.matReset}
          </Button>
        )}
      </div>

      {shown.length ? (
        <div className={listCard}>
          <table className={table}>
            <caption className="sr-only">
              {L.matTitle}. {L.sortedBy.replace('{col}', sortLabel(sort))} {L[dir]}
            </caption>
            <thead>
              <tr>
                <th scope="col" aria-sort={ariaSort('name')} className={th}>
                  <button onClick={() => toggleSort('name')}>{L.colName}{arrow('name')}</button>
                </th>
                <th scope="col" className={cx(th, HIDE_MD)}>{L.colPos}</th>
                <th scope="col" className={cx(th, HIDE_MD)}>{L.colFamily}</th>
                <th scope="col" aria-sort={ariaSort('strength')} className={cx(th, HIDE_SM)}>
                  <button onClick={() => toggleSort('strength')}>{L.colStrength}{arrow('strength')}</button>
                </th>
                <th scope="col" aria-sort={ariaSort('price')} className={cx(th, HIDE_MD)}>
                  <button onClick={() => toggleSort('price')}>{L.colPriceG}{arrow('price')}</button>
                </th>
                <th scope="col" className={cx(th, HIDE_SM)}>{L.colStock}</th>
                <th scope="col" className={cx(th, HIDE_MD)}>{L.colIfra} {category}</th>
                <th scope="col" className={th}>
                  <span className="sr-only">{L.moreActions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const parent = row.parent_id ? byId.get(row.parent_id) : undefined;
                const effectiveIfra = row.ifra ?? parent?.ifra ?? null;
                const effectiveAmendment = row.ifra_amendment ?? parent?.ifra_amendment ?? null;
                const limit = effectiveIfra?.[category];
                const hasAnyLimit = effectiveIfra != null && Object.keys(effectiveIfra).length > 0;
                const isNoLimit = !hasAnyLimit && (effectiveAmendment === 'none' || row.is_solvent);
                const isAnnex = effectiveAmendment === '51-annex';
                const perGram = pricePerGram(row);
                const family = familyOf(row);
                const position = row.note_position ?? parent?.note_position;
                const strength = row.strength ?? parent?.strength;
                return (
                  <tr key={row.id}>
                    <td className={td}>
                      <Link href={`/app/materials/edit/${row.id}`}>
                        <strong>{row.name}</strong>
                      </Link>
                      <small className="block text-[12px] text-muted">
                        {row.cas ?? ''}
                        {row.parent_id && parent ? `${row.cas ? ', ' : ''}${L.dilutionOf.replace('{name}', parent.name)}` : ''}
                      </small>
                    </td>
                    <td className={cx(td, HIDE_MD)}>
                      {position ? (
                        L[position === 'top' ? 'noteTop' : position === 'heart' ? 'noteHeart' : 'noteBase']
                      ) : (
                        <span className="text-muted">{L.unknown}</span>
                      )}
                    </td>
                    <td className={cx(td, HIDE_MD)}>
                      {family ? familyLabel(family) : <span className="text-muted">{L.unknown}</span>}
                    </td>
                    <td className={cx(td, HIDE_SM)}>
                      {strength ? L[`strength${strength}`] : <span className="text-muted">{L.unknown}</span>}
                    </td>
                    <td className={cx(td, HIDE_MD, 'font-mono tabular-nums')}>
                      {perGram != null ? perGram.toFixed(3) : <span className="font-sans text-muted">{L.unknown}</span>}
                    </td>
                    <td className={cx(td, HIDE_SM)}>
                      <Link href={`/app/materials/edit/${row.id}#stock`} className="font-mono tabular-nums hover:text-accent-ink">
                        {stock[row.id] == null ? (
                          <span className="font-sans text-muted">{L.stockNotTracked}</span>
                        ) : (
                          `${Math.round(stock[row.id] * 1000) / 1000} g`
                        )}
                      </Link>
                    </td>
                    <td className={cx(td, HIDE_MD, 'font-mono tabular-nums')}>
                      {limit != null ? (
                        <span
                          title={
                            isAnnex
                              ? locale === 'nl'
                                ? 'Indicatief berekend uit de IFRA 51-annex (typische bestanddelen)'
                                : 'Indicative estimate derived from the IFRA 51 Annex (typical constituents)'
                              : undefined
                          }
                        >
                          {isAnnex ? `~${limit}%` : `${limit}%`}
                        </span>
                      ) : isNoLimit ? (
                        <span className="font-sans text-muted" title={L.ifraNoStandard}>
                          {locale === 'nl' ? 'Geen limiet' : 'No limit'}
                        </span>
                      ) : (
                        <span className="font-sans text-muted">{L.unknown}</span>
                      )}
                    </td>
                    <td className={cx(td, 'text-right whitespace-nowrap')}>
                      <ButtonLink href={`/app/materials/edit/${row.id}`} size="sm">
                        {L.edit}
                      </ButtonLink>
                      <details className="relative ml-2 inline-block">
                        <summary className="inline-flex h-7 cursor-pointer list-none items-center rounded-control px-3 text-[13px] text-accent-ink hover:bg-fill [&::-webkit-details-marker]:hidden" aria-label={`${L.moreActions}: ${row.name}`}>
                          …
                        </summary>
                        <div className="absolute top-8 right-0 z-20 grid min-w-[220px] gap-3 rounded-card border border-line bg-solid p-3 text-left shadow-lift">
                          {!row.parent_id && (
                            <div>
                              <label htmlFor={`d${row.id}`} className="mb-1 block font-medium">{L.makeDilution}</label>
                              <div className="flex gap-2">
                                <Input
                                  id={`d${row.id}`}
                                  type="number"
                                  min={1}
                                  max={99}
                                  step="any"
                                  placeholder="10"
                                  value={dilution[row.id] ?? ''}
                                  onChange={(event) => setDilution({ ...dilution, [row.id]: event.target.value })}
                                  className="w-[90px]"
                                />
                                <Button size="sm" onClick={() => dilute(row)}>
                                  {L.dilCreate}
                                </Button>
                              </div>
                            </div>
                          )}
                          <button className={cx(menuLink, 'text-danger')} onClick={() => remove(row)}>
                            {L.del}
                          </button>
                        </div>
                      </details>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>
          <p>
            {L.matNoResults.replace(
              '{q}',
              q.trim() || (fam ? familyLabel(fam) : L[pos === 'top' ? 'noteTop' : pos === 'heart' ? 'noteHeart' : 'noteBase']),
            )}
          </p>
          <Button className="mt-3" onClick={wipeFilters}>
            {L.matReset}
          </Button>
        </Empty>
      )}
      {node}
    </>
  );
}
