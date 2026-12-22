'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { makeFormat } from '@/lib/utils/format';
import { fill, kText } from '@/lib/i18n/wp/k';
import MakeDilution, { type DilutionRow, type DilutionStart, type SolventOption } from '@/components/materials/MakeDilution';
import { useOffer } from '@/components/ai/useOffer';
import { Button, Card, chipClass } from '@/components/ui';

export type { DilutionRow, SolventOption } from '@/components/materials/MakeDilution';

const QUICK = [1, 10, 20];

/**
 * Verdunningen van een grondstof: wat je hebt, en een sterkte aantikken om er een bij te maken.
 * Op de pagina van een verdunning zelf: waar ze vandaan komt, en bijmaken.
 */
export default function MaterialDilutions({
  root,
  dilutions,
  solvents,
  defaultSolvent,
  lockedPct,
  lockedSolvent,
  nl,
}: {
  root: { id: string; name: string; stock: number | null };
  dilutions: DilutionRow[];
  solvents: SolventOption[];
  defaultSolvent: string;
  /** Op de pagina van een verdunning: enkel bijmaken op dat percentage. */
  lockedPct?: number;
  lockedSolvent?: string | null;
  nl: boolean;
}) {
  const k = kText(nl);
  const f = makeFormat(nl ? 'nl' : 'en');
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<DilutionStart>({ pct: 10 });
  const [round, setRound] = useState(0);
  const sorted = useMemo(() => dilutions.slice().sort((a, b) => b.pct - a.pct), [dilutions]);

  const begin = (next: DilutionStart) => {
    setStart(next);
    setRound((r) => r + 1);
    setOpen(true);
  };
  useOffer('make_dilution', (offer) => {
    if (offer.materialId !== root.id || lockedPct) return false;
    begin({ pct: offer.pct, grams: offer.g });
    return true;
  });
  const label = (pct: number, solvent: string | null | undefined) => (solvent ? fill(k.kIn, { pct: f.pct(pct), solvent }) : f.pct(pct));

  return (
    <>
      <Card title={lockedPct ? label(lockedPct, lockedSolvent) : k.kDilutions} id="dilutions" className="mb-0! scroll-mt-20">
        {lockedPct ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="m-0 text-sm text-muted">
              {fill(k.kDilOf, { pct: f.pct(lockedPct) })}
              <Link href={`/app/materials/edit/${root.id}`} className="font-medium text-accent-ink">
                {root.name}
              </Link>
            </p>
            <Button size="sm" onClick={() => begin({ pct: lockedPct, solvent: lockedSolvent, more: true })}>
              {k.kDilMore}
            </Button>
          </div>
        ) : (
          <>
            {sorted.length ? (
              <ul className="m-0 mb-3 list-none divide-y divide-line p-0">
                {sorted.map((row) => (
                  <li key={row.id} className="flex min-h-11 items-center gap-2 text-sm">
                    <Link href={`/app/materials/edit/${row.id}`} title={row.name} className="min-w-0 flex-1 truncate font-medium text-ink hover:text-accent-ink">
                      {label(row.pct, row.solvent)}
                    </Link>
                    <span className="shrink-0 text-muted tabular-nums">{row.stock != null ? f.g(row.stock, { dp: 3 }) : k.kNotTracked}</span>
                    <Button size="sm" variant="quiet" onClick={() => begin({ pct: row.pct, solvent: row.solvent, more: true })}>
                      {k.kDilMore}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-0 mb-3 text-sm text-muted">{k.kDilEmpty}</p>
            )}
            <div className="flex flex-wrap gap-1.5">
              {QUICK.map((pct) => (
                <button key={pct} type="button" className={chipClass(false)} onClick={() => begin({ pct })}>
                  {f.pct(pct)}
                </button>
              ))}
              <button type="button" className={chipClass(false)} onClick={() => begin({ pct: null })}>
                {k.kDilOther}
              </button>
            </div>
          </>
        )}
      </Card>
      <MakeDilution
        key={round}
        open={open}
        onClose={() => setOpen(false)}
        root={root}
        dilutions={dilutions}
        solvents={solvents}
        defaultSolvent={defaultSolvent}
        start={start}
        nl={nl}
      />
    </>
  );
}
