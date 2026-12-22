'use client';

import { ensureAlcohol } from '@/app/actions/formulas';
import { CarrierPicker, StrengthPicker, type SolventOption } from '@/components/batches/MixParts';
import { pushToast } from '@/components/ui/ToastProvider';
import { Segmented } from '@/components/ui';
import { DEFAULT_PCT, carrierOptions, pickCarrier, type ProductKind } from '@/lib/formulas/product';
import type { ConcPreset } from '@/lib/prefs';
import type { KText } from '@/lib/i18n/wp/k';
import type { Fmt } from '@/lib/utils/format';

export interface AlcoholDraft {
  on: boolean;
  kind: ProductKind;
  pct: number;
  carrierId: string | null;
}

/** Al alcohol erbij of nog niet; zo ja, hoe sterk en waarmee. */
export default function AlcoholChoice({
  value,
  onChange,
  solvents,
  onAdded,
  presets,
  fixed = null,
  below = null,
  label,
  noLabel,
  k,
  f,
}: {
  value: AlcoholDraft;
  onChange: (value: AlcoholDraft) => void;
  solvents: SolventOption[];
  /** Er is parfumalcohol bij je grondstoffen gezet. */
  onAdded: () => void;
  presets: readonly ConcPreset[];
  /** Er zit al drager in: die blijft het. */
  fixed?: { kind: ProductKind; carrierId: string } | null;
  below?: number | null;
  label: string;
  noLabel: string;
  k: KText;
  f: Fmt;
}) {
  const kind = fixed?.kind ?? value.kind;
  return (
    <div>
      <Segmented
        value={value.on ? 'yes' : 'no'}
        onChange={(next) => onChange({ ...value, on: next === 'yes', carrierId: value.carrierId ?? pickCarrier(kind, solvents) })}
        label={label}
        touch
        options={[
          { value: 'no', label: noLabel },
          { value: 'yes', label: k.kYes },
        ]}
      />
      {value.on && (
        <div className="mt-4 grid gap-4">
          {!fixed && (
            <Segmented
              value={kind}
              onChange={(next: ProductKind) => onChange({ ...value, kind: next, pct: next === value.kind ? value.pct : DEFAULT_PCT[next], carrierId: pickCarrier(next, solvents, value.carrierId) })}
              label={k.kMakeWhat}
              touch
              options={[
                { value: 'spray', label: k.kKindSpray },
                { value: 'oil', label: k.kKindOil },
                { value: 'home', label: k.kKindHome },
              ]}
            />
          )}
          <StrengthPicker key={kind} kind={kind} pct={value.pct} onPct={(pct) => onChange({ ...value, pct })} presets={presets} below={below} k={k} f={f} />
          {!fixed && (
            <CarrierPicker
              kind={kind}
              solvents={solvents}
              value={value.carrierId}
              onChange={(carrierId) => onChange({ ...value, carrierId })}
              onAddAlcohol={async () => {
                const res = await ensureAlcohol().catch(() => ({ ok: false, id: undefined }));
                if (!res.ok || !res.id) {
                  pushToast({ message: k.kErrSave, tone: 'bad' });
                  return null;
                }
                onAdded();
                return res.id;
              }}
              k={k}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** De gekozen drager, of null als die er niet (meer) is. */
export const carrierOf = (value: AlcoholDraft, solvents: SolventOption[], fixed?: { carrierId: string } | null) =>
  fixed ? (solvents.find((s) => s.id === fixed.carrierId) ?? null) : (carrierOptions(value.kind, solvents).find((s) => s.id === value.carrierId) ?? null);
