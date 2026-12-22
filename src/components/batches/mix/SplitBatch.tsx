'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, Copy, Trash2 } from 'lucide-react';
import { splitBatch, type SplitBatchResult } from '@/app/actions/mix';
import { CheckList, WeighRow, weighDigits } from '@/components/batches/MixParts';
import { weighStore } from '@/components/batches/weigh/weighStore';
import { Button, Drawer, Field, Input, Notice, chipClass, cx } from '@/components/ui';
import { EPS, carrierNeed, defaultPart, round3, spread, strengthOf } from '@/lib/batches/mix';
import { lookupIn, type MixMaterial } from '@/lib/batches/mixMaterials';
import { blockingChecks, checkGlass, openChecks } from '@/lib/batches/preflight';
import { MODS } from '@/lib/rounds';
import { num } from '@/lib/materials';
import { plural } from '@/lib/utils/i18n/plural';
import { fill, kText, type KText } from '@/lib/i18n/wp/k';
import { makeFormat } from '@/lib/utils/format';
import { MixLoading, OnlyAdd } from './AddToBatch';
import AlcoholChoice, { carrierOf, type AlcoholDraft } from './AlcoholChoice';
import ExtraLines, { extraGrams, type ExtraDraft } from './ExtraLines';
import type { MixInfo } from './mixInfo';
import WishFill from '@/components/batches/tune/WishFill';
import { useMixMaterials } from './useMixMaterials';

export interface VariantStart {
  g: number;
  label: string;
  add: { materialId: string; g: number }[];
}
interface Variant {
  key: number;
  g: string;
  /** Eigen naam; null volgt wat je toevoegt. */
  label: string | null;
  add: ExtraDraft[];
  alcohol: AlcoholDraft;
}

type Reason = Extract<SplitBatchResult, { ok: false }>['reason'];

/**
 * Een gemengde batch verdelen in varianten: hoeveel, hoeveel gram elk, en wat er per variant bij komt. De grammen
 * staan al ingevuld, met een beetje over.
 */
