'use client';

import { plural } from '@/lib/utils/i18n/plural';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { createBatch, type BatchChoice } from '@/app/actions/batches';
import { buildPreflight, blockingChecks, openChecks, type BatchPurpose, type PreflightCheck } from '@/lib/batches/preflight';
import type { ConstituentLimit } from '@/lib/formulas/constituents';
import type { EffectiveIfra } from '@/lib/ifra/effectiveTypes';
import { makeFormat } from '@/lib/utils/format';
import { preflightText } from '@/components/batches/preflightText';
import { CarrierPicker, CheckList, StrengthPicker, WeighRow, weighDigits, type SolventOption } from '@/components/batches/MixParts';
import { DEFAULT_PCT, PCT_RANGE, carrierOptions, concentrateFor, pickCarrier, productGrams, type ProductKind, type ProductSpec } from '@/lib/formulas/product';
import { num } from '@/lib/materials';
import type { ConcPreset } from '@/lib/prefs';
import { fill, kText } from '@/lib/i18n/wp/k';
import { Button, Drawer, Empty, Field, Input, Notice, Segmented, chipClass, cx } from '@/components/ui';

export interface BatchLine {
  id: string;
  name: string;
  grams: number;
  pricePerG: number | null;
  /** Wat je nog hebt; null als je de voorraad van deze stof niet bijhoudt. */
  stock: number | null;
  /** Voor de controle "Voor je weegt". */
  dilutionPct?: number;
  isSolvent?: boolean;
  eff?: EffectiveIfra | null;
  composition?: { cas: string; pct: number; name?: string }[] | null;
}

/** Wat er in je vorige batch van dit idee ging: dan begint een nieuwe batch daar. */
export interface LastBatch {
  kind: ProductKind;
  pct: number;
  carrierId: string;
}

type Amount = 'written' | 'other' | 'bottle';

/**
 * Batch maken: je weegt de grammen van je formule zoals ze er staan. Twee vragen: hoeveel, en al alcohol erbij of
 * nog niet. Rechts staat meteen wat je weegt.
 */
