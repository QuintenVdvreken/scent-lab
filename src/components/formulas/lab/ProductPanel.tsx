'use client';

import { useState } from 'react';
import { Droplets, ShieldAlert, ShieldCheck } from 'lucide-react';
import { carrierOptions, clampPct, DEFAULT_PCT, PCT_RANGE, round1, type ProductKind, type ProductSpec } from '@/lib/formulas/product';
import { concLabel, type ConcPreset } from '@/lib/prefs';
import { Button, Select, cx } from '@/components/ui';

const KIND_LABEL: Record<ProductKind, { nl: string; en: string; help: { nl: string; en: string } }> = {
  spray: { nl: 'Parfum', en: 'Perfume', help: { nl: 'Een spray op parfumalcohol.', en: 'A spray in perfumer’s alcohol.' } },
  oil: { nl: 'Olie', en: 'Oil', help: { nl: 'Een olieparfum of rollerflesje.', en: 'An oil perfume or roller.' } },
  home: { nl: 'In huis', en: 'Home', help: { nl: 'Geurstokjes of kamerspray. Hier past ook DPG.', en: 'Reed diffuser or room spray. DPG fits here too.' } },
};

const OTHER_PRESETS: Record<Exclude<ProductKind, 'spray'>, number[]> = { oil: [10, 15, 20, 25], home: [10, 15, 20, 25] };

export interface ProductLayer {
  key: string;
  name: string;
  color: string;
  grams: number;
}

/**
 * Wat wordt het? Kies het soort product en de concentratie; de drager vult de rest.
 * Zo blijft je formule een concentraat, en rekent IFRA op wat je echt draagt.
 */
