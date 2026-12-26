'use client';

import { useId, useMemo } from 'react';
import { X } from 'lucide-react';
import { scentPhoto } from '@/lib/materials/photos';
import MaterialPicker, { type PickerOption } from '@/components/materials/MaterialPicker';
import { Button, Input } from '@/components/ui';
import type { MixMaterial } from '@/lib/batches/mixMaterials';
import { num } from '@/lib/materials';
import { fill, type KText } from '@/lib/i18n/wp/k';
import type { Fmt } from '@/lib/utils/format';

/** Een regel die je toevoegt; de grammen blijven tekst zolang je typt. */
export interface ExtraDraft {
  materialId: string;
  g: string;
}
export const extraGrams = (line: ExtraDraft) => {
  const value = num(line.g);
  return value != null && value >= 0.001 ? Math.round(value * 1000) / 1000 : null;
};

/** Grondstoffen toevoegen: zoeken, kiezen, grammen invullen. Kiezen zet de cursor meteen in de grammen. */
export default function ExtraLines({
  lines,
  onChange,
  materials,
  base,
  autoFocus = false,
  hint,
  label,
  k,
  f,
}: {
  lines: ExtraDraft[];
  onChange: (lines: ExtraDraft[]) => void;
  materials: MixMaterial[];
  /** De olie die er al is, om het aandeel voor en na te tonen. */
  base: { material_id: string; grams: number }[];
  autoFocus?: boolean;
  /** Een opmerking onder een regel, bv. dat ze te licht is om goed te wegen. */
  hint?: (grams: number) => string | null;
  label: string;
  k: KText;
  f: Fmt;
}) {
  const id = useId();
  const options = useMemo<PickerOption[]>(
    () => materials.map((m) => ({ id: m.id, name: m.name, dilutionPct: m.dilutionPct, odor: m.odor, family: m.family, position: m.position, isSolvent: m.isSolvent, cas: m.cas, stockLabel: m.stock == null ? null : f.g(m.stock), photo: scentPhoto({ name: m.name, cas: m.cas, odor_desc: m.odor, is_solvent: m.isSolvent }) })),
    [materials], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const used = new Set(lines.map((line) => line.materialId));
  const oil = base.reduce((sum, line) => sum + line.grams, 0);
  const after = oil + lines.reduce((sum, line) => sum + (extraGrams(line) ?? 0), 0);
  return (
    <div className="grid gap-2">
      {lines.map((line, index) => {
        const name = materials.find((m) => m.id === line.materialId)?.name ?? '';
        const grams = extraGrams(line);
        const now = base.reduce((sum, row) => sum + (row.material_id === line.materialId ? row.grams : 0), 0);
        const note = grams == null ? null : (hint?.(grams) ?? null);
        return (
          <div key={line.materialId}>
            <div className="flex items-center gap-2">
              <label htmlFor={`${id}-g-${line.materialId}`} className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                {name}
                <span className="sr-only">, {fill(k.kMixGramsOf, { name })}</span>
              </label>
              <div className="w-24 shrink-0">
                <Input
                  id={`${id}-g-${line.materialId}`}
                  type="text"
                  inputMode="decimal"
                  autoFocus={line.g === ''}
                  placeholder="g"
                  value={line.g}
                  onChange={(e) => onChange(lines.map((other, i) => (i === index ? { ...other, g: e.target.value } : other)))}
                  className="text-right tabular-nums"
                />
              </div>
              <Button variant="quiet" className="shrink-0 px-2.5" onClick={() => onChange(lines.filter((_, i) => i !== index))} aria-label={fill(k.kMixRemove, { name })}>
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
            {grams != null && <p className="m-0 text-xs text-muted tabular-nums">{fill(k.kMixShare, { from: f.pct((now / oil) * 100, 1), to: f.pct(((now + grams) / after) * 100, 1) })}</p>}
            {note && <p className="m-0 mt-0.5 text-xs text-warn-ink">{note}</p>}
          </div>
        );
      })}
      {lines.length < 10 && (
        <div>
          <label htmlFor={`${id}-pick`} className="sr-only">
            {label}
          </label>
          <MaterialPicker
            id={`${id}-pick`}
            key={lines.length}
            value=""
            options={options}
            inFormulaIds={used}
            autoFocus={autoFocus && lines.length === 0}
            onChange={(materialId) => {
              if (!used.has(materialId)) onChange([...lines, { materialId, g: '' }]);
            }}
            placeholder={k.kMixPick}
            empty={k.kMixNone}
          />
        </div>
      )}
    </div>
  );
}