export default function BatchDialog({
  open,
  onClose,
  versionId,
  formulaName,
  versionNumber,
  initial,
  lastBatch = null,
  solvents,
  presets,
  lines,
  maxPct,
  category,
  defaultBottleMl,
  density,
  beforeCreate,
  onAddAlcohol,
  money,
  nl,
  L,
  zeroLines = 0,
  byCas = {},
  readOnly = false,
}: {
  open: boolean;
  onClose: () => void;
  versionId: string;
  formulaName: string;
  versionNumber: number;
  /** Sterkte en drager van de versie: vult het antwoord in als je alcohol kiest. */
  initial: ProductSpec;
  lastBatch?: LastBatch | null;
  solvents: SolventOption[];
  presets: readonly ConcPreset[];
  lines: BatchLine[];
  maxPct: number | null;
  category: string;
  defaultBottleMl: number;
  density: number;
  beforeCreate: () => Promise<boolean>;
  onAddAlcohol: () => Promise<string | null>;
  money: (value: number, digits?: number) => string;
  nl: boolean;
  L: Record<string, string>;
  /** Regels met 0 g in de formule: die gaan niet mee. */
  zeroLines?: number;
  /** IFRA-limieten per bestanddeel, voor de cumulatieve som. */
  byCas?: Record<string, ConstituentLimit>;
  /** Vergrendelde versie: niets bewaren voor het maken. */
  readOnly?: boolean;
}) {
  const router = useRouter();
  const k = kText(nl);
  const f = makeFormat(nl ? 'nl' : 'en');
  const real = lines.filter((line) => line.grams > 0);
  const formulaG = real.reduce((sum, line) => sum + line.grams, 0);
  const empty = formulaG <= 0;

  const start = lastBatch ?? initial;
  const [amount, setAmount] = useState<Amount>('written');
  const [alcohol, setAlcohol] = useState(lastBatch !== null);
  const [kind, setKind] = useState<ProductKind>(start.kind);
  const [pct, setPct] = useState(start.pct);
  const [carrierId, setCarrierId] = useState<string | null>(start.carrierId);
  const [grams, setGrams] = useState('');
  const [bottles, setBottles] = useState('1');
  const [bottleMl, setBottleMl] = useState(String(defaultBottleMl));
  const [purpose, setPurpose] = useState<BatchPurpose>('me');
  const [specConfirmed, setSpecConfirmed] = useState<string[]>([]);
  const [more, setMore] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const checksRef = useRef<HTMLDivElement>(null);

  /* Elke keer dat je hem opent: de grammen zoals geschreven, en alcohol zoals je vorige batch. */
  useEffect(() => {
    if (!open) return;
    setAmount('written');
    setAlcohol(lastBatch !== null);
    setKind(start.kind);
    setPct(start.pct);
    setCarrierId(start.carrierId);
    setGrams(String(Math.round(formulaG * 1000) / 1000));
    setMore(lastBatch !== null && start.kind !== 'spray');
    setListOpen(false);
    setError('');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const options = carrierOptions(kind, solvents);
  const carrier = options.find((s) => s.id === carrierId) ?? options[0] ?? null;
  const cap = maxPct != null && maxPct < PCT_RANGE[1] ? maxPct : null;

  const count = num(bottles);
  const ml = num(bottleMl);
  const pack = count != null && Number.isInteger(count) && count >= 1 && ml != null && ml > 0 ? { bottles: count, bottle_ml: ml } : null;
  const typed = num(grams);
  /* Olie is alles uit je formule; met alcohol wordt het product zwaarder, de olie blijft wat je schreef. */
  const oil = empty ? null : amount === 'written' ? formulaG : amount === 'other' ? (typed != null && typed > 0 ? typed : null) : pack && concentrateFor(pack.bottles * pack.bottle_ml * density, pct);
  const total = oil === null ? null : !alcohol ? oil : amount === 'bottle' ? pack!.bottles * pack!.bottle_ml * density : productGrams(oil, pct);
  const weighOil = oil ?? 0;
  const weighCarrier = total === null ? 0 : total - weighOil;
  const factor = empty ? 0 : amount === 'written' ? 1 : weighOil / formulaG;

  const unpriced = real.filter((line) => line.pricePerG == null).length + (alcohol && carrier && carrier.pricePerG == null ? 1 : 0);
  const cost = real.reduce((sum, line) => sum + line.grams * factor * (line.pricePerG ?? 0), 0) + (alcohol ? weighCarrier * (carrier?.pricePerG ?? 0) : 0);

  /* Dezelfde controle als op de server. */
  const found = buildPreflight({
    lines: real.map((line) => ({
      materialId: line.id,
      name: line.name,
      grams: line.grams,
      dilutionPct: line.dilutionPct ?? 100,
      isSolvent: Boolean(line.isSolvent),
      stock: line.stock,
      eff: line.eff ?? null,
      composition: line.composition === undefined ? [] : line.composition,
    })),
    carrier: alcohol && carrier ? { materialId: carrier.id, name: carrier.name, stock: carrier.stock, inci: carrier.inci ?? null } : null,
    weighFormula: weighOil,
    weighCarrier: alcohol ? weighCarrier : 0,
    category,
    byCas,
    purpose,
    specConfirmed,
    trial: !alcohol,
  });
  const checks: PreflightCheck[] = zeroLines > 0 ? [{ code: 'zero_lines', level: 'info', n: zeroLines }, ...found] : found;
  const warnings = openChecks(checks);
  const blocking = blockingChecks(checks);
  const missing = total === null ? k.kMixFillAmount : alcohol && !carrier ? k.kMixPickCarrier : null;

  const pickKind = (next: ProductKind) => {
    setKind(next);
    setCarrierId(pickCarrier(next, solvents, carrierId));
    setPct(next === start.kind ? start.pct : DEFAULT_PCT[next]);
  };

  const create = async () => {
    setBusy(true);
    setError('');
    if (!readOnly && !(await beforeCreate())) {
      setBusy(false);
      setError(k.kMakeSaveErr);
      return;
    }
    const choice: BatchChoice = alcohol ? { kind, pct, carrierId: carrier!.id } : { kind: 'trial' };
    const result = await createBatch(versionId, total!, amount === 'bottle' ? pack! : undefined, choice, { purpose, override: warnings.length > 0, specConfirmed });
    if (result.ok) {
      router.push(`/app/batches/${result.id}#weigh`);
      return;
    }
    setBusy(false);
    setError(
      result.reason === 'carrier'
        ? k.kMakeCarrierErr
        : result.reason === 'preflight'
          ? L.bPfRefused
          : result.reason === 'empty'
            ? L.bEmptyHelp
            : fill(k.kMakeErr, { detail: result.detail ? ` (${result.detail})` : '' }),
    );
  };

  const digits = weighDigits(real.map((line) => line.grams * factor));
  const g = (value: number, dp = digits) => f.g(value, { dp, fixed: true });
  const kinds: [ProductKind, string][] = [
    ['spray', k.kKindSpray],
    ['oil', k.kKindOil],
    ['home', k.kKindHome],
  ];
  const purposes: Record<BatchPurpose, string> = { me: L.bPurposeMe, gift: L.bPurposeGift, sale: L.bPurposeSale };
  const why = empty ? L.bEmptyHelp : (missing ?? (blocking.length ? plural(L, 'bFixBlocking', blocking.length) : null));

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={k.kMakeTitle}
      description={`${formulaName} v${versionNumber}`}
      size="lg"
      footer={
        <>
          {!empty && warnings.length > 0 && (
            <button
              type="button"
              onClick={() => checksRef.current!.scrollIntoView({ block: 'center' })}
              className="min-h-11 w-full truncate text-left text-sm font-medium text-warn-ink md:hidden"
            >
              {plural(L, 'bPfOpenN', warnings.length)}: {preflightText(warnings[0], L, f, category)}
            </button>
          )}
          <Button variant="quiet" onClick={onClose}>
            {L.cancel}
          </Button>
          <Button variant="primary" onClick={create} disabled={busy || why !== null} aria-busy={busy} aria-describedby={why ? 'batch-why' : undefined}>
            {busy ? k.kMakeBusy : warnings.length && !blocking.length ? L.bMakeAnyway : k.kMakeGo}
          </Button>
        </>
      }
    >
      {empty ? (
        <Empty>
          <p id="batch-why" className="m-0">
            {L.bEmptyHelp}
          </p>
        </Empty>
      ) : (
        <div className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="grid gap-6">
            <section aria-labelledby="bd-amount">
              <h3 id="bd-amount" className="m-0 mb-2 text-base font-semibold text-ink">
                {k.kMakeHowMuch}
              </h3>
              <Segmented
                value={amount}
                onChange={(next) => {
                  setAmount(next);
                  if (next === 'bottle') setAlcohol(true);
                }}
                label={k.kMakeHowMuch}
                touch
                options={[
                  { value: 'written', label: k.kMakeWritten },
                  { value: 'other', label: k.kMakeOther },
                  { value: 'bottle', label: k.kMakeBottle },
                ]}
              />
              {amount === 'written' ? (
                <p className="m-0 mt-2 text-sm text-muted">{fill(k.kMakeWrittenHelp, { g: g(formulaG) })}</p>
              ) : amount === 'other' ? (
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <Field label={k.kMakeOilGrams} htmlFor="bd-grams" className="mb-0! w-32">
                    <Input id="bd-grams" type="text" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} />
                  </Field>
                  <div className="flex gap-1.5 pb-1">
                    {(
                      [
                        ['×½', formulaG / 2],
                        ['×2', formulaG * 2],
                        [f.g(10), 10],
                      ] as const
                    ).map(([label, value]) => {
                      const rounded = Math.round(value * 1000) / 1000;
                      return (
                        <button key={label} type="button" aria-pressed={typed === rounded} onClick={() => setGrams(String(rounded))} className={chipClass(typed === rounded)}>
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="mt-3 flex items-end gap-2">
                  <Field label={k.kMakeBottles} htmlFor="bd-count" className="mb-0! w-24">
                    <Input id="bd-count" type="text" inputMode="numeric" value={bottles} onChange={(e) => setBottles(e.target.value)} />
                  </Field>
                  <span className="pb-2 text-muted" aria-hidden="true">
                    ×
                  </span>
                  <Field label={k.kMakeMl} htmlFor="bd-ml" className="mb-0! w-24">
                    <Input id="bd-ml" type="text" inputMode="decimal" value={bottleMl} onChange={(e) => setBottleMl(e.target.value)} />
                  </Field>
                </div>
              )}
            </section>

            <section aria-labelledby="bd-alcohol">
              <h3 id="bd-alcohol" className="m-0 mb-2 text-base font-semibold text-ink">
                {k.kMakeAlcohol}
              </h3>
              <Segmented
                value={alcohol ? 'yes' : 'no'}
                onChange={(next) => {
                  setAlcohol(next === 'yes');
                  /* Zonder alcohol is er nog niets om in flesjes te doen. */
                  if (next === 'no' && amount === 'bottle') setAmount('written');
                }}
                label={k.kMakeAlcohol}
                touch
                options={[
                  { value: 'no', label: k.kNotYet },
                  { value: 'yes', label: k.kYes },
                ]}
              />
              {alcohol ? (
                <div className="mt-4 grid gap-4">
                  <StrengthPicker kind={kind} pct={pct} onPct={setPct} presets={presets} cap={cap} k={k} f={f} />
                  {cap != null && pct > cap + 1e-9 && (
                    <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-warn-ink">
                      {fill(k.kMakeCap, { cap: f.pct(cap, 1) })}
                      <Button size="sm" onClick={() => setPct(cap)}>
                        {fill(k.kMakeSetCap, { cap: f.pct(cap, 1) })}
                      </Button>
                    </div>
                  )}
                  <CarrierPicker kind={kind} solvents={solvents} value={carrier?.id ?? null} onChange={setCarrierId} onAddAlcohol={onAddAlcohol} k={k} />
                </div>
              ) : (
                <p className="m-0 mt-2 text-sm text-muted">{k.kMakeNotYetHelp}</p>
              )}
            </section>

            <section className="border-t border-line">
              <button type="button" onClick={() => setMore(!more)} aria-expanded={more} aria-controls="bd-more" className="flex min-h-11 w-full items-center gap-2 text-left text-sm">
                <span className="font-semibold text-ink">{k.kMore}</span>
                <span className="text-muted">{[purposes[purpose], alcohol && kinds.find(([key]) => key === kind)![1]].filter(Boolean).join(' · ')}</span>
                <ChevronDown className={cx('ml-auto size-4 text-muted transition-transform', more && 'rotate-180')} aria-hidden="true" />
              </button>
              <div id="bd-more" hidden={!more} className="space-y-4 pt-1">
                <div>
                  <p className="m-0 mb-1.5 text-sm text-muted">{k.kMakeWho}</p>
                  <Segmented value={purpose} onChange={setPurpose} label={k.kMakeWho} touch options={(['me', 'gift', 'sale'] as const).map((value) => ({ value, label: purposes[value] }))} />
                  {purpose === 'sale' && <p className="m-0 mt-1.5 text-xs text-muted">{L.bPurposeSaleHelp}</p>}
                </div>
                {alcohol && (
                  <div>
                    <p className="m-0 mb-1.5 text-sm text-muted">{k.kMakeWhat}</p>
                    <Segmented value={kind} onChange={pickKind} label={k.kMakeWhat} touch options={kinds.map(([value, label]) => ({ value, label }))} />
                  </div>
                )}
              </div>
            </section>
          </div>

          <section aria-labelledby="bd-weigh" className="rounded-card bg-fill p-4 text-sm">
            <h3 id="bd-weigh" className="m-0 mb-1 text-base font-semibold text-ink max-md:hidden">
              {k.kMakeWeigh}
            </h3>
            <button type="button" onClick={() => setListOpen(!listOpen)} aria-expanded={listOpen} aria-controls="bd-lines" className="flex min-h-11 w-full items-center gap-2 text-left font-semibold md:hidden">
              {k.kMakeWeigh}
              <span className="font-normal text-muted">{fill(k.kMakeLines, { n: real.length + (alcohol ? 1 : 0), g: g(total ?? 0) })}</span>
              <ChevronDown className={cx('ml-auto size-4 text-muted transition-transform', listOpen && 'rotate-180')} aria-hidden="true" />
            </button>
            {missing ? (
              <p id="batch-why" className="m-0 text-muted">
                {missing}
              </p>
            ) : (
              <dl id="bd-lines" aria-live="polite" className={cx('m-0', !listOpen && 'max-md:hidden')}>
                {real.map((line) => (
                  <WeighRow key={line.id} label={line.name} value={g(line.grams * factor)} />
                ))}
                {alcohol && (
                  <div className="mt-1 border-t border-line pt-1">
                    <WeighRow label={carrier!.name} value={g(weighCarrier)} />
                  </div>
                )}
                <div className="mt-1 border-t border-line pt-1">
                  <WeighRow label={k.kTotal} value={g(total!)} strong />
                </div>
                <p className="m-0 text-xs text-muted">
                  {[
                    alcohol && fill(k.kMakeFills, { ml: f.num(total! / density, total! / density < 10 ? 1 : 0) }),
                    cost > 0 && fill(unpriced ? k.kMakeCostSome : k.kMakeCost, { cost: money(cost), n: unpriced }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </dl>
            )}
            <div ref={checksRef} className="mt-3 border-t border-line pt-3">
              <CheckList checks={checks} category={category} onConfirmSpec={(id) => setSpecConfirmed((cur) => [...cur, id])} L={L} f={f} />
              {!missing && blocking.length > 0 && (
                <p id="batch-why" className="m-0 mt-2 font-medium text-danger">
                  {why}
                </p>
              )}
            </div>
          </section>
        </div>
      )}
      {error && (
        <div className="mt-4">
          <Notice tone="bad" role="alert">
            {error}
          </Notice>
        </div>
      )}
    </Drawer>
  );
}
