'use client';

import { plural } from '@/lib/utils/i18n/plural';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, Check, Droplets, Info, ShieldAlert, ShieldCheck } from 'lucide-react';
import { createBatch, type BatchChoice } from '@/app/actions/batches';
import { buildPreflight, blockingChecks, fixHref, openChecks, type BatchPurpose, type PreflightCheck } from '@/lib/batches/preflight';
import type { ConstituentLimit } from '@/lib/formulas/constituents';
import type { EffectiveIfra } from '@/lib/ifra/effectiveTypes';
import { makeFormat } from '@/lib/utils/format';
import { preflightText } from '@/components/batches/preflightText';
import { carrierOptions, clampPct, DEFAULT_PCT, PCT_RANGE, round1, type ProductKind, type ProductSpec } from '@/lib/formulas/product';
import { concLabel, type ConcPreset } from '@/lib/prefs';
import { Button, Check as CheckBox, Drawer, Empty, Input, Segmented, Select, cx } from '@/components/ui';

type Make = 'trial' | ProductKind;

const MAKE: { key: Make; nl: [string, string]; en: [string, string] }[] = [
  { key: 'trial', nl: ['Proefje', 'Alleen je formule, om te ruiken'], en: ['Trial', 'Just your formula, to smell'] },
  { key: 'spray', nl: ['Parfum', 'In parfumalcohol, voor een spray'], en: ['Perfume', 'In perfumer’s alcohol, for a spray'] },
  { key: 'oil', nl: ['Olie', 'Een olieparfum of roller'], en: ['Oil', 'An oil perfume or roller'] },
  { key: 'home', nl: ['In huis', 'Geurstokjes of kamerspray'], en: ['Home', 'Reed diffuser or room spray'] },
];

const OTHER_PRESETS = [10, 15, 20, 25];
const TRIAL_CHIPS = [1, 2, 5, 10];
const BOTTLE_CHIPS: [number, number][] = [
  [1, 30],
  [3, 30],
  [1, 50],
  [2, 50],
  [1, 100],
];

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