export default function SplitBatch({ open, onClose, info, last, start, aiEnabled = false, nl, L }: { open: boolean; onClose: () => void; info: MixInfo; last: boolean; start: VariantStart[] | null; aiEnabled?: boolean; nl: boolean; L: Record<string, string> }) {
  const router = useRouter();
  const k = kText(nl);
  const f = makeFormat(nl ? 'nl' : 'en');
  const g3 = (value: number) => f.g(value, { dp: 3 });
  const load = useMixMaterials(open);
  const materials = load.data?.materials ?? [];
  const solvents = materials.filter((m) => m.isSolvent).map((m) => ({ id: m.id, name: m.name, pricePerG: null, stock: m.stock, inci: m.inci }));

  const plain: AlcoholDraft = { on: false, kind: 'spray', pct: info.defaultPct, carrierId: null };
  const serial = useRef(0);
  const roundId = useRef('');
  const make = (g: number, over: Partial<Variant> = {}): Variant => ({ key: ++serial.current, g: String(g), label: null, add: [], alcohol: plain, ...over });
  const [variants, setVariants] = useState<Variant[]>([]);
  const [same, setSame] = useState(true);
  const [shared, setShared] = useState<AlcoholDraft>(plain);
  /* Telefoon: één kaart open tegelijk. */
  const [openKey, setOpenKey] = useState(0);
  const [specs, setSpecs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    /* Eén ronde per keer dat je hem opent: dubbel klikken maakt er nooit twee. */
    roundId.current = crypto.randomUUID();
    const next = start
      ? start.map((v) => make(v.g, { label: v.label || null, add: v.add.map((line) => ({ materialId: line.materialId, g: String(line.g) })) }))
      : last
        ? [make(info.left)]
        : [1, 2, 3].map(() => make(defaultPart(info.left, 3)));
    setVariants(next);
    setOpenKey(next[0].key);
    setSame(true);
    setShared(plain);
    setSpecs([]);
    setError('');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const count = (n: number) => {
    const g = defaultPart(info.left, n);
    setVariants((cur) => Array.from({ length: n }, (_, i) => (cur[i] ? { ...cur[i], g: String(g) } : make(g))));
  };
  const patch = (key: number, next: Partial<Variant>) => setVariants((cur) => cur.map((v) => (v.key === key ? { ...v, ...next } : v)));

  const fixed = info.glass.carrier > 0 ? info.product : null;
  const plans = variants.map((variant, i) => {
    const typed = num(variant.g);
    const g = typed != null && typed >= 0.001 ? round3(typed) : null;
    const extra = variant.add.map((line) => ({ material_id: line.materialId, name: nameIn(materials, line.materialId), grams: extraGrams(line) }));
    const part = spread(g ?? 0, info.glass.lines.map((line) => line.grams));
    const base = info.glass.lines.map((line, n) => ({ material_id: line.material_id, grams: part[n], carrier: line.carrier }));
    const oil = round3(base.reduce((sum, line) => sum + (line.carrier ? 0 : line.grams), 0) + extra.reduce((sum, line) => sum + (line.grams ?? 0), 0));
    const alcohol = fixed ? null : same ? shared : variant.alcohol;
    const carrier = alcohol?.on ? carrierOf(alcohol.carrierId ? alcohol : { ...alcohol, carrierId: solvents.find((s) => /ethanol|alcohol/i.test(s.name))?.id ?? null }, solvents) : null;
    const pour = alcohol?.on ? carrierNeed(oil, 0, alcohol.pct) : 0;
    const added = [...extra.map((line) => ({ material_id: line.material_id, grams: line.grams ?? 0, carrier: false })), ...(carrier ? [{ material_id: carrier.id, grams: pour, carrier: true }] : [])];
    const auto = extra.length ? extra.map((line) => `+${line.grams == null ? '' : `${g3(line.grams)} `}${line.name}`).join(', ').slice(0, 60) : k.kSplitUnchanged;
    const ready = g != null && extra.every((line) => line.grams != null) && (!alcohol?.on || carrier != null);
    const total = round3((g ?? 0) + added.reduce((sum, line) => sum + line.grams, 0));
    return { variant, mod: MODS[i], g, extra, base, oil, alcohol, carrier, pour, added, label: variant.label?.trim() || auto, ready, total, strength: total > oil ? strengthOf(oil, total - oil) : null };
  });
  const taken = round3(plans.reduce((sum, plan) => sum + (plan.g ?? 0), 0));
  const over = round3(taken - info.left);
  const allAdded = plans.flatMap((plan) => plan.added);
  const checks = plans.map((plan) =>
    load.data && plan.ready
      ? checkGlass(
          { lines: [...plan.base, ...plan.added], added: allAdded, carrierId: fixed?.carrierId ?? plan.carrier?.id ?? null, category: info.category, byCas: load.data.byCas, purpose: info.purpose, specConfirmed: [...info.specConfirmed, ...specs] },
          lookupIn(materials),
        )
      : [],
  );
  const warnings = checks.flatMap(openChecks);
  const blocking = blockingChecks(warnings);
  const noCarrier = plans.some((plan) => plan.alcohol?.on && !plan.carrier);
  const why =
    over > EPS ? fill(k.kErrShort, { g: g3(over) }) : plans.some((plan) => plan.g == null) ? k.kSplitGrams : noCarrier ? k.kMixPickCarrier : plans.some((plan) => !plan.ready) ? k.kMixAddGrams : blocking.length ? plural(L, 'bFixBlocking', blocking.length) : null;
  const solo = last || variants.length === 1;

  const save = async () => {
    setBusy(true);
    setError('');
    const settled = await weighStore(info.batchId).settle();
    const result: SplitBatchResult = !settled
      ? { ok: false, reason: 'db' }
      : await splitBatch(info.batchId, {
          roundId: roundId.current,
          variants: plans.map((plan) => ({
            g: plan.g!,
            label: plan.label,
            add: plan.extra.map((line) => ({ materialId: line.material_id, g: line.grams! })),
            alcohol: plan.carrier ? { kind: plan.alcohol!.kind, pct: plan.alcohol!.pct, carrierId: plan.carrier.id } : null,
          })),
          override: warnings.length > 0,
          specConfirmed: specs,
          expect: { left_g: info.left },
        }).catch(() => ({ ok: false, reason: 'db' }) as const);
    if (result.ok) {
      router.push(`/app/rounds/${result.roundId}`);
      return;
    }
    setBusy(false);
    setError(errorText(result.reason, k, g3(Math.max(0, over))));
    if (result.reason === 'changed') router.refresh();
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={last ? fill(k.kUseLast, { g: g3(info.left) }) : k.kSplitTitle}
      description={info.number}
      size="xl"
      footer={
        <>
          <p className={cx('m-0 min-w-0 flex-1 text-sm tabular-nums max-sm:basis-full', over > EPS ? 'font-medium text-danger' : 'text-muted')} aria-live="polite">
            {over > EPS ? fill(k.kErrShort, { g: g3(over) }) : fill(k.kSplitLeft, { left: g3(Math.max(0, -over)), total: g3(info.left) })}
          </p>
          <Button variant="quiet" onClick={onClose}>
            {L.cancel}
          </Button>
          <Button variant="primary" onClick={() => void save()} disabled={busy || !load.data || why !== null} aria-busy={busy} aria-describedby={why ? 'split-why' : undefined}>
            {busy ? k.kMakeBusy : warnings.length && !blocking.length ? L.bMakeAnyway : solo ? k.kSplitGoOne : fill(k.kSplitGo, { n: variants.length })}
          </Button>
        </>
      }
    >
      {!load.data ? (
        <MixLoading failed={load.failed} retry={load.retry} k={k} />
      ) : (
        <div className="grid gap-6">
          {!last && (
            <section aria-labelledby="split-n">
              <h3 id="split-n" className="m-0 mb-2 text-base font-semibold text-ink">
                {k.kSplitHow}
              </h3>
              <div role="group" aria-labelledby="split-n" className="flex gap-1.5">
                {[2, 3, 4].map((n) => (
                  <button key={n} type="button" aria-pressed={variants.length === n} onClick={() => count(n)} className={cx(chipClass(variants.length === n), 'min-w-12')}>
                    {n}
                  </button>
                ))}
              </div>
            </section>
          )}
          {!fixed && (
            <section aria-labelledby="split-alc">
              <h3 id="split-alc" className="m-0 mb-2 text-base font-semibold text-ink">
                {k.kMakeAlcohol}
              </h3>
              {variants.length > 1 && (shared.on || !same) && (
                <label className="mb-3 flex min-h-11 w-fit cursor-pointer items-center gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    checked={same}
                    onChange={(e) => {
                      setSame(e.target.checked);
                      /* Per variant kiezen begint waar je was. */
                      if (!e.target.checked) setVariants((cur) => cur.map((v) => ({ ...v, alcohol: shared })));
                    }}
                    className="size-4 accent-[var(--blue)]"
                  />
                  {k.kSplitSame}
                </label>
              )}
              {same && <AlcoholChoice value={{ ...shared, carrierId: plans[0]?.carrier?.id ?? shared.carrierId }} onChange={setShared} solvents={solvents} onAdded={load.retry} presets={info.presets} label={k.kMakeAlcohol} noLabel={k.kNotYet} k={k} f={f} />}
            </section>
          )}
          {!last && <p className="m-0 max-w-[65ch] text-sm text-muted">{k.kSplitFree}</p>}
          <ul className={cx('m-0 grid list-none gap-4 p-0', variants.length > 1 && 'md:grid-cols-2')}>
            {plans.map((plan, i) => {
              const { variant } = plan;
              const isOpen = openKey === variant.key;
              const digits = weighDigits([plan.g ?? 0, ...plan.added.map((line) => line.grams)]);
              const g = (value: number) => f.g(value, { dp: digits, fixed: true });
              const title = fill(k.kSplitVariant, { mod: plan.mod });
              const field = `split-${variant.key}`;
              return (
                <li key={variant.key} aria-label={title} className="rounded-card bg-fill p-4">
                  {variants.length > 1 && (
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setOpenKey(isOpen ? 0 : variant.key)} aria-expanded={isOpen} aria-controls={`${field}-body`} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left md:pointer-events-none">
                        <strong className="shrink-0 text-base text-ink">{title}</strong>
                        <span className="min-w-0 truncate text-sm text-muted md:hidden">{plan.label}</span>
                        <ChevronDown className={cx('ml-auto size-4 shrink-0 text-muted transition-transform md:hidden', isOpen && 'rotate-180')} aria-hidden="true" />
                      </button>
                      {variants.length < 4 && (
                        <Button
                          variant="quiet"
                          size="sm"
                          aria-label={`${k.kSplitCopy}: ${title}`}
                          title={k.kSplitCopy}
                          onClick={() => {
                            const copy = { ...variant, key: ++serial.current };
                            setVariants((cur) => [...cur.slice(0, i + 1), copy, ...cur.slice(i + 1)]);
                            setOpenKey(copy.key);
                          }}
                        >
                          <Copy className="size-4" aria-hidden="true" />
                        </Button>
                      )}
                      <Button variant="quiet" size="sm" aria-label={`${k.kSplitRemove}: ${title}`} title={k.kSplitRemove} onClick={() => setVariants((cur) => cur.filter((v) => v.key !== variant.key))}>
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  )}
                  <div id={`${field}-body`} className={cx('grid gap-4', variants.length > 1 && 'pt-2', variants.length > 1 && !isOpen && 'max-md:hidden')}>
                    <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3">
                      <Field label={k.kSwGrams} htmlFor={`${field}-g`} className="mb-0!">
                        <Input id={`${field}-g`} type="text" inputMode="decimal" value={variant.g} onChange={(e) => patch(variant.key, { g: e.target.value })} aria-label={`${k.kSplitFrom}, ${title}`} className="text-right tabular-nums" />
                      </Field>
                      <Field label={k.kSplitWant} htmlFor={`${field}-l`} className="mb-0!">
                        <Input id={`${field}-l`} type="text" maxLength={60} value={variant.label ?? (plan.extra.length ? plan.label : '')} placeholder={plan.extra.length ? plan.label : k.kSplitWantPh} onChange={(e) => patch(variant.key, { label: e.target.value })} aria-label={`${k.kSplitWant}, ${title}`} />
                      </Field>
                    </div>
                    {aiEnabled && (
                      <WishFill
                        batchId={info.batchId}
                        g={plan.g}
                        wish={variant.label?.trim() ?? ''}
                        name={title}
                        onFill={(lines) => patch(variant.key, { add: lines.map((line) => ({ materialId: line.materialId, g: String(line.g) })) })}
                        nl={nl}
                      />
                    )}
                    <ExtraLines
                      lines={variant.add}
                      onChange={(add) => patch(variant.key, { add })}
                      materials={materials}
                      base={plan.base.filter((line) => !line.carrier)}
                      hint={(grams) => (grams < info.step * 10 - 1e-9 ? k.kSplitHard : null)}
                      label={`${k.kAddMaterial}, ${title}`}
                      k={k}
                      f={f}
                    />
                    {!fixed && !same && (
                      <AlcoholChoice value={{ ...variant.alcohol, carrierId: plan.carrier?.id ?? variant.alcohol.carrierId }} onChange={(alcohol) => patch(variant.key, { alcohol })} solvents={solvents} onAdded={load.retry} presets={info.presets} label={`${k.kMakeAlcohol} ${title}`} noLabel={k.kNotYet} k={k} f={f} />
                    )}
                    <div className="border-t border-line pt-3 text-sm">
                      <dl className="m-0">
                        {plan.carrier && <WeighRow label={plan.carrier.name} value={g(plan.pour)} />}
                        <WeighRow label={k.kTotal} value={g(plan.total)} strong note={plan.strength != null ? f.pct(plan.strength, 1) : undefined} />
                      </dl>
                      {plan.ready && (
                        <div className="mt-2">
                          <CheckList checks={openChecks(checks[i])} category={info.category} onConfirmSpec={(id) => setSpecs((cur) => [...cur, id])} L={L} f={f} />
                        </div>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {why && (
            <p id="split-why" className={cx('m-0 text-sm font-medium', blocking.length || over > EPS ? 'text-danger' : 'text-muted')}>
              {why}
            </p>
          )}
          <OnlyAdd href={info.labHref} k={k} />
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

const nameIn = (materials: MixMaterial[], id: string) => materials.find((m) => m.id === id)?.name ?? '';
const errorText = (reason: Reason, k: KText, short: string) =>
  ({ locked: k.kErrLocked, open: k.kErrOpen, short: fill(k.kErrShort, { g: short }), changed: k.kErrChanged, carrier: k.kErrCarrier, preflight: k.kErrPreflight, invalid: k.kErrSave, db: k.kErrSave })[reason];
