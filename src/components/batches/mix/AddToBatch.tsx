'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { addToBatch, type AddToBatchResult } from '@/app/actions/mix';
import { CheckList, WeighRow, weighDigits } from '@/components/batches/MixParts';
import { weighStore } from '@/components/batches/weigh/weighStore';
import { Button, Drawer, Notice } from '@/components/ui';
import { Bone } from '@/components/ui/Skeleton';
import { carrierNeed, round3, strengthOf } from '@/lib/batches/mix';
import { lookupIn } from '@/lib/batches/mixMaterials';
import { blockingChecks, checkGlass, openChecks } from '@/lib/batches/preflight';
import { plural } from '@/lib/utils/i18n/plural';
import { fill, kText, type KText } from '@/lib/i18n/wp/k';
import { makeFormat } from '@/lib/utils/format';
import AlcoholChoice, { carrierOf, type AlcoholDraft } from './AlcoholChoice';
import ExtraLines, { extraGrams, type ExtraDraft } from './ExtraLines';
import type { MixInfo } from './mixInfo';
import { useMixMaterials } from './useMixMaterials';

type Reason = Extract<AddToBatchResult, { ok: false }>['reason'];
const errorText = (reason: Reason, k: KText) =>
  ({ locked: k.kErrLocked, open: k.kErrOpen, split: k.kErrSplit, changed: k.kErrChanged, carrier: k.kErrCarrier, strength: k.kErrStrength, preflight: k.kErrPreflight, invalid: k.kErrSave, db: k.kErrSave })[reason];

/** Laden of mislukt, voor de panelen die je grondstoffen nodig hebben. */
export function MixLoading({ failed, retry, k }: { failed: boolean; retry: () => void; k: KText }) {
  return failed ? (
    <Notice tone="bad" role="alert">
      <span className="flex flex-wrap items-center gap-3">
        {k.kMixLoadErr}
        <Button size="sm" onClick={retry}>
          {k.kMixRetry}
        </Button>
      </span>
    </Notice>
  ) : (
    <div role="status" className="grid gap-3">
      <span className="sr-only">{k.kMixLoading}</span>
      <Bone className="h-11 rounded-control!" />
      <Bone className="h-24 rounded-card!" />
    </div>
  );
}

export interface AddStart {
  focus: 'material' | 'alcohol';
  lines?: ExtraDraft[];
  /** Wat je rook of wilde. */
  why?: string;
}

/**
 * Verder werken met een batch die al gemengd is: een grondstof erbij, alcohol erbij, of allebei. Wat er in het glas
 * zit blijft zoals het is; je weegt alleen de nieuwe regels.
 */