export default function ProductPanel({
  product,
  onChange,
  solvents,
  presets,
  concentrateG,
  purePct,
  layers,
  bottleMl,
  density,
  overs,
  maxPct,
  costPerMl,
  category,
  onAddAlcohol,
  addingAlcohol,
  fmt,
  money,
  nl,
}: {
  product: ProductSpec;
  onChange: (next: ProductSpec) => void;
  solvents: { id: string; name: string }[];
  presets: readonly ConcPreset[];
  concentrateG: number;
  /** Zuivere geurstof in je concentraat (lager dan 100 als je verdunningen gebruikt). */
  purePct: number;
  layers: ProductLayer[];
  bottleMl: number;
  density: number;
  overs: number;
  maxPct: number | null;
  costPerMl: number | null;
  category: string;
  onAddAlcohol: () => void;
  addingAlcohol: boolean;
  fmt: (value: number, digits?: number) => string;
  money: (value: number, digits?: number) => string;
  nl: boolean;
}) {
  const lang = nl ? 'nl' : 'en';
  const [custom, setCustom] = useState('');
  const options = carrierOptions(product.kind, solvents);
  const carrier = solvents.find((s) => s.id === product.carrierId) ?? null;
  const chips = product.kind === 'spray' ? presets.map((p) => ({ pct: p.pct, label: concLabel(p, nl) })) : OTHER_PRESETS[product.kind].map((pct) => ({ pct, label: `${pct}%` }));
  const isPreset = chips.some((c) => Math.abs(c.pct - product.pct) < 0.05);

  const setKind = (kind: ProductKind) => {
    if (kind === product.kind) return;
    const nextOptions = carrierOptions(kind, solvents);
    const carrierId = nextOptions.some((s) => s.id === product.carrierId) ? product.carrierId : (nextOptions[0]?.id ?? null);
    const pct = kind === 'spray' ? (presets.find((p) => /edp/i.test(p.label))?.pct ?? DEFAULT_PCT.spray) : DEFAULT_PCT[kind];
    onChange({ kind, pct, carrierId });
  };

  const applyCustom = () => {
    const value = Number(custom.replace(',', '.'));
    if (!Number.isFinite(value) || value < PCT_RANGE[0] || value > PCT_RANGE[1]) return;
    onChange({ ...product, pct: round1(clampPct(value)) });
    setCustom('');
  };

  // Eén flesje als voorbeeld: hoeveel concentraat en drager weeg je daarvoor af?
  const bottleG = bottleMl * density;
  const bottleConc = (bottleG * product.pct) / 100;
  const bottleCarrier = bottleG - bottleConc;
  const fillPct = product.pct;
  const totalLayer = layers.reduce((sum, l) => sum + l.grams, 0);

  return (
    <div className="p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="m-0 text-[15px] font-semibold text-ink">{nl ? 'Wat wordt het?' : 'What will it be?'}</h2>
        <span className="font-mono text-[12px] text-muted tabular-nums">{fmt(product.pct, product.pct % 1 ? 1 : 0)}%</span>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1 rounded-control bg-fill p-0.5" role="radiogroup" aria-label={nl ? 'Soort product' : 'Product type'}>
        {(['spray', 'oil', 'home'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            role="radio"
            aria-checked={product.kind === kind}
            onClick={() => setKind(kind)}
            className={cx(
              'h-7 rounded-[6px] text-[12.5px] font-medium transition-colors',
              product.kind === kind ? 'bg-solid text-ink shadow-soft' : 'text-muted hover:text-ink',
            )}
          >
            {KIND_LABEL[kind][lang]}
          </button>
        ))}
      </div>
      <p className="m-0 mt-1.5 text-[12px] text-muted">{KIND_LABEL[product.kind].help[lang]}</p>

      <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label={nl ? 'Concentratie' : 'Concentration'}>
        {chips.map((chip) => {
          const active = Math.abs(chip.pct - product.pct) < 0.05;
          return (
            <button
              key={chip.label}
              type="button"
              aria-pressed={active}
              onClick={() => onChange({ ...product, pct: chip.pct })}
              className={cx(
                'h-7 rounded-control border px-2.5 text-[12px] font-medium whitespace-nowrap tabular-nums transition-colors',
                active ? 'border-accent bg-tint text-accent-ink' : 'border-line bg-solid text-muted hover:text-ink',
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
          <input
            type="text"
            inputMode="decimal"
            value={custom}
            onChange={(event) => setCustom(event.target.value)}
            onBlur={applyCustom}
            placeholder={isPreset ? (nl ? 'eigen' : 'custom') : fmt(product.pct, 1)}
            aria-label={nl ? 'Eigen concentratie in procent' : 'Custom concentration in percent'}
            className={cx(
              'h-7 w-14 rounded-control border bg-solid px-2 text-right text-[12px] tabular-nums placeholder:text-muted focus:border-accent focus:outline-none',
              !isPreset ? 'border-accent text-accent-ink' : 'border-line',
            )}
          />
          <span className="text-[12px] text-muted">%</span>
        </form>
      </div>

      <div className="mt-3 flex items-center gap-1.5 text-[12.5px] text-muted">
        <Droplets className="size-3.5 shrink-0 text-accent-ink" aria-hidden="true" />
        {options.length > 1 ? (
          <Select
            aria-label={nl ? 'Drager' : 'Carrier'}
            value={product.carrierId ?? ''}
            onChange={(event) => onChange({ ...product, carrierId: event.target.value || null })}
            className="!h-7 !w-auto max-w-[230px] !px-2 text-[12.5px]"
          >
            {options.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        ) : carrier ? (
          <span>
            {nl ? 'Aangevuld met ' : 'Topped up with '}
            <span className="font-medium text-ink">{carrier.name}</span>
          </span>
        ) : product.kind === 'spray' ? (
          <span className="flex flex-1 flex-wrap items-center justify-between gap-2">
            <span>{nl ? 'Je hebt nog geen parfumalcohol.' : 'You don’t have perfumer’s alcohol yet.'}</span>
            <Button size="sm" variant="tinted" onClick={onAddAlcohol} disabled={addingAlcohol} aria-busy={addingAlcohol}>
              {nl ? 'Zet bij je grondstoffen' : 'Add to materials'}
            </Button>
          </span>
        ) : (
          <span>{product.kind === 'oil' ? (nl ? 'Voeg een olie toe als oplosmiddel, bv. jojoba.' : 'Add an oil as a solvent, e.g. jojoba.') : nl ? 'Voeg een oplosmiddel toe bij je grondstoffen.' : 'Add a solvent to your materials.'}</span>
        )}
      </div>

      {/* Het flesje: concentraat onderaan, drager erboven. */}
      <div className="mt-4 grid grid-cols-[46px_minmax(0,1fr)] items-end gap-3.5">
        <div className="relative h-[104px] w-[46px] overflow-hidden rounded-b-[18px] rounded-t-[6px] border border-line bg-fill/40" aria-hidden="true">
          <div className="absolute inset-x-0 bottom-0 bg-[#eef2f7]" style={{ height: '100%' }} />
          <div className="absolute inset-x-0 bottom-0 flex flex-col-reverse overflow-hidden transition-[height] duration-300" style={{ height: `${Math.max(fillPct, totalLayer > 0 ? 3 : 0)}%` }}>
            {layers.map((layer) => (
              <div key={layer.key} style={{ background: layer.color, flexGrow: layer.grams }} />
            ))}
          </div>
        </div>
        <div className="min-w-0 space-y-1 text-[12.5px]">
          <p className="m-0 text-muted">
            {nl ? `Voor een flesje van ${fmt(bottleMl, 0)} ml` : `For a ${fmt(bottleMl, 0)} ml bottle`}
          </p>
          <p className="m-0 flex justify-between gap-2">
            <span>{nl ? 'Concentraat' : 'Concentrate'}</span>
            <span className="font-mono tabular-nums">{fmt(bottleConc, 1)} g</span>
          </p>
          <p className="m-0 flex justify-between gap-2">
            <span className="truncate">{carrier?.name ?? (nl ? 'Drager' : 'Carrier')}</span>
            <span className="font-mono tabular-nums">{fmt(bottleCarrier, 1)} g</span>
          </p>
          {costPerMl != null && concentrateG > 0 && (
            <p className="m-0 flex justify-between gap-2 text-muted">
              <span>{nl ? 'Kost' : 'Cost'}</span>
              <span className="font-mono tabular-nums">{money(costPerMl * bottleMl)}</span>
            </p>
          )}
        </div>
      </div>

      {purePct > 0 && purePct < 99.5 && (
        <p className="m-0 mt-3 text-[12px] text-muted">
          {nl
            ? `Je concentraat is ${fmt(purePct, 0)}% zuivere geurstof door je verdunningen, dus ${fmt((product.pct * purePct) / 100, 1)}% in het flesje.`
            : `Your concentrate is ${fmt(purePct, 0)}% pure aroma because of your dilutions, so ${fmt((product.pct * purePct) / 100, 1)}% in the bottle.`}
        </p>
      )}

      {concentrateG > 0 && (
        <div
          className={cx(
            'mt-3 flex items-start gap-2 rounded-control px-3 py-2 text-[12.5px]',
            overs > 0 ? 'bg-danger/8 text-danger' : 'bg-success/8 text-ink',
          )}
          role={overs > 0 ? 'alert' : undefined}
        >
          {overs > 0 ? <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> : <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden="true" />}
          <div className="min-w-0 flex-1">
            {overs > 0 ? (
              <>
                <p className="m-0 font-medium">
                  {nl
                    ? `${overs} ${overs === 1 ? 'stof zit' : 'stoffen zitten'} boven IFRA cat. ${category} op ${fmt(product.pct, 1)}%.`
                    : `${overs} ${overs === 1 ? 'material is' : 'materials are'} over IFRA cat. ${category} at ${fmt(product.pct, 1)}%.`}
                </p>
                {maxPct != null && maxPct >= PCT_RANGE[0] && (
                  <p className="m-0 mt-1 flex flex-wrap items-center gap-2 text-ink">
                    {nl ? `Veilig tot ${fmt(maxPct, 1)}%.` : `Safe up to ${fmt(maxPct, 1)}%.`}
                    <button type="button" onClick={() => onChange({ ...product, pct: maxPct })} className="font-medium text-accent-ink hover:underline">
                      {nl ? `Zet op ${fmt(maxPct, 1)}%` : `Set to ${fmt(maxPct, 1)}%`}
                    </button>
                  </p>
                )}
              </>
            ) : (
              <p className="m-0">
                {nl ? `Binnen IFRA cat. ${category}.` : `Within IFRA cat. ${category}.`}{' '}
                {maxPct != null && maxPct < 40 && (
                  <span className="text-muted">{nl ? `Kan tot ${fmt(maxPct, 1)}%.` : `Can go up to ${fmt(maxPct, 1)}%.`}</span>
                )}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
