'use client';

import type { ReactNode } from 'react';
import { CalendarPlus, CheckCircle2, TriangleAlert } from 'lucide-react';
import { plural } from '@/lib/utils/i18n/plural';
import { Button, Field, Input, SaveIndicator, chipClass, cx } from '@/components/ui';
import { packStore, usePack } from '@/components/batches/packStore';
import { openBatchTab } from '@/lib/batches/tabs';
import { makeFormat } from '@/lib/utils/format';
import { PackWarning } from '@/components/batches/PackWarning';
import { ContextRow, ContextTitle, NowLayout } from './NowLayout';

const MATURATION_PRESETS = ['14', '28', '42', '60'] as const;
/* Op een aanraakscherm (C5): chips 44 px, velden 48 px, zoals in het ruikpaneel. */
const touchChip = 'pointer-coarse:h-11 pointer-coarse:px-4';
const touchField = 'pointer-coarse:h-12';

/**
 * Afgevuld: kies de rijptijd en maak het etiket. De flessen typ je hier of in Etiket & kaart: beide schrijven
 * via de gedeelde verpakking (packStore), zodat de studio de nieuwe inhoud krijgt.
 */
export function NowBottle({
  headline,
  actions,
  batchId,
  offersMaturing,
  days,
  onDays,
  locked,
  missing,
  onCalendar,
  estimatedMl = 0,
  locale,
  L,
}: {
  headline: ReactNode;
  actions: ReactNode;
  batchId: string;
  /** De volgende stap is rijpen (of er is geen volgende stap): dan de rijptijd. */
  offersMaturing: boolean;
  days: string;
  onDays: (value: string) => void;
  locked: boolean;
  /** Grondstoffen zonder INCI, of null als er (nog) geen lijst is. */
  missing: string[] | null;
  /** Zet de ruikmomenten van de gekozen rijptijd in je agenda; ontbreekt bij een ongeldige rijptijd. */
  onCalendar?: () => void;
  /** Het geschatte volume van de batch in ml: meer flessen dan dat geeft een waarschuwing (B13). */
  estimatedMl?: number;
  locale: string;
  L: Record<string, string>;
}) {
  const pack = usePack(batchId);
  return (
    <NowLayout
      headline={headline}
      actions={actions}
      context={
        <>
          {offersMaturing && (
            <Field label={L.matDays} htmlFor="md" className="mb-3">
              <div className="mb-2 flex flex-wrap gap-1.5">
                {MATURATION_PRESETS.map((preset) => (
                  <button key={preset} type="button" disabled={locked} onClick={() => onDays(preset)} aria-pressed={days === preset} className={cx(chipClass(days === preset), touchChip)}>
                    {preset}d
                  </button>
                ))}
              </div>
              <Input
                id="md"
                type="text"
                inputMode="numeric"
                value={days}
                disabled={locked}
                onChange={(event) => onDays(event.target.value)}
                className={cx('max-w-[90px] text-right font-mono tabular-nums', touchField)}
              />
              {onCalendar && (
                <Button variant="quiet" size="sm" className="mt-2 pointer-coarse:h-11" onClick={onCalendar}>
                  <CalendarPlus className="size-3.5" aria-hidden="true" />
                  {L.hAddCalendar}
                </Button>
              )}
            </Field>
          )}
          {pack && (
            <div className="mb-3 border-t border-line pt-3">
              <div className="mb-1 flex items-center justify-between gap-2">
                <ContextTitle>{L.bottles}</ContextTitle>
                <SaveIndicator state={pack.save} nl={locale === 'nl'} />
              </div>
              <div className="grid grid-cols-2 gap-x-3">
                <Field label={L.bBottles} htmlFor="nb" className="mb-0">
                  <Input id="nb" type="text" inputMode="numeric" value={pack.bottles} disabled={locked} className={cx('font-mono tabular-nums', touchField)} onChange={(event) => packStore(batchId).edit('bottles', event.target.value)} />
                </Field>
                <Field label={L.bBottleMl} htmlFor="nm" className="mb-0">
                  <Input id="nm" type="text" inputMode="decimal" value={pack.ml} disabled={locked} className={cx('font-mono tabular-nums', touchField)} onChange={(event) => packStore(batchId).edit('ml', event.target.value)} />
                </Field>
              </div>
              <PackWarning bottles={pack.bottles} ml={pack.ml} estimatedMl={estimatedMl} f={makeFormat(locale === 'nl' ? 'nl' : 'en')} L={L} />
            </div>
          )}
          {missing && (
            <ContextRow label={L.ingredients}>
              {missing.length === 0 ? (
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="size-4 text-success-ink" aria-hidden="true" />
                  {L.hIngrReady}
                </span>
              ) : (
                <Button variant="quiet" size="sm" onClick={() => openBatchTab('card', 'label-studio')}>
                  <TriangleAlert className="size-3.5 text-warn-ink" aria-hidden="true" />
                  {plural(L, 'hIngrMissing', missing.length)}
                </Button>
              )}
            </ContextRow>
          )}
        </>
      }
    />
  );
}