export default function AddToBatch({ open, onClose, info, start, nl, L }: { open: boolean; onClose: () => void; info: MixInfo; start: AddStart; nl: boolean; L: Record<string, string> }) {
  const router = useRouter();
  const k = kText(nl);
  const f = makeFormat(nl ? 'nl' : 'en');
  const load = useMixMaterials(open);
  const [lines, setLines] = useState<ExtraDraft[]>([]);
  const [alcohol, setAlcohol] = useState<AlcoholDraft>({ on: false, kind: 'spray', pct: info.defaultPct, carrierId: null });
  const [specs, setSpecs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const { glass } = info;
  const materials = load.data?.materials ?? [];
  const solvents = materials.filter((m) => m.isSolvent).map((m) => ({ id: m.id, name: m.name, pricePerG: null, stock: m.stock, inci: m.inci }));
  const now = glass.carrier > 0 ? strengthOf(glass.oil, glass.carrier) : null;
  const fixed = now != null ? info.product : null;

  /* Elke keer dat het opengaat: leeg, met de cursor waar je vandaan kwam. */
  useEffect(() => {
    if (!open) return;
    const weaker = now == null ? info.defaultPct : (info.presets.map((p) => p.pct).filter((pct) => pct < now - 0.05).sort((a, b) => b - a)[0] ?? Math.max(0.5, Math.round(now * 5) / 10));
    setLines(start.lines ?? []);
    setAlcohol({ on: start.focus === 'alcohol', kind: info.product?.kind ?? 'spray', pct: weaker, carrierId: info.product?.carrierId ?? null });
    setSpecs([]);
    setError('');
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const carrier = carrierOf(alcohol.carrierId ? alcohol : { ...alcohol, carrierId: solvents.find((s) => /ethanol|alcohol/i.test(s.name))?.id ?? null }, solvents, fixed);
  const extra = lines.map((line) => ({ material_id: line.materialId, name: materials.find((m) => m.id === line.materialId)?.name ?? '', grams: extraGrams(line) }));
  const ready = extra.every((line) => line.grams != null);
  const oil = round3(glass.oil + extra.reduce((sum, line) => sum + (line.grams ?? 0), 0));
  const pour = alcohol.on ? carrierNeed(oil, glass.carrier, alcohol.pct) : 0;
  const added = [...extra.map((line) => ({ material_id: line.material_id, grams: line.grams ?? 0, carrier: false })), ...(pour > 0 && carrier ? [{ material_id: carrier.id, grams: pour, carrier: true }] : [])];
  const after = strengthOf(oil, glass.carrier + Math.max(0, pour));

  const missing = !lines.length && !alcohol.on ? k.kMixAddNothing : !ready ? k.kMixAddGrams : alcohol.on && !carrier ? k.kMixPickCarrier : alcohol.on && pour <= 0 ? k.kErrStrength : null;
  const checks =
    load.data && !missing
      ? checkGlass(
          { lines: [...glass.lines, ...added], added, carrierId: carrier?.id ?? null, category: info.category, byCas: load.data.byCas, purpose: info.purpose, specConfirmed: [...info.specConfirmed, ...specs] },
          lookupIn(materials),
        )
      : [];
  const warnings = openChecks(checks);
  const blocking = blockingChecks(checks);
  const why = missing ?? (blocking.length ? plural(L, 'bFixBlocking', blocking.length) : null);
  const digits = weighDigits(added.map((line) => line.grams));
  const g = (value: number, dp = digits) => f.g(value, { dp, fixed: true });

  const save = async () => {
    setBusy(true);
    setError('');
    /* Wat je net nog typte in de weegtabel, eerst bewaren. */
    const settled = await weighStore(info.batchId).settle();
    const result: AddToBatchResult = !settled
      ? { ok: false, reason: 'db' }
      : await addToBatch(info.batchId, {
          lines: extra.map((line) => ({ materialId: line.material_id, g: line.grams! })),
          alcohol: alcohol.on ? { kind: fixed?.kind ?? alcohol.kind, pct: alcohol.pct, carrierId: carrier!.id } : null,
          override: warnings.length > 0,
          specConfirmed: specs,
          ...(start.why ? { why: start.why.slice(0, 200) } : {}),
          expect: { status: info.status, items: info.items },
        }).catch(() => ({ ok: false, reason: 'db' }) as const);
    setBusy(false);
    if (!result.ok) {
      setError(errorText(result.reason, k));
      if (result.reason === 'changed') router.refresh();
      return;
    }
    onClose();
    /* De weegmodus toont alleen de nieuwe regels; hij gaat open zodra de pagina ze heeft. */
    router.push(`/app/batches/${info.batchId}#weigh`);
    router.refresh();
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={k.kMixTitleAdd}
      description={info.number}
      size="md"
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>
            {L.cancel}
          </Button>
          <Button variant="primary" onClick={() => void save()} disabled={busy || !load.data || why !== null} aria-busy={busy} aria-describedby={why ? 'mix-why' : undefined}>
            {busy ? k.kMakeBusy : warnings.length && !blocking.length ? k.kMixAddAnyway : k.kMixAddGo}
          </Button>
        </>
      }
    >
      <p className="m-0 mb-5 text-sm text-ink">
        {now == null
          ? fill(k.kInMixNow, { g: f.g(glass.oil, { dp: 3 }) })
          : fill(k.kInMixNowAlc, { g: f.g(glass.oil, { dp: 3 }), c: f.g(glass.carrier, { dp: 3 }), name: glass.lines.find((line) => line.carrier)!.name, pct: f.pct(now, 1) })}
        {start.why && <span className="mt-1 block text-muted">{fill(k.kTuneFor, { why: start.why })}</span>}
        {info.status !== 'weighed' && <span className="mt-1 block text-muted">{k.kMixGoesBack}</span>}
      </p>
      {!load.data ? (
        <MixLoading failed={load.failed} retry={load.retry} k={k} />
      ) : (
        <div className="grid gap-6">
          <section aria-labelledby="mix-mat">
            <h3 id="mix-mat" className="m-0 mb-2 text-base font-semibold text-ink">
              {k.kMixMaterials}
            </h3>
            <ExtraLines lines={lines} onChange={setLines} materials={materials} base={glass.lines.filter((line) => !line.carrier)} autoFocus={start.focus === 'material'} label={k.kAddMaterial} k={k} f={f} />
          </section>
          <section aria-labelledby="mix-alc">
            <h3 id="mix-alc" className="m-0 mb-2 text-base font-semibold text-ink">
              {now == null ? k.kMakeAlcohol : k.kMixAlcoholMore}
            </h3>
            <AlcoholChoice
              value={{ ...alcohol, carrierId: carrier?.id ?? null }}
              onChange={setAlcohol}
              solvents={solvents}
              onAdded={load.retry}
              presets={info.presets}
              fixed={fixed}
              below={now}
              label={now == null ? k.kMakeAlcohol : k.kMixAlcoholMore}
              noLabel={now == null ? k.kNotYet : k.kMixNo}
              k={k}
              f={f}
            />
          </section>
          <section aria-labelledby="mix-weigh" className="rounded-card bg-fill p-4 text-sm">
            <h3 id="mix-weigh" className="m-0 mb-1 text-base font-semibold text-ink">
              {k.kMakeWeigh}
            </h3>
            {missing ? (
              <p id="mix-why" className="m-0 text-muted">
                {missing}
              </p>
            ) : (
              <>
                <dl aria-live="polite" className="m-0">
                  {extra.map((line) => (
                    <WeighRow key={line.material_id} label={line.name} value={g(line.grams!)} />
                  ))}
                  {pour > 0 && <WeighRow label={carrier!.name} value={g(pour)} />}
                  <div className="mt-1 border-t border-line pt-1">
                    <WeighRow label={k.kTotal} value={f.g(round3(oil + glass.carrier + pour), { dp: 2, fixed: true })} strong />
                  </div>
                </dl>
                {(pour > 0 || now != null) && (
                  <p className="m-0 mt-1 text-xs text-muted">
                    {now == null ? fill(k.kMixPour, { c: g(pour), name: carrier!.name, g: f.g(oil, { dp: 3 }) }) : fill(k.kMixStrengthNow, { from: f.pct(now, 1), to: f.pct(after, 1) })}
                  </p>
                )}
                <div className="mt-3 border-t border-line pt-3">
                  <CheckList checks={checks} category={info.category} onConfirmSpec={(id) => setSpecs((cur) => [...cur, id])} L={L} f={f} />
                  {why && (
                    <p id="mix-why" className="m-0 mt-2 font-medium text-danger">
                      {why}
                    </p>
                  )}
                </div>
              </>
            )}
          </section>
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

export function OnlyAdd({ href, k }: { href: string | null; k: KText }) {
  return (
    <p className="m-0 text-sm text-muted">
      {k.kMixOnlyAdd}
      {href && (
        <>
          {' '}
          <Link href={href} className="font-medium text-accent-ink hover:underline">
            {k.kMixNewVersion}
          </Link>
        </>
      )}
    </p>
  );
}
