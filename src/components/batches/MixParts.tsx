'use client';

import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';
import { AlertTriangle, Check, Info, ShieldAlert } from 'lucide-react';
import { Button, Field, Input, Select, chipClass, cx } from '@/components/ui';
import { preflightText } from '@/components/batches/preflightText';
import { fixHref, openChecks, type PreflightCheck } from '@/lib/batches/preflight';
import { PCT_RANGE, carrierOptions, round1, type ProductKind } from '@/lib/formulas/product';
import { num } from '@/lib/materials';
import { concLabel, type ConcPreset } from '@/lib/prefs';
import { fill, type KText } from '@/lib/i18n/wp/k';
import type { Fmt } from '@/lib/utils/format';

/*
 * Bouwstenen die "Batch maken", "Toevoegen" en "Splitsen" delen: overal dezelfde sterktes, dezelfde drager,
 * dezelfde weeglijst en dezelfde controles.
 */

export interface SolventOption {
  id: string;
  name: string;
  pricePerG: number | null;
  stock: number | null;
  inci?: string | null;
}

const OTHER_PRESETS = [10, 15, 20, 25];
const same = (a: number, b: number) => Math.abs(a - b) < 0.05;

/** Gram met twee decimalen, of drie als een van de regels dat nodig heeft. */
export const weighDigits = (grams: number[]) => (grams.some((g) => Math.abs(g * 100 - Math.round(g * 100)) > 0.05) ? 3 : 2);

export function StrengthPicker({
  kind,
  pct,
  onPct,
  presets,
  cap = null,
  below = null,
  k,
  f,
}: {
  kind: ProductKind;
  pct: number | null;
  onPct: (pct: number) => void;
  presets: readonly ConcPreset[];
  /** Hoogste sterkte binnen IFRA; erboven staat een waarschuwing op de knop. */
  cap?: number | null;
  /** Alleen sterktes onder deze (er zit al alcohol in: sterker kan niet meer). */
  below?: number | null;
  k: KText;
  f: Fmt;
}) {
  const id = useId();
  const chips = (kind === 'spray' ? presets.map((p) => ({ pct: p.pct, label: concLabel(p, f) })) : OTHER_PRESETS.map((value) => ({ pct: value, label: f.pct(value) }))).filter(
    (chip) => below == null || chip.pct < below - 0.05,
  );
  const known = pct != null && chips.some((chip) => same(chip.pct, pct));
  const [other, setOther] = useState(false);
  const [text, setText] = useState('');
  const showOther = other || (pct != null && !known);
  const value = num(text);
  const bad = other && text !== '' && (value == null || value < PCT_RANGE[0] || value > PCT_RANGE[1] || (below != null && value >= below));

  return (
    <div>
      <p id={`${id}-label`} className="m-0 mb-1.5 text-sm font-medium text-ink">
        {k.kDilStrength}
      </p>
      <div role="group" aria-labelledby={`${id}-label`} className="flex flex-wrap gap-1.5">
        {chips.map((chip) => {
          const over = cap != null && chip.pct > cap + 1e-9;
          return (
            <button
              key={chip.label}
              type="button"
              aria-pressed={!other && pct != null && same(chip.pct, pct)}
              onClick={() => {
                setOther(false);
                onPct(chip.pct);
              }}
              className={cx(chipClass(!other && pct != null && same(chip.pct, pct)), 'inline-flex items-center gap-1')}
            >
              {chip.label}
              {over && <AlertTriangle className="size-3.5 text-warn-ink" role="img" aria-label={k.kMixOverIfra} />}
            </button>
          );
        })}
        <button
          type="button"
          aria-pressed={showOther}
          onClick={() => {
            setText(pct == null ? '' : String(round1(pct)));
            setOther(true);
          }}
          className={chipClass(showOther)}
        >
          {k.kDilOther}
        </button>
      </div>
      {showOther && (
        <Field label={k.kDilOwnPct} htmlFor={`${id}-own`} className="mt-3 mb-0! max-w-40" error={bad ? (below != null ? fill(k.kMixBelow, { pct: f.pct(below) }) : k.kMixRange) : undefined}>
          <Input
            id={`${id}-own`}
            type="text"
            inputMode="decimal"
            aria-invalid={bad || undefined}
            aria-describedby={bad ? `${id}-own-e` : undefined}
            value={other ? text : String(round1(pct!))}
            onChange={(e) => {
              setOther(true);
              setText(e.target.value);
              const next = num(e.target.value);
              if (next != null && next >= PCT_RANGE[0] && next <= PCT_RANGE[1] && (below == null || next < below)) onPct(round1(next));
            }}
          />
        </Field>
      )}
    </div>
  );
}

