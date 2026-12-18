'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Pencil, QrCode } from 'lucide-react';
import { saveLabel } from '@/app/actions/batches';
import { makeFormat } from '@/lib/utils/format';
import { PackWarning } from '@/components/batches/PackWarning';
import { num } from '@/lib/materials';
import { useToast } from '@/components/common/useToast';
import { Button, Field, Input, Notice, Panel, Pill, SaveIndicator, Textarea, type SaveState } from '@/components/ui';
import BottleLabelDialog from '@/components/batches/BottleLabelDialog';
import type { BottleLabelStudioProps } from '@/components/batches/BottleLabelStudio';
import { packStore, type PackHandlers } from '@/components/batches/packStore';

interface SavedLabel {
  ingredients?: string[];
  allergens?: string[];
}

export interface LabelPanelBatch {
  id: string;
  locked: boolean;
  bottles: number | null;
  bottle_ml: number | null;
  label: SavedLabel | null;
}

/**
 * Etiket & kaart: verpakking (flessen × ml), de INCI-lijst, de etiketstudio, de open controles van bij het
 * aanmaken en het gereconstrueerd-label. De verpakkings- en ingrediëntenlogica is verhuisd uit de oude zijkolom
 * (de oude zijkolom), ongewijzigd: 650 ms automatisch bewaren, de lijst volgt de snapshot tot je hem zelf aanpast.
 */