const parse = (value: string) => {
  const n = Number(value.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/**
 * Batch maken: kies wat je maakt, hoe sterk en hoeveel. De app rekent hoeveel formule en drager je afweegt,
 * kijkt of je genoeg voorraad hebt en zet je daarna meteen aan het wegen.
 */
export default function BatchDialog({
  open,
  onClose,
  versionId,
  formulaName,
  versionNumber,
  initial,
  solvents,
  presets,
  lines,
  maxPct,
  category,
  defaultBottleMl,
  density,
  beforeCreate,
  onAddAlcohol,
  fmt,
  money,
  nl,
  L,
  firstBatch = false,
  zeroLines = 0,
  byCas = {},
  readOnly = false,
}: {
  open: boolean;
  onClose: () => void;
  versionId: string;
  formulaName: string;
  versionNumber: number;
  initial: ProductSpec;
  solvents: { id: string; name: string; pricePerG: number | null; stock: number | null; inci?: string | null }[];
  presets: readonly ConcPreset[];
  lines: BatchLine[];
  maxPct: number | null;
  category: string;
  defaultBottleMl: number;
  density: number;
  beforeCreate: () => Promise<boolean>;
  onAddAlcohol: () => Promise<string | null>;
  fmt: (value: number, digits?: number) => string;
  money: (value: number, digits?: number) => string;
  nl: boolean;
  L: Record<string, string>;
  /** Nog geen batch van dit idee: begin bij een test van 10 g eindproduct op je concentratie. */
  firstBatch?: boolean;
  /** Regels met 0 g in de formule: die gaan niet mee. */
  zeroLines?: number;
  /** IFRA-limieten per bestanddeel, voor de cumulatieve som. */
  byCas?: Record<string, ConstituentLimit>;
  /** Vergrendelde versie: niets bewaren voor het maken. */
  readOnly?: boolean;
}) {
  const router = useRouter();
  const lang = nl ? 'nl' : 'en';
  const f = makeFormat(lang);
  const realLines = lines.filter((line) => line.grams > 0);
  const formulaG = realLines.reduce((sum, line) => sum + line.grams, 0);
  const empty = formulaG <= 0;

  const [make, setMake] = useState<Make>(initial.kind);
  const [pct, setPct] = useState(initial.pct);
  const [customPct, setCustomPct] = useState('');
  const [carrierId, setCarrierId] = useState<string | null>(initial.carrierId);
  const [amountMode, setAmountMode] = useState<'bottles' | 'g'>('bottles');
  const [bottles, setBottles] = useState('1');
  const [bottleMl, setBottleMl] = useState(String(defaultBottleMl));
  const [grams, setGrams] = useState('');
  const [trialG, setTrialG] = useState('');
  const [busy, setBusy] = useState(false);
  const [addingAlcohol, setAddingAlcohol] = useState(false);
  const [error, setError] = useState('');
  const [purpose, setPurpose] = useState<BatchPurpose>('me');
  const [specConfirmed, setSpecConfirmed] = useState<string[]>([]);
  const [expanded, setExpanded] = useState(false);

  // Elke keer dat je hem opent, begin je bij je vorige keuze. De eerste batch van een idee: 10 g eindproduct.
  useEffect(() => {
    if (!open) return;
    setMake(initial.kind);
    setPct(initial.pct);
    setCarrierId(initial.carrierId);
    setTrialG(formulaG > 0 && formulaG <= 50 ? String(round1(formulaG)) : '5');
    if (firstBatch) {
      setAmountMode('g');
      setGrams('10');
    }
    setExpanded(false);
    setError('');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const isTrial = make === 'trial';
  const kind: ProductKind = isTrial ? initial.kind : make;
  const options = carrierOptions(kind, solvents);
  const carrier = solvents.find((s) => s.id === carrierId && options.some((o) => o.id === s.id)) ?? options[0] ?? null;
  const chips =
    kind === 'spray'
      ? presets.map((p) => ({ pct: p.pct, label: concLabel(p, makeFormat(nl ? 'nl' : 'en')) }))
      : OTHER_PRESETS.map((value) => ({ pct: value, label: `${value}%` }));
  const ifraCap = maxPct != null && maxPct < PCT_RANGE[1] ? maxPct : null;
  const overIfra = !isTrial && ifraCap != null && pct > ifraCap + 1e-9;

  const pickMake = (next: Make) => {
    setError('');
    setMake(next);
    if (next === 'trial' || next === make) return;
    const nextOptions = carrierOptions(next, solvents);
    if (!nextOptions.some((o) => o.id === carrierId)) setCarrierId(nextOptions[0]?.id ?? null);
    if (next !== initial.kind) {
      const wanted = next === 'spray' ? (presets.find((p) => /edp/i.test(p.label))?.pct ?? DEFAULT_PCT.spray) : DEFAULT_PCT[next];
      setPct(ifraCap != null ? Math.min(wanted, ifraCap) : wanted);
    } else setPct(initial.pct);
  };

  const applyCustom = () => {
    const value = parse(customPct);
    if (value == null || value < PCT_RANGE[0] || value > PCT_RANGE[1]) return;
    setPct(round1(clampPct(value)));
    setCustomPct('');
  };

  // Hoeveel weeg je af?
  const totalG = useMemo(() => {
    if (isTrial) {
      const g = parse(trialG);
      return g != null && g > 0 ? g : null;
    }
    if (amountMode === 'g') {
      const g = parse(grams);
      return g != null && g > 0 ? g : null;
    }
    const count = parse(bottles);
    const ml = parse(bottleMl);
    return count != null && Number.isInteger(count) && count >= 1 && ml != null && ml > 0 ? count * ml * density : null;
  }, [isTrial, trialG, amountMode, grams, bottles, bottleMl, density]);

  /* Een lege formule weegt niets en kost niets: geen 4,86 g formule en 22,14 g alcohol uit het niets. */
  const weighFormula = empty || totalG == null ? 0 : isTrial ? totalG : (totalG * pct) / 100;
  const weighCarrier = empty || totalG == null || isTrial ? 0 : totalG - weighFormula;
  const factor = formulaG > 0 ? weighFormula / formulaG : 0;

  const short = realLines
    .map((line) => ({ ...line, need: line.grams * factor }))
    .filter((line) => line.stock != null && line.need > line.stock + 0.0005);
  const carrierShort = carrier && carrier.stock != null && weighCarrier > carrier.stock + 0.0005;
  const unpriced = realLines.filter((line) => line.pricePerG == null).length;
  const cost = empty
    ? 0
    : realLines.reduce((sum, line) => sum + line.grams * factor * (line.pricePerG ?? 0), 0) + weighCarrier * (carrier?.pricePerG ?? 0);

  /* Voor je weegt: dezelfde controle als op de server. */
  const checks: PreflightCheck[] = useMemo(() => {
    const out = buildPreflight({
      lines: realLines.map((line) => ({
        materialId: line.id,
        name: line.name,
        grams: line.grams,
        dilutionPct: line.dilutionPct ?? 100,
        isSolvent: Boolean(line.isSolvent),
        stock: line.stock,
        eff: line.eff ?? null,
        composition: line.composition === undefined ? [] : line.composition,
      })),
      carrier: carrier && !isTrial ? { materialId: carrier.id, name: carrier.name, stock: carrier.stock, inci: carrier.inci ?? null } : null,
      weighFormula,
      weighCarrier,
      category,
      byCas,
      purpose,
      specConfirmed,
      trial: isTrial,
    });
    return zeroLines > 0 && !empty ? [{ code: 'zero_lines', level: 'info', n: zeroLines }, ...out] : out;
  }, [realLines, carrier, isTrial, weighFormula, weighCarrier, category, byCas, purpose, specConfirmed, zeroLines, empty]); // eslint-disable-line react-hooks/exhaustive-deps
  const open_ = openChecks(checks);
  const blocking = blockingChecks(checks);
  const shownChecks = expanded || blocking.length > 0 ? checks : checks.filter((c) => c.level === 'info');
  const toggleSpec = (id: string, on: boolean) => setSpecConfirmed((cur) => (on ? [...new Set([...cur, id])] : cur.filter((x) => x !== id)));

  const addAlcohol = async () => {
    setAddingAlcohol(true);
    const id = await onAddAlcohol();
    setAddingAlcohol(false);
    if (id) setCarrierId(id);
  };

  const create = async () => {
    setError('');
    /* Met open controles: eerst de lijst tonen; de knop heet dan "Toch maken". */
    if (open_.length && !expanded) {
      setExpanded(true);
      return;
    }
    if (blocking.length) return;
    if (formulaG <= 0) {
      setError(nl ? 'Zet eerst grondstoffen op de weegschaal.' : 'Put materials on the scale first.');
      return;
    }
    if (totalG == null) {
      setError(nl ? 'Vul in hoeveel je maakt.' : 'Fill in how much you make.');
      return;
    }
    if (!isTrial && !carrier) {
      setError(nl ? 'Kies eerst een drager.' : 'Pick a carrier first.');
      return;
    }
    setBusy(true);
    if (!readOnly && !(await beforeCreate())) {
      setBusy(false);
      setError(nl ? 'Je formule bewaren lukte niet. Probeer opnieuw.' : 'Couldn’t save your formula. Try again.');
      return;
    }
    const choice: BatchChoice = isTrial ? { kind: 'trial' } : { kind, pct, carrierId: carrier!.id };
    const count = parse(bottles);
    const ml = parse(bottleMl);
    const pack =
      !isTrial && amountMode === 'bottles' && count != null && Number.isInteger(count) && count >= 1 && ml != null && ml > 0
        ? { bottles: count, bottle_ml: ml }
        : undefined;
    const result = await createBatch(versionId, totalG, pack, choice, {
      purpose,
      override: open_.length > 0,
      specConfirmed,
    });
    if (!result.ok) {
      setBusy(false);
      setError(
        result.reason === 'carrier'
          ? nl
            ? 'Die drager vind ik niet bij je grondstoffen. Kies een andere.'
            : 'That carrier isn’t in your materials. Pick another one.'
          : result.reason === 'preflight'
            ? L.bPfRefused
          : result.reason === 'empty'
            ? nl
              ? 'Deze versie heeft nog geen grondstoffen.'
              : 'This version has no materials yet.'
            : nl
              ? `De batch maken lukte niet${result.detail ? ` (${result.detail})` : ''}. Probeer opnieuw.`
              : `Couldn’t make the batch${result.detail ? ` (${result.detail})` : ''}. Try again.`,
      );
      return;
    }
    router.push(`/app/batches/${result.id}#weigh`);
  };

  const fillPct = isTrial ? 100 : Math.max(pct, 3);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={nl ? 'Batch maken' : 'Make a batch'}
      description={`${formulaName}, ${nl ? 'versie' : 'version'} ${versionNumber}`}
      size="lg"
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>
            {nl ? 'Annuleren' : 'Cancel'}
          </Button>
          <Button
            variant="primary"
            onClick={create}
            disabled={busy || empty || blocking.length > 0}
            aria-busy={busy}
            aria-describedby={empty || blocking.length ? 'batch-why' : undefined}
          >
            {busy
              ? nl
                ? 'Even geduld…'
                : 'One moment…'
              : blocking.length
                ? plural(L, 'bFixBlocking', blocking.length)
                : open_.length && expanded
                  ? L.bMakeAnyway
                  : L.bMake}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">

        {/* Wat maak je? */}
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-2 p-0 text-sm font-semibold text-ink">{nl ? 'Wat maak je?' : 'What are you making?'}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup">
            {MAKE.map((option) => {
              const active = make === option.key;
              const [title, help] = option[lang];
              return (
                <button
                  key={option.key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => pickMake(option.key)}
                  className={cx(
                    'flex min-h-[64px] flex-col items-start gap-0.5 rounded-control border px-3 py-2 text-left transition-colors',
                    active ? 'border-accent bg-tint' : 'border-line bg-solid hover:border-ink/25',
                  )}
                >
                  <span className={cx('text-sm font-semibold', active ? 'text-accent-ink' : 'text-ink')}>{title}</span>
                  <span className="text-xs leading-snug text-muted">{help}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Hoe sterk? */}
        {!isTrial && (
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-2 p-0 text-sm font-semibold text-ink">{nl ? 'Hoe sterk?' : 'How strong?'}</legend>
            <div className="flex flex-wrap items-center gap-1.5">
              {chips.map((chip) => {
                const active = Math.abs(chip.pct - pct) < 0.05;
                const blocked = ifraCap != null && chip.pct > ifraCap + 1e-9;
                return (
                  <button
                    key={chip.label}
                    type="button"
                    aria-pressed={active}
                    disabled={blocked}
                    title={blocked ? (nl ? `Boven IFRA cat. ${category}` : `Over IFRA cat. ${category}`) : undefined}
                    onClick={() => setPct(chip.pct)}
                    className={cx(
                      'h-8 rounded-control border px-3 text-sm font-medium whitespace-nowrap tabular-nums transition-colors',
                      active ? 'border-accent bg-tint text-accent-ink' : 'border-line bg-solid text-ink hover:border-ink/25',
                      blocked && 'cursor-not-allowed text-muted line-through opacity-60 hover:border-line',
                    )}
                  >
                    {chip.label}
                  </button>
                );
              })}
              <form
                className="flex items-center gap-1"
                onSubmit={(event) => {
                  event.preventDefault();
                  applyCustom();
                }}
              >
                <span className="w-16">
                  <Input
                    type="text"
                    inputMode="decimal"
                    value={customPct}
                    onChange={(event) => setCustomPct(event.target.value)}
                    onBlur={applyCustom}
                    placeholder={chips.some((c) => Math.abs(c.pct - pct) < 0.05) ? (nl ? 'eigen' : 'custom') : fmt(pct, 1)}
                    aria-label={nl ? 'Eigen sterkte in procent' : 'Custom strength in percent'}
                    className="!h-8 !px-2 text-right text-sm tabular-nums"
                  />
                </span>
                <span className="text-sm text-muted">%</span>
              </form>
            </div>

            {formulaG > 0 && ifraCap != null && (
              <p
                className={cx('m-0 mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm', overIfra ? 'text-danger' : 'text-muted')}
                role={overIfra ? 'alert' : undefined}
              >
                {overIfra ? (
                  <ShieldAlert className="size-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="size-3.5 shrink-0 text-success" aria-hidden="true" />
                )}
                {overIfra
                  ? nl
                    ? `Boven IFRA cat. ${category}. Je formule mag tot ${fmt(ifraCap, 1)}%.`
                    : `Over IFRA cat. ${category}. Your formula may go up to ${fmt(ifraCap, 1)}%.`
                  : nl
                    ? `Binnen IFRA cat. ${category}. Je formule mag tot ${fmt(ifraCap, 1)}%.`
                    : `Within IFRA cat. ${category}. Your formula may go up to ${fmt(ifraCap, 1)}%.`}
                {overIfra && (
                  <button type="button" onClick={() => setPct(ifraCap)} className="font-medium text-accent-ink hover:underline">
                    {nl ? `Zet op ${fmt(ifraCap, 1)}%` : `Set to ${fmt(ifraCap, 1)}%`}
                  </button>
                )}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted">
              <Droplets className="size-3.5 shrink-0 text-accent-ink" aria-hidden="true" />
              {options.length > 1 ? (
                <>
                  <span>{nl ? 'Aangevuld met' : 'Topped up with'}</span>
                  <Select
                    aria-label={nl ? 'Drager' : 'Carrier'}
                    value={carrier?.id ?? ''}
                    onChange={(event) => setCarrierId(event.target.value || null)}
                    className="!h-8 !w-auto max-w-[260px] !px-2 text-sm text-ink"
                  >
                    {options.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </>
              ) : carrier ? (
                <span>
                  {nl ? 'Aangevuld met ' : 'Topped up with '}
                  <span className="font-medium text-ink">{carrier.name}</span>
                </span>
              ) : kind === 'spray' ? (
                <span className="flex flex-1 flex-wrap items-center justify-between gap-2">
                  <span>{nl ? 'Je hebt nog geen parfumalcohol bij je grondstoffen.' : 'You have no perfumer’s alcohol in your materials yet.'}</span>
                  <Button size="sm" variant="secondary" onClick={addAlcohol} disabled={addingAlcohol} aria-busy={addingAlcohol}>
                    {nl ? 'Voeg parfumalcohol toe' : 'Add perfumer’s alcohol'}
                  </Button>
                </span>
              ) : (
                <span>
                  {kind === 'oil'
                    ? nl
                      ? 'Voeg een olie toe bij je grondstoffen en vink "oplosmiddel" aan, bv. jojoba.'
                      : 'Add an oil to your materials and tick "solvent", e.g. jojoba.'
                    : nl
                      ? 'Voeg een oplosmiddel toe bij je grondstoffen.'
                      : 'Add a solvent to your materials.'}
                </span>
              )}
            </div>
          </fieldset>
        )}

        {/* Hoeveel? */}
        <fieldset className="m-0 border-0 p-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <legend className="float-left p-0 text-sm font-semibold text-ink">{nl ? 'Hoeveel?' : 'How much?'}</legend>
            {!isTrial && (
              <Segmented
                value={amountMode}
                onChange={setAmountMode}
                label={nl ? 'Hoeveelheid in' : 'Amount in'}
                options={[
                  { value: 'bottles', label: nl ? 'Flesjes' : 'Bottles' },
                  { value: 'g', label: nl ? 'Gram' : 'Grams' },
                ]}
              />
            )}
          </div>
          {isTrial ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-20">
                <Input
                  type="text"
                  inputMode="decimal"
                  value={trialG}
                  onChange={(event) => setTrialG(event.target.value)}
                  aria-label={nl ? 'Gram formule' : 'Grams of formula'}
                  className="!h-8 text-right font-mono tabular-nums"
                />
              </span>
              <span className="mr-2 text-sm text-muted">{nl ? 'g formule' : 'g formula'}</span>
              {TRIAL_CHIPS.map((g) => (
                <Chip key={g} active={parse(trialG) === g} onClick={() => setTrialG(String(g))}>
                  {g} g
                </Chip>
              ))}
            </div>
          ) : amountMode === 'bottles' ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
                <span className="w-16">
                  <Input
                    type="text"
                    inputMode="numeric"
                    value={bottles}
                    onChange={(event) => setBottles(event.target.value)}
                    aria-label={nl ? 'Aantal flesjes' : 'Number of bottles'}
                    className="!h-8 text-right font-mono tabular-nums"
                  />
                </span>
                <span>{nl ? 'flesjes van' : 'bottles of'}</span>
                <span className="w-16">
                  <Input
                    type="text"
                    inputMode="decimal"
                    value={bottleMl}
                    onChange={(event) => setBottleMl(event.target.value)}
                    aria-label={nl ? 'Milliliter per flesje' : 'Millilitres per bottle'}
                    className="!h-8 text-right font-mono tabular-nums"
                  />
                </span>
                <span>ml</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {BOTTLE_CHIPS.map(([count, ml]) => (
                  <Chip
                    key={`${count}x${ml}`}
                    active={parse(bottles) === count && parse(bottleMl) === ml}
                    onClick={() => {
                      setBottles(String(count));
                      setBottleMl(String(ml));
                    }}
                  >
                    {count} × {ml} ml
                  </Chip>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-20">
                <Input
                  type="text"
                  inputMode="decimal"
                  value={grams}
                  onChange={(event) => setGrams(event.target.value)}
                  placeholder="30"
                  aria-label={nl ? 'Gram in totaal' : 'Grams in total'}
                  className="!h-8 text-right font-mono tabular-nums"
                />
              </span>
              <span className="mr-2 text-sm text-muted">{nl ? 'g in totaal' : 'g in total'}</span>
              {[10, 30, 50, 100].map((g) => (
                <Chip key={g} active={parse(grams) === g} onClick={() => setGrams(String(g))}>
                  {g} g
                </Chip>
              ))}
            </div>
          )}
        </fieldset>

        {/* Je weegt: het flesje vult zich met je formule en de drager. Een lege formule: niets om te tonen. */}
        {empty ? (
          <Empty>
            <p className="m-0" id="batch-why">{L.bEmptyHelp}</p>
          </Empty>
        ) : (
        <section className="grid grid-cols-[56px_minmax(0,1fr)] items-end gap-4 rounded-card border border-line bg-fill/30 p-4" aria-live="polite">
          <div
            className={cx(
              'relative w-[56px] overflow-hidden border border-line bg-solid',
              isTrial ? 'h-[84px] rounded-b-card rounded-t-sm' : 'h-[120px] rounded-b-[20px] rounded-t-sm',
            )}
            aria-hidden="true"
          >
            <div className="absolute inset-x-0 bottom-0 bg-[#e8eef5] transition-[height] duration-300" style={{ height: totalG ? '100%' : '0%' }} />
            <div className="absolute inset-x-0 bottom-0 bg-accent/70 transition-[height] duration-300" style={{ height: totalG ? `${fillPct}%` : '0%' }} />
          </div>
          <div className="min-w-0 text-sm">
            <h3 className="m-0 mb-1.5 text-sm font-semibold text-ink">{nl ? 'Je weegt' : 'You weigh'}</h3>
            {totalG == null ? (
              <p className="m-0 text-muted">{nl ? 'Vul hierboven in hoeveel je maakt.' : 'Fill in above how much you make.'}</p>
            ) : (
              <dl className="m-0 space-y-1">
                <Row
                  label={nl ? `Je formule (${lines.length} ${lines.length === 1 ? 'grondstof' : 'grondstoffen'})` : `Your formula (${lines.length} ${lines.length === 1 ? 'material' : 'materials'})`}
                  value={`${fmt(weighFormula, 2)} g`}
                />
                {!isTrial && <Row label={carrier?.name ?? (nl ? 'Drager' : 'Carrier')} value={`${fmt(weighCarrier, 2)} g`} />}
                {!isTrial && (
                  <Row
                    label={nl ? 'Samen' : 'Total'}
                    value={`${fmt(totalG, 1)} g, ±${fmt(totalG / density, 0)} ml`}
                    strong
                  />
                )}
                {cost > 0 && (
                  <Row
                    label={unpriced ? (nl ? `Kosten (${unpriced} zonder prijs)` : `Cost (${unpriced} without price)`) : nl ? 'Kosten' : 'Cost'}
                    value={money(cost)}
                    muted
                  />
                )}
              </dl>
            )}
            {totalG != null && formulaG > 0 && (
              <div className="mt-2.5 border-t border-line pt-2.5 text-sm">
                {short.length || carrierShort ? (
                  <div className="flex items-start gap-1.5 text-warn-ink">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <p className="m-0">
                      {nl ? 'Te weinig voorraad: ' : 'Not enough stock: '}
                      {[
                        ...short.map((line) =>
                          nl
                            ? `${line.name} (${fmt(line.need, 2)} g nodig, ${fmt(line.stock ?? 0, 2)} g over)`
                            : `${line.name} (${fmt(line.need, 2)} g needed, ${fmt(line.stock ?? 0, 2)} g left)`,
                        ),
                        ...(carrierShort && carrier
                          ? [nl ? `${carrier.name} (${fmt(weighCarrier, 1)} g nodig)` : `${carrier.name} (${fmt(weighCarrier, 1)} g needed)`]
                          : []),
                      ].join(', ')}
                      .
                    </p>
                  </div>
                ) : (
                  <p className="m-0 flex items-center gap-1.5 text-muted">
                    <Check className="size-3.5 shrink-0 text-success" aria-hidden="true" />
                    {nl ? 'Genoeg voorraad voor wat je bijhoudt.' : 'Enough stock for what you track.'}
                  </p>
                )}
              </div>
            )}
          </div>
        </section>

        ) /* einde lege toestand */}

        {/* Voor je weegt: controle met links om op te lossen, en het doel van de batch. */}
        {!empty && (
          <section aria-labelledby="pf-title" className="rounded-card bg-fill/40 p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 id="pf-title" className="m-0 text-sm font-semibold text-ink">
                {L.bPfTitle}
                <span className="ml-2 text-xs font-normal text-muted">{L.bPfCategory.replace('{cat}', category)}</span>
              </h3>
              <Segmented
                value={purpose}
                onChange={(next) => {
                  setPurpose(next);
                  setExpanded(false);
                }}
                label={L.bPurpose}
                options={[
                  { value: 'me', label: L.bPurposeMe },
                  { value: 'gift', label: L.bPurposeGift },
                  { value: 'sale', label: L.bPurposeSale },
                ]}
              />
            </div>
            {purpose === 'sale' && <p className="m-0 mb-2 text-xs text-muted">{L.bPurposeSaleHelp}</p>}
            {open_.length === 0 ? (
              <p className="m-0 flex items-center gap-1.5 text-sm text-muted">
                <Check className="size-3.5 shrink-0 text-success" aria-hidden="true" />
                {L.bPfClear}
              </p>
            ) : (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-expanded={expanded}
                aria-controls="pf-list"
                className="inline-flex min-h-6 items-center gap-1.5 text-sm font-medium text-warn-ink hover:underline"
              >
                <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                {plural(L, 'bPfOpenN', open_.length)} · {expanded ? L.bHide : L.bShow}
              </button>
            )}
            {shownChecks.length > 0 && (
              <ul id="pf-list" className="m-0 mt-2 list-none space-y-1.5 p-0">
                {shownChecks.map((c, n) => {
                    const href = fixHref(c);
                    return (
                      <li key={`${c.code}-${c.materialId ?? c.name ?? n}`} className="flex flex-wrap items-start gap-x-2 gap-y-1 text-sm">
                        <span className={cx('mt-0.5 shrink-0', c.level === 'block' ? 'text-danger' : c.level === 'warn' ? 'text-warn-ink' : 'text-muted')} aria-hidden="true">
                          {c.level === 'info' ? <Info className="size-3.5" /> : <ShieldAlert className="size-3.5" />}
                        </span>
                        <span className="min-w-0 flex-1 text-ink">
                          {preflightText(c, L, f, category)}
                          <span className="sr-only"> ({c.level === 'block' ? L.bPfBlockLevel : L.bPfWarnLevel})</span>
                        </span>
                        {c.code === 'ifra_spec' && c.materialId ? (
                          <CheckBox
                            label={L.bPfSpecConfirm}
                            checked={specConfirmed.includes(c.materialId)}
                            onChange={(event) => toggleSpec(c.materialId!, event.target.checked)}
                          />
                        ) : href ? (
                          <Link href={href} className="inline-flex min-h-6 items-center text-sm font-medium text-accent-ink hover:underline">
                            {c.fix === 'stock' ? L.bPfFixStock : c.fix === 'allergens' ? L.bPfFixAllergens : c.fix === 'inci' ? L.bPfFixInci : c.code === 'ifra_unverified' ? L.bPfFixCheck : L.bPfFixIfra}
                          </Link>
                        ) : null}
                      </li>
                    );
                  })}
              </ul>
            )}
            {blocking.length > 0 && (
              <p id="batch-why" className="m-0 mt-2 text-sm text-danger" role="status">
                {plural(L, 'bFixBlocking', blocking.length)}
              </p>
            )}
          </section>
        )}
        {firstBatch && !empty && amountMode === 'g' && !isTrial && <p className="m-0 -mt-2 text-xs text-muted">{L.bFirstBatch}</p>}

        {error && (
          <p className="m-0 text-sm text-danger" role="alert">
            {error}
          </p>
        )}
      </div>

    </Drawer>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cx(
        'h-8 rounded-control border px-2.5 text-sm whitespace-nowrap tabular-nums transition-colors',
        active ? 'border-accent bg-tint font-medium text-accent-ink' : 'border-line bg-solid text-muted hover:text-ink',
      )}
    >
      {children}
    </button>
  );
}

function Row({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className={cx('flex items-baseline justify-between gap-3', muted && 'text-muted', strong && 'border-t border-line pt-1')}>
      <dt className="min-w-0 truncate">{label}</dt>
      <dd className={cx('m-0 shrink-0 font-mono tabular-nums', strong && 'font-semibold')}>{value}</dd>
    </div>
  );
}
