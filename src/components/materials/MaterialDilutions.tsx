'use client';

import { makeFormat } from '@/lib/utils/format';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Droplets } from 'lucide-react';
import { prepareDilution } from '@/app/actions/materials';
import { DILUTION_PRESETS, planDilution } from '@/lib/stock/dilution';
import { num } from '@/lib/materials';
import { pushToast } from '@/components/ui/ToastProvider';
import { Button, Card, Input, Select, chipClass } from '@/components/ui';

export interface DilutionRow {
  id: string;
  name: string;
  pct: number;
  solvent: string | null;
  /** Op voorraad in gram; null = niet bijgehouden. */
  stock: number | null;
}

export interface SolventOption {
  id: string;
  name: string;
  stock: number | null;
}

const OTHER = '__other';

/**
 * Verdunningen beheren vanaf de pure grondstof: zie wat je al hebt en maak er in één stap bij.
 * Het flesje komt op voorraad; pure grondstof en oplosmiddel gaan eraf.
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
  /** De pure grondstof. */
  root: { id: string; name: string; stock: number | null };
  dilutions: DilutionRow[];
  solvents: SolventOption[];
  defaultSolvent: string;
  /** Op de pagina van een verdunning: enkel bijmaken op dat percentage. */
  lockedPct?: number;
  lockedSolvent?: string | null;
  nl: boolean;
}) {
  const router = useRouter();
  const g = (n: number) => makeFormat(nl ? 'nl' : 'en').g(n, { dp: 3 });

  const initialSolvent = (() => {
    const wanted = (lockedSolvent ?? defaultSolvent).toLowerCase();
    return solvents.find((s) => s.name.toLowerCase().includes(wanted))?.id ?? solvents[0]?.id ?? OTHER;
  })();
  const [pctText, setPctText] = useState(String(lockedPct ?? 10));
  const [totalText, setTotalText] = useState('10');
  const [solventId, setSolventId] = useState(initialSolvent);
  const [busy, setBusy] = useState(false);

  const pct = lockedPct ?? num(pctText);
  const total = num(totalText);
  const plan = pct != null && total != null ? planDilution(total, pct) : null;
  const solvent = solvents.find((s) => s.id === solventId) ?? null;
  const solventLabel = solvent?.name ?? lockedSolvent ?? defaultSolvent;
  const shortPure = plan && root.stock != null && root.stock < plan.pureG;
  const shortSolvent = plan && solvent?.stock != null && solvent.stock < plan.solventG;

  const sorted = useMemo(() => dilutions.slice().sort((a, b) => b.pct - a.pct), [dilutions]);

  const make = async () => {
    /* The button is disabled without a plan, and a plan only exists when pct and total are numbers. */
    const strength = pct!;
    const amount = total!;
    setBusy(true);
    const result = await prepareDilution({
      materialId: root.id,
      pct: strength,
      totalG: amount,
      solventId: solvent?.id ?? null,
      solventName: solventLabel,
    }).catch(() => ({ ok: false }) as Awaited<ReturnType<typeof prepareDilution>>);
    setBusy(false);
    if (!result.ok) {
      pushToast({ message: nl ? 'De verdunning kon niet bewaard worden. Probeer opnieuw.' : 'The dilution could not be saved. Try again.', tone: 'bad' });
      return;
    }
    const shortages = [
      result.shortPure ? (nl ? `${g(result.shortPure)} ${root.name} te weinig op voorraad` : `${g(result.shortPure)} ${root.name} short in stock`) : null,
      result.shortSolvent ? (nl ? `${g(result.shortSolvent)} ${solventLabel} te weinig op voorraad` : `${g(result.shortSolvent)} ${solventLabel} short in stock`) : null,
    ].filter(Boolean);
    pushToast({
      message: shortages.length
        ? `${nl ? `${g(amount)} ${result.name} op voorraad gezet` : `${g(amount)} ${result.name} added to stock`}. ${shortages.join('; ')}.`
        : nl
          ? `${g(amount)} ${result.name} op voorraad gezet.`
          : `${g(amount)} ${result.name} added to stock.`,
      tone: shortages.length ? 'warn' : 'ok',
    });
    router.refresh();
  };

  return (
    <Card title={lockedPct ? (nl ? 'Bijmaken' : 'Make more') : nl ? 'Verdunningen' : 'Dilutions'} id="dilutions">
      {!lockedPct && (
        <p className="mt-0 text-sm text-muted">
          {nl
            ? 'Werk je met deze grondstof verdund? Maak de verdunning hier: het flesje komt op voorraad en de pure grondstof en het oplosmiddel gaan eraf.'
            : 'Working with this material diluted? Make the dilution here: the bottle goes into stock, and the pure material and solvent come off.'}
        </p>
      )}

      {sorted.length > 0 && !lockedPct && (
        <ul className="m-0 mb-4 list-none divide-y divide-line overflow-hidden rounded-card border border-line p-0">
          {sorted.map((row) => (
            <li key={row.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <Droplets className="size-4 shrink-0 text-muted" aria-hidden="true" />
              <Link href={`/app/materials/edit/${row.id}`} className="min-w-0 flex-1 truncate font-medium text-ink hover:text-accent-ink">
                {row.name}
              </Link>
              <span className="shrink-0 font-mono text-sm text-muted tabular-nums">{row.stock != null ? g(row.stock) : nl ? 'niet bijgehouden' : 'not tracked'}</span>
              <button
                type="button"
                className="shrink-0 rounded-control px-2 py-1 text-sm text-accent-ink hover:bg-tint"
                onClick={() => {
                  setPctText(String(row.pct));
                  const match = solvents.find((s) => s.name.toLowerCase() === (row.solvent ?? '').toLowerCase());
                  setSolventId(match?.id ?? OTHER);
                  document.getElementById('dil-total')!.focus(); // the amount field is always rendered
                }}
              >
                {nl ? 'Bijmaken' : 'Make more'}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-3 rounded-card bg-fill/60 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm text-muted">
            {nl ? 'Hoeveel maak je?' : 'How much?'}
            <span className="flex items-center gap-1.5">
              <span className="w-24">
                <Input id="dil-total" inputMode="decimal" value={totalText} onChange={(e) => setTotalText(e.target.value)} aria-invalid={total == null || total <= 0} />
              </span>
              <span className="text-sm text-ink">g</span>
            </span>
          </label>
          {!lockedPct && (
            <fieldset className="m-0 grid gap-1 border-0 p-0">
              <legend className="mb-1 p-0 text-sm text-muted">{nl ? 'Sterkte' : 'Strength'}</legend>
              <div className="flex flex-wrap items-center gap-1.5">
                {DILUTION_PRESETS.map((preset) => (
                  <button key={preset} type="button" className={chipClass(pct === preset)} aria-pressed={pct === preset} onClick={() => setPctText(String(preset))}>
                    {preset}%
                  </button>
                ))}
                <span className="flex items-center gap-1">
                  <span className="w-20">
                    <Input
                      inputMode="decimal"
                      value={pctText}
                      onChange={(e) => setPctText(e.target.value)}
                      aria-label={nl ? 'Eigen percentage' : 'Own percentage'}
                      aria-invalid={pct == null || pct <= 0 || pct >= 100}
                    />
                  </span>
                  <span className="text-sm text-ink">%</span>
                </span>
              </div>
            </fieldset>
          )}
          <label className="grid min-w-[200px] gap-1 text-sm text-muted">
            {nl ? 'Oplosmiddel' : 'Solvent'}
            <Select value={solventId} onChange={(e) => setSolventId(e.target.value)}>
              {solvents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value={OTHER}>
                {lockedSolvent ?? defaultSolvent} ({nl ? 'niet bijgehouden' : 'not tracked'})
              </option>
            </Select>
          </label>
        </div>

        {plan ? (
          <p className="m-0 text-sm leading-relaxed text-ink">
            {nl ? 'Weeg ' : 'Weigh '}
            <b className="font-mono tabular-nums">{g(plan.pureG)}</b> {root.name}
            {nl ? ' en vul aan met ' : ' and top up with '}
            <b className="font-mono tabular-nums">{g(plan.solventG)}</b> {solventLabel}
            {/* A plan implies a total. */}
            {nl ? ` tot ${g(total!)}.` : ` to ${g(total!)}.`}
          </p>
        ) : (
          <p className="m-0 text-sm text-danger" role="alert">
            {nl ? 'Kies een hoeveelheid boven 0 g en een sterkte tussen 0 en 100 %.' : 'Choose an amount above 0 g and a strength between 0 and 100 %.'}
          </p>
        )}
        {/* shortPure implies a tracked root stock, shortSolvent a tracked solvent stock. */}
        {(shortPure || shortSolvent) && (
          <p className="m-0 text-sm text-warn">
            {shortPure
              ? nl
                ? `Je hebt maar ${g(root.stock!)} ${root.name} op voorraad.`
                : `You only have ${g(root.stock!)} ${root.name} in stock.`
              : nl
                ? `Je hebt maar ${g(solvent!.stock!)} ${solventLabel} op voorraad.`
                : `You only have ${g(solvent!.stock!)} ${solventLabel} in stock.`}
          </p>
        )}
        <div>
          <Button variant="primary" onClick={make} disabled={!plan || busy} aria-busy={busy}>
            {nl ? 'Gemaakt, zet op voorraad' : 'Made it, add to stock'}
          </Button>
        </div>
      </div>
      <p className="mt-3 mb-0 text-xs text-muted">
        {nl
          ? 'Formules rekenen met de pure grondstof in een verdunning, dus IFRA en concentratie kloppen vanzelf.'
          : 'Formulas count the pure material inside a dilution, so IFRA and concentration stay correct.'}
      </p>
    </Card>
  );
}