export default function BatchLabelPanel({
  batch,
  suggestion,
  totalGrams = 0,
  estimatedMl = 0,
  labelModal,
  showPack = true,
  preflight = null,
  reconstructed = false,
  locale = 'en',
  L,
}: {
  batch: LabelPanelBatch;
  suggestion: { ingredients: string[]; allergens: string[]; missing: string[] } | null;
  totalGrams?: number;
  estimatedMl?: number;
  labelModal?: { title: string; studio: Omit<BottleLabelStudioProps, 'embedded'> };
  /** Verpakking en ingrediënten (module packagingQr). */
  showPack?: boolean;
  /** Gemaakt met open controles: de samenvatting en de zinnen. */
  preflight?: { summary: string; items: string[] } | null;
  reconstructed?: boolean;
  locale?: string;
  L: Record<string, string>;
}) {
  const router = useRouter();
  const { flash } = useToast();
  const f = makeFormat(locale === 'nl' ? 'nl' : 'en');

  const defaultMl = estimatedMl > 0 ? Math.max(1, Math.round(estimatedMl)) : 10;
  const [bottles, setBottles] = useState(() => String(batch.bottles ?? 1));
  const [ml, setMl] = useState(() => String(batch.bottle_ml ?? defaultMl));
  const [mlTouched, setMlTouched] = useState(false);
  const [editPack, setEditPack] = useState(false);
  const [save, setSave] = useState<SaveState>('idle');
  const [studioOpen, setStudioOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const packReady = !editPack && num(bottles) != null && num(ml) != null;
  const packTotalMl = Math.round((num(bottles) ?? 0) * (num(ml) ?? 0) * 10) / 10;

  /* De lijst komt uit de snapshot (met je eigen aanpassingen erin); het oude etiketveld is alleen een terugval. */
  const initialIngredients = suggestion?.ingredients?.length
    ? suggestion.ingredients
    : batch.label?.ingredients?.length
      ? batch.label.ingredients
      : ['PARFUM'];
  const suggestedIngredients = initialIngredients.join(', ');
  const [ingredients, setIngredients] = useState(suggestedIngredients);
  const [ingredientsTouched, setIngredientsTouched] = useState(false);
  const [editIngredients, setEditIngredients] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const packRef = useRef({ bottles, ml, ingredients });

  /* Bottel je op deze pagina, dan komt de ingrediëntenlijst pas daarna uit de snapshot. Zonder dit bleef "PARFUM"
     staan en kwam dat zonder allergenen op het etiket. Zelf aangepast? Dan blijft jouw tekst staan. */
  useEffect(() => {
    if (ingredientsTouched) return;
    setIngredients(suggestedIngredients);
    packRef.current = { ...packRef.current, ingredients: suggestedIngredients };
  }, [suggestedIngredients, ingredientsTouched]);
  const packTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* Alleen bij een open batch: een vergrendelde batch heeft geen velden en de studioknop slaat het bewaren over. */
  const savePack = useCallback(
    async (snap: { bottles: string; ml: string; ingredients: string }) => {
      const next: Record<string, string> = {};
      const bottleCount = num(snap.bottles);
      const volume = num(snap.ml);
      if (!(bottleCount != null && Number.isInteger(bottleCount) && bottleCount >= 1)) next.bottles = L.errMatNum;
      if (!(volume != null && volume >= 0.5)) next.ml = L.errMatNum;
      if (!snap.ingredients.trim()) next.ingr = L.errMatName;
      setErrors(next);
      if (Object.keys(next).length) {
        setSave('idle');
        return false;
      }

      const list = snap.ingredients
        .split(/[,\n]/)
        .map((entry) => entry.trim())
        .filter(Boolean);

      setSave('saving');
      const result = await saveLabel(batch.id, {
        bottles: bottleCount as number,
        bottle_ml: volume as number,
        ingredients: list,
        allergens: list.filter((entry) => (suggestion?.allergens ?? batch.label?.allergens ?? []).includes(entry)),
      });
      if (!result.ok) {
        setSave('error');
        flash(L.labelFail);
        return false;
      }
      setSave('saved');
      router.refresh();
      return true;
    },
    [batch.id, batch.label?.allergens, flash, L.errMatName, L.errMatNum, L.labelFail, router, suggestion?.allergens],
  );

  const schedulePackSave = useCallback(
    (nextSnap: { bottles: string; ml: string; ingredients: string }) => {
      packRef.current = nextSnap;
      if (packTimerRef.current) clearTimeout(packTimerRef.current);
      setSave('pending');
      packTimerRef.current = setTimeout(() => {
        packTimerRef.current = null;
        void savePack(packRef.current);
      }, 650);
    },
    [savePack],
  );

  useEffect(() => {
    return () => {
      if (packTimerRef.current) clearTimeout(packTimerRef.current);
    };
  }, []);

  const handleBottlesChange = (val: string) => {
    setBottles(val);
    let nextMl = ml;
    if (!mlTouched && estimatedMl > 0) {
      const count = num(val);
      if (count != null && Number.isInteger(count) && count >= 1) {
        const perBottle = count === 1 ? Math.max(1, Math.round(estimatedMl)) : Math.max(0.5, Math.round((estimatedMl / count) * 10) / 10);
        nextMl = String(perBottle);
        setMl(nextMl);
      }
    }
    schedulePackSave({ bottles: val, ml: nextMl, ingredients });
  };

  const handleMlChange = (val: string) => {
    setMl(val);
    setMlTouched(true);
    schedulePackSave({ bottles, ml: val, ingredients });
  };

  /** Bewaar wat nog wacht; zonder wachtende wijziging alleen als de verpakking nog niet bewaard is. */
  const flushPack = async () => {
    if (packTimerRef.current) {
      clearTimeout(packTimerRef.current);
      packTimerRef.current = null;
      await savePack(packRef.current);
    } else if (!batch.locked && (!batch.label?.ingredients?.length || batch.bottles == null || batch.bottle_ml == null)) {
      await savePack(packRef.current);
    }
  };

  /* Het Nu-paneel en het Meer-menu lezen en schrijven de verpakking via de gedeelde winkel. */
  const handlersRef = useRef<PackHandlers>({ bottles: handleBottlesChange, ml: handleMlChange, flush: flushPack });
  handlersRef.current = { bottles: handleBottlesChange, ml: handleMlChange, flush: flushPack };
  useEffect(
    () =>
      packStore(batch.id).register({
        bottles: (v) => handlersRef.current.bottles(v),
        ml: (v) => handlersRef.current.ml(v),
        flush: () => handlersRef.current.flush(),
      }),
    [batch.id],
  );
  useEffect(() => {
    packStore(batch.id).publish({ bottles, ml, save });
  }, [batch.id, bottles, ml, save]);

  const openStudio = async () => {
    if (labelModal) {
      setStudioOpen(true);
      return;
    }
    setBusy(true);
    await flushPack();
    setBusy(false);
    router.push(`/app/batches/${batch.id}/label`);
  };

  const nl = locale === 'nl';

  return (
    <Panel
      id="label-panel"
      title={L.labelTitle}
      meta={reconstructed ? <Pill tone="warn">{L.bReconstructed}</Pill> : undefined}
      actions={
        <>
          <SaveIndicator state={save} nl={nl} onRetry={() => void savePack(packRef.current)} />
          <Button id="label-studio" variant="secondary" size="sm" onClick={() => void openStudio()} aria-busy={busy} className="pointer-coarse:h-12">
            <QrCode className="size-4" aria-hidden="true" />
            {L.hOpenStudio}
          </Button>
        </>
      }
      className="print:hidden"
    >
      {preflight && (
        <Notice tone="warn" role="status">
          <p className="m-0 font-medium">{preflight.summary}</p>
          <ul className="m-0 mt-2 list-disc space-y-1 pl-5">
            {preflight.items.map((item, n) => (
              <li key={n}>{item}</li>
            ))}
          </ul>
        </Notice>
      )}

      {showPack && (
        <>
          {/* Verpakking */}
          {packReady ? (
            <div className="mb-3 rounded-control bg-fill/50 px-3 py-2.5">
              <div className="flex items-center justify-between gap-3 text-sm">
                <p className="m-0 font-mono tabular-nums">
                  <strong className="text-ink">
                    {bottles} × {ml} ml
                  </strong>{' '}
                  <span className="text-xs text-muted">{L.packTotal.replace('{n}', f.num(packTotalMl, 1))}</span>
                </p>
                {!batch.locked && (
                  <Button size="sm" variant="quiet" onClick={() => setEditPack(true)}>
                    <Pencil className="size-3" aria-hidden="true" />
                    {L.packEdit}
                  </Button>
                )}
              </div>
              {totalGrams > 0 && estimatedMl > 0 && (
                <p className="m-0 mt-1 text-2xs text-muted tabular-nums">
                  {L.bVolumeEstHint.replace('{g}', f.num(totalGrams, 1)).replace('{ml}', f.num(estimatedMl, 1))}
                </p>
              )}
              <PackWarning bottles={bottles} ml={ml} estimatedMl={estimatedMl} f={f} L={L} />
            </div>
          ) : (
            <div className="mb-3 space-y-2 rounded-control bg-fill/50 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted">{L.bottles}</span>
                {num(bottles) != null && num(ml) != null && (
                  <button type="button" onClick={() => setEditPack(false)} className="text-2xs font-medium text-accent-ink hover:underline">
                    {L.bIngrEditDone}
                  </button>
                )}
              </div>
              <div className="grid gap-x-3 sm:grid-cols-2">
                <Field label={L.bBottles} htmlFor="rb" error={errors.bottles} className="mb-0">
                  <Input
                    id="rb"
                    type="text"
                    inputMode="numeric"
                    value={bottles}
                    disabled={batch.locked}
                    aria-invalid={Boolean(errors.bottles)}
                    className="font-mono tabular-nums"
                    onChange={(event) => handleBottlesChange(event.target.value)}
                  />
                </Field>
                <Field label={L.bBottleMl} htmlFor="rm" error={errors.ml} className="mb-0">
                  <Input
                    id="rm"
                    type="text"
                    inputMode="decimal"
                    value={ml}
                    disabled={batch.locked}
                    aria-invalid={Boolean(errors.ml)}
                    className="font-mono tabular-nums"
                    onChange={(event) => handleMlChange(event.target.value)}
                  />
                </Field>
              </div>
              {totalGrams > 0 && estimatedMl > 0 && (
                <p className="m-0 text-2xs text-muted tabular-nums">
                  {L.bVolumeEstHint.replace('{g}', f.num(totalGrams, 1)).replace('{ml}', f.num(estimatedMl, 1))}
                </p>
              )}
              <PackWarning bottles={bottles} ml={ml} estimatedMl={estimatedMl} f={f} L={L} />
            </div>
          )}

          {/* Automatische ingrediënten voor QR/veiligheid */}
          <div className="rounded-control bg-fill/40 px-3 py-2.5">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted">{L.ingredients}</span>
              {!batch.locked && (
                <button type="button" onClick={() => setEditIngredients((v) => !v)} className="text-2xs font-medium text-accent-ink hover:underline">
                  {editIngredients ? L.bIngrEditDone : L.bIngrEdit}
                </button>
              )}
            </div>
            {editIngredients ? (
              <div className="mt-1.5">
                <Textarea
                  id="ri"
                  aria-label={L.labelIngr}
                  value={ingredients}
                  rows={3}
                  disabled={batch.locked}
                  aria-invalid={Boolean(errors.ingr)}
                  className="font-sans text-xs"
                  onChange={(event) => {
                    const v = event.target.value;
                    setIngredientsTouched(true);
                    setIngredients(v);
                    schedulePackSave({ bottles, ml, ingredients: v });
                  }}
                />
                {errors.ingr && <p className="mt-1 text-2xs text-danger">{errors.ingr}</p>}
                <p className="mt-1 mb-0 text-2xs text-muted">{L.labelHelp}</p>
              </div>
            ) : (
              <p className="m-0 text-xs leading-relaxed text-ink">{ingredients || 'PARFUM'}</p>
            )}
            {Boolean(suggestion?.missing.length) && (
              <p className="mt-1.5 mb-0 text-2xs text-muted">{L.labelMissing.replace('{names}', suggestion!.missing.join(', '))}</p>
            )}
          </div>
        </>
      )}

      {labelModal && (
        <BottleLabelDialog
          open={studioOpen}
          onClose={() => setStudioOpen(false)}
          title={labelModal.title}
          studio={{ ...labelModal.studio, bottleMl: num(ml) ?? labelModal.studio.bottleMl }}
        />
      )}
    </Panel>
  );
}
