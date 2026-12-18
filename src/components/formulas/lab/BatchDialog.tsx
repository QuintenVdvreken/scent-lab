'use client';

import { plural } from '@/lib/utils/i18n/plural';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AlertTriangle, Check, Info, ShieldAlert } from 'lucide-react';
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
  /* Een bevestigde specificatie verdwijnt uit de controles (buildPreflight slaat hem over), dus het vinkje kan alleen aan. */
  const confirmSpec = (id: string) => setSpecConfirmed((cur) => [...new Set([...cur, id])]);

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
    /* De knop is uitgeschakeld bij een lege formule of blokkerende controles. */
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

  const help = MAKE.find((option) => option.key === make)![lang][1];
  const strengthLabel = isTrial ? null : chips.find((c) => Math.abs(c.pct - pct) < 0.05)?.label ?? `${fmt(pct, 1)}%`;
  /* Alleen wat aandacht vraagt staat open: blokkades en waarschuwingen. Info (zoals voorraad die je niet bijhoudt) zit achter "Toon". */
  const shownChecks = expanded || blocking.length > 0 ? checks : [];
  const checksOpen = expanded || blocking.length > 0;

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
      <div className="flex flex-col gap-6">
        {/* 1. Wat maak je? */}
        <section aria-labelledby="bd-make">
          <h3 id="bd-make" className="m-0 mb-2 text-sm font-semibold text-ink">
            {nl ? 'Wat maak je?' : 'What are you making?'}
          </h3>
          <Segmented
            value={make}
            onChange={pickMake}
            label={nl ? 'Wat maak je?' : 'What are you making?'}
            options={MAKE.map((option) => ({ value: option.key, label: option[lang][0] }))}
          />
          <p className="m-0 mt-1.5 text-xs text-muted">{help}</p>
        </section>

        {/* 2. Hoe sterk? */}
        {!isTrial && (
          <section aria-labelledby="bd-strength">
            <h3 id="bd-strength" className="m-0 mb-2 text-sm font-semibold text-ink">
              {nl ? 'Hoe sterk?' : 'How strong?'}
            </h3>
            <div className="flex flex-wrap items-center gap-1.5">
              {chips.map((chip) => {
                const active = Math.abs(chip.pct - pct) < 0.05;
                const blocked = ifraCap != null && chip.pct > ifraCap + 1e-9;
                return (
                  <button
                    key={chip.label}
                    type="button"
                    aria-pressed={active}
                    disabled={blocked && !active}
                    title={blocked ? (nl ? `Boven IFRA cat. ${category}` : `Over IFRA cat. ${category}`) : undefined}
                    onClick={() => setPct(chip.pct)}
                    className={cx(
                      'h-8 rounded-control border px-3 text-sm font-medium whitespace-nowrap tabular-nums transition-colors',
                      active
                        ? blocked
                          ? 'border-danger bg-danger/10 text-danger'
                          : 'border-accent bg-tint text-accent-ink'
                        : 'border-line bg-solid text-ink hover:border-ink/25',
                      blocked && !active && 'cursor-not-allowed text-muted line-through opacity-60 hover:border-line',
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

            {/* Alleen als het misgaat: binnen de limiet zegt de app niets. */}
            {formulaG > 0 && overIfra && ifraCap != null && (
              <p className="m-0 mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm text-danger" role="alert">
                <ShieldAlert className="size-3.5 shrink-0" aria-hidden="true" />
                {nl
                  ? `Boven IFRA cat. ${category}: je formule mag tot ${fmt(ifraCap, 1)}%.`
                  : `Over IFRA cat. ${category}: your formula may go up to ${fmt(ifraCap, 1)}%.`}
                <button type="button" onClick={() => setPct(ifraCap)} className="font-medium text-accent-ink hover:underline">
                  {nl ? `Zet op ${fmt(ifraCap, 1)}%` : `Set to ${fmt(ifraCap, 1)}%`}
                </button>
              </p>
            )}

            {/* De drager: alleen een keuze als er iets te kiezen of te regelen valt. */}
            {options.length > 1 ? (
              <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted">
                <span>{nl ? 'Aangevuld met' : 'Topped up with'}</span>
                <Select
                  aria-label={nl ? 'Drager' : 'Carrier'}
                  /* Met meer dan één optie is er altijd een drager gekozen. */
                  value={carrier!.id}
                  onChange={(event) => setCarrierId(event.target.value)}
                  className="!h-8 !w-auto max-w-[260px] !px-2 text-sm text-ink"
                >
                  {options.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </label>
            ) : !carrier && kind === 'spray' ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
                <span>{nl ? 'Je hebt nog geen parfumalcohol bij je grondstoffen.' : 'You have no perfumer’s alcohol in your materials yet.'}</span>
                <Button size="sm" variant="secondary" onClick={addAlcohol} disabled={addingAlcohol} aria-busy={addingAlcohol}>
                  {nl ? 'Voeg parfumalcohol toe' : 'Add perfumer’s alcohol'}
                </Button>
              </div>
            ) : !carrier ? (
              <p className="m-0 mt-3 text-sm text-muted">
                {kind === 'oil'
                  ? nl
                    ? 'Voeg een olie toe bij je grondstoffen en vink "oplosmiddel" aan, bv. jojoba.'
                    : 'Add an oil to your materials and tick "solvent", e.g. jojoba.'
                  : nl
                    ? 'Voeg een oplosmiddel toe bij je grondstoffen.'
                    : 'Add a solvent to your materials.'}
              </p>
            ) : null}
          </section>
        )}

        {/* 3. Hoeveel? */}
        <section aria-labelledby="bd-amount">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 id="bd-amount" className="m-0 text-sm font-semibold text-ink">
              {nl ? 'Hoeveel?' : 'How much?'}
            </h3>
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
          {firstBatch && !empty && amountMode === 'g' && !isTrial && <p className="m-0 mt-1.5 text-xs text-muted">{L.bFirstBatch}</p>}
        </section>

        {/* 4. Het resultaat: wat je afweegt, in één blok. */}
        {empty ? (
          <Empty>
            <p className="m-0" id="batch-why">{L.bEmptyHelp}</p>
          </Empty>
        ) : (
          <section aria-labelledby="bd-weigh" aria-live="polite" className="rounded-card bg-fill/40 p-4 text-sm">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h3 id="bd-weigh" className="m-0 text-sm font-semibold text-ink">
                {nl ? 'Je weegt' : 'You weigh'}
              </h3>
              {strengthLabel && <span className="text-xs text-muted tabular-nums">{strengthLabel}</span>}
            </div>
            {totalG == null ? (
              <p className="m-0 text-muted">{nl ? 'Vul hierboven in hoeveel je maakt.' : 'Fill in above how much you make.'}</p>
            ) : (
              <dl className="m-0 space-y-1">
                <Row
                  label={
                    nl
                      ? `Je formule (${realLines.length} ${realLines.length === 1 ? 'grondstof' : 'grondstoffen'})`
                      : `Your formula (${realLines.length} ${realLines.length === 1 ? 'material' : 'materials'})`
                  }
                  value={`${fmt(weighFormula, 2)} g`}
                />
                {!isTrial && <Row label={carrier?.name ?? (nl ? 'Drager' : 'Carrier')} value={`${fmt(weighCarrier, 2)} g`} />}
                {!isTrial && <Row label={nl ? 'Samen' : 'Total'} value={`${fmt(totalG, 1)} g, ±${fmt(totalG / density, 0)} ml`} strong />}
                {cost > 0 && (
                  <Row
                    label={unpriced ? (nl ? `Kosten (${unpriced} zonder prijs)` : `Cost (${unpriced} without price)`) : nl ? 'Kosten' : 'Cost'}
                    value={money(cost)}
                    muted
                  />
                )}
              </dl>
            )}
            {totalG != null && (short.length > 0 || carrierShort) && (
              <div className="mt-2.5 flex items-start gap-1.5 border-t border-line pt-2.5 text-warn-ink">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <p className="m-0">
                  {nl ? 'Te weinig voorraad: ' : 'Not enough stock: '}
                  {[
                    ...short.map((line) =>
                      nl
                        ? `${line.name} (${fmt(line.need, 2)} g nodig, ${fmt(line.stock!, 2)} g over)`
                        : `${line.name} (${fmt(line.need, 2)} g needed, ${fmt(line.stock!, 2)} g left)`,
                    ),
                    ...(carrierShort
                      ? [nl ? `${carrier!.name} (${fmt(weighCarrier, 1)} g nodig)` : `${carrier!.name} (${fmt(weighCarrier, 1)} g needed)`]
                      : []),
                  ].join(', ')}
                  .
                </p>
              </div>
            )}
          </section>
        )}

        {/* 5. Controles: één regel. De details en "voor wie" klappen open als je wilt, of vanzelf als iets blokkeert. */}
        {!empty && (
          <section aria-labelledby="pf-title" className="-mt-2">
            <h3 id="pf-title" className="sr-only">
              {L.bPfTitle}
            </h3>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              {open_.length === 0 ? (
                <span className="flex items-center gap-1.5 text-muted">
                  <Check className="size-3.5 shrink-0 text-success-ink" aria-hidden="true" />
                  {L.bPfClear}
                  {purpose !== 'me' && ` · ${purpose === 'gift' ? L.bPurposeGift : L.bPurposeSale}`}
                </span>
              ) : (
                <span className={cx('flex items-center gap-1.5 font-medium', blocking.length ? 'text-danger' : 'text-warn-ink')}>
                  <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                  {plural(L, 'bPfOpenN', open_.length)}
                </span>
              )}
              {blocking.length === 0 && (
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  aria-expanded={checksOpen}
                  aria-controls="pf-details"
                  className="inline-flex min-h-6 items-center text-sm font-medium text-accent-ink hover:underline"
                >
                  {checksOpen ? L.bHide : L.bShow}
                </button>
              )}
            </div>

            {checksOpen && (
              <div id="pf-details" className="mt-3 space-y-3 rounded-card bg-fill/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted">{L.bPfCategory.replace('{cat}', category)}</span>
                  <Segmented
                    value={purpose}
                    onChange={(next) => setPurpose(next)}
                    label={L.bPurpose}
                    options={[
                      { value: 'me', label: L.bPurposeMe },
                      { value: 'gift', label: L.bPurposeGift },
                      { value: 'sale', label: L.bPurposeSale },
                    ]}
                  />
                </div>
                {purpose === 'sale' && <p className="m-0 text-xs text-muted">{L.bPurposeSaleHelp}</p>}
                {shownChecks.length > 0 && (
                  <ul id="pf-list" className="m-0 list-none space-y-1.5 p-0">
                    {shownChecks.map((c, n) => {
                      const href = fixHref(c);
                      return (
                        <li key={`${c.code}-${c.materialId ?? c.name ?? n}`} className="flex flex-wrap items-start gap-x-2 gap-y-1 text-sm">
                          <span className={cx('mt-0.5 shrink-0', c.level === 'block' ? 'text-danger' : c.level === 'warn' ? 'text-warn-ink' : 'text-muted')} aria-hidden="true">
                            {c.level === 'info' ? <Info className="size-3.5" /> : <ShieldAlert className="size-3.5" />}
                          </span>
                          <span className={cx('min-w-0 flex-1', c.level === 'info' ? 'text-muted' : 'text-ink')}>
                            {preflightText(c, L, f, category)}
                            <span className="sr-only"> ({c.level === 'block' ? L.bPfBlockLevel : L.bPfWarnLevel})</span>
                          </span>
                          {c.code === 'ifra_spec' && c.materialId ? (
                            <CheckBox
                              label={L.bPfSpecConfirm}
                              checked={false}
                              onChange={() => confirmSpec(c.materialId!)}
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
              </div>
            )}
            {blocking.length > 0 && (
              <p id="batch-why" className="m-0 mt-2 text-sm text-danger" role="status">
                {plural(L, 'bFixBlocking', blocking.length)}
              </p>
            )}
          </section>
        )}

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