/** Waarmee je aanvult. Eén mogelijkheid: geen keuze nodig. Geen enkele: zeggen hoe je eraan komt. */
export function CarrierPicker({
  kind,
  solvents,
  value,
  onChange,
  onAddAlcohol,
  k,
}: {
  kind: ProductKind;
  solvents: SolventOption[];
  value: string | null;
  onChange: (id: string) => void;
  /** Zet parfumalcohol bij je grondstoffen; geeft het id terug. */
  onAddAlcohol?: () => Promise<string | null>;
  k: KText;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const options = carrierOptions(kind, solvents);
  if (options.length === 1) return null;
  if (options.length === 0) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <span>{kind === 'spray' ? k.kMixNoAlcohol : kind === 'oil' ? k.kMixNoOil : k.kMixNoSolvent}</span>
        {kind === 'spray' && onAddAlcohol && (
          <Button
            size="sm"
            disabled={busy}
            aria-busy={busy}
            onClick={async () => {
              setBusy(true);
              const added = await onAddAlcohol();
              setBusy(false);
              if (added) onChange(added);
            }}
          >
            {k.kMixAddAlcohol}
          </Button>
        )}
      </div>
    );
  }
  return (
    <Field label={k.kMixWith} htmlFor={id} className="mb-0!">
      <Select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        {options.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

export function WeighRow({ label, value, strong, note }: { label: ReactNode; value: string; strong?: boolean; note?: string }) {
  return (
    <div className={cx('flex items-baseline justify-between gap-3 py-1', strong && 'text-base font-semibold')}>
      <dt className="min-w-0 truncate">
        {label}
        {note && <span className="ml-1.5 text-xs font-normal text-muted">{note}</span>}
      </dt>
      <dd className="m-0 shrink-0 tabular-nums">{value}</dd>
    </div>
  );
}

const RANK = { block: 0, warn: 1, info: 2 } as const;

/** De controles voor je weegt: wat blokkeert eerst, dan waarschuwingen, dan wat goed is om te weten. */
export function CheckList({
  checks,
  category,
  onConfirmSpec,
  L,
  f,
}: {
  checks: PreflightCheck[];
  category: string;
  onConfirmSpec: (materialId: string) => void;
  L: Record<string, string>;
  f: Fmt;
}) {
  const sorted = [...checks].sort((a, b) => RANK[a.level] - RANK[b.level]);
  return (
    <ul className="m-0 list-none space-y-2 p-0 text-sm">
      {openChecks(checks).length === 0 && (
        <li className="flex items-center gap-1.5 text-muted">
          <Check className="size-3.5 shrink-0 text-success-ink" aria-hidden="true" />
          {L.bPfClear}
        </li>
      )}
      {sorted.map((c, n) => {
        const href = fixHref(c);
        return (
          <li key={`${c.code}-${c.materialId ?? c.name ?? n}`} className="flex items-start gap-2">
            <span className={cx('mt-0.5 shrink-0', c.level === 'block' ? 'text-danger' : c.level === 'warn' ? 'text-warn-ink' : 'text-muted')} aria-hidden="true">
              {c.level === 'info' ? <Info className="size-3.5" /> : <ShieldAlert className="size-3.5" />}
            </span>
            <div className="min-w-0 flex-1">
              <span className={c.level === 'info' ? 'text-muted' : 'text-ink'}>
                {preflightText(c, L, f, category)}
                {c.level !== 'info' && <span className="sr-only"> ({c.level === 'block' ? L.bPfBlockLevel : L.bPfWarnLevel})</span>}
              </span>{' '}
              {c.code === 'ifra_spec' ? (
                <Button size="sm" className="mt-1" onClick={() => onConfirmSpec(c.materialId!)}>
                  {L.bPfSpecConfirm}
                </Button>
              ) : href ? (
                <Link href={href} target="_blank" className="inline-flex min-h-6 items-center font-medium text-accent-ink hover:underline pointer-coarse:min-h-11">
                  {c.fix === 'stock' ? L.bPfFixStock : c.fix === 'allergens' ? L.bPfFixAllergens : c.fix === 'inci' ? L.bPfFixInci : c.code === 'ifra_unverified' ? L.bPfFixCheck : L.bPfFixIfra}
                </Link>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
