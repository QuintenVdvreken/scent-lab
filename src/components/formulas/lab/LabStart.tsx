'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { Droplets, Plus, Undo2 } from 'lucide-react';
import { LumenEmblem } from '@/components/ai/LumenEmblem';
import MaterialPicker, { type PickerOption } from '@/components/materials/MaterialPicker';
import { fill, kText, type KText } from '@/lib/i18n/wp/k';
import { num } from '@/lib/materials';
import { AutoTextarea, Button, CONTROL, Check, Empty, Field, Input, Notice, buttonClass, chipClass, cx } from '@/components/ui';
import { Bone } from '@/components/ui/Skeleton';

const OIL_PRESETS = [2, 5, 10] as const;
/* De route neemt hoogstens 1000 tekens aan; de rest van de vraag moet er ook in. */
const MAX_TEXT = 700;

/** De vraag aan Lumen, in de taal van de app. */
export function startPrompt(k: KText, { text, grams, onlyMine }: { text: string; grams: number; onlyMine: boolean }): string {
  return [
    fill(k.kStartPrompt, { g: grams }),
    onlyMine && k.kStartPromptOnly,
    text.trim() && fill(k.kStartPromptText, { text: text.trim().slice(0, MAX_TEXT) }),
  ]
    .filter(Boolean)
    .join(' ');
}

/** Een lege formule: laat Lumen een eerste versie maken, of kies zelf je eerste grondstof. */
export default function LabStart({
  nl,
  aiEnabled,
  text,
  onText,
  hasStock,
  busy,
  error,
  onStart,
  onStop,
  chips,
  chipsFit,
  options,
  tierLabels,
  onPick,
  onOpenOrgan,
  onUndo,
}: {
  nl: boolean;
  aiEnabled: boolean;
  text: string;
  onText: (text: string) => void;
  /** Zonder voorraad heeft "alleen wat ik in huis heb" geen zin. */
  hasStock: boolean;
  busy: boolean;
  /** Waarom de vorige poging mislukte. */
  error: string | null;
  onStart: (prompt: string, grams: number) => void;
  onStop: () => void;
  chips: { id: string; name: string }[];
  /** De chips komen uit het idee zelf. */
  chipsFit: boolean;
  options: PickerOption[];
  tierLabels: React.ComponentProps<typeof MaterialPicker>['tierLabels'];
  onPick: (id: string) => void;
  onOpenOrgan: () => void;
  /** Alleen als er iets terug te halen valt. */
  onUndo?: () => void;
}) {
  const k = kText(nl);
  const oilId = useId();
  const [oil, setOil] = useState<number | 'own'>(5);
  const [own, setOwn] = useState('');
  const [ownError, setOwnError] = useState(false);
  const [onlyMine, setOnlyMine] = useState(hasStock);

  if (!options.length) {
    return (
      <Empty>
        <p className="mt-0 mb-4">{k.kStartNoMats}</p>
        <Link href="/app/materials" className={buttonClass('primary')}>
          {k.kStartAddMats}
        </Link>
      </Empty>
    );
  }

  const start = () => {
    const grams = oil === 'own' ? num(own) : oil;
    if (grams == null || grams <= 0) {
      setOwnError(true);
      document.getElementById('start-own')!.focus();
      return;
    }
    onStart(startPrompt(k, { text, grams, onlyMine }), grams);
  };

  return (
    <section aria-labelledby="lab-start" className="pb-24">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="lab-start" className="m-0 text-lg font-semibold text-ink">
            {k.kStartTitle}
          </h2>
          {aiEnabled && <p className="m-0 mt-1 text-sm text-muted">{k.kStartSub}</p>}
        </div>
        {onUndo && (
          <Button variant="quiet" size="sm" onClick={onUndo}>
            <Undo2 className="size-4" aria-hidden="true" />
            {k.kStartUndo}
          </Button>
        )}
      </div>

      <div className={cx('grid gap-4', aiEnabled && 'lg:grid-cols-2')}>
        {aiEnabled && (
          <div className="card flex min-w-0 flex-col rounded-card p-5" aria-busy={busy || undefined}>
            <h3 className="m-0 mb-4 flex min-h-7 items-center gap-2 text-md font-semibold text-ink">
              <LumenEmblem size="sm" />
              {k.kStartLumen}
            </h3>
            {busy ? (
              <>
                <p role="status" className="m-0 mb-4 text-sm text-muted">
                  {k.kStartBusy}
                </p>
                <div className="mb-5 flex flex-1 flex-col gap-4">
                  {['w-3/5', 'w-2/5', 'w-1/2', 'w-2/3', 'w-2/5'].map((width, index) => (
                    <div key={index} className="flex items-center justify-between gap-6">
                      <Bone className={width} />
                      <Bone className="w-12" />
                    </div>
                  ))}
                </div>
                <Button variant="secondary" className="w-full" onClick={onStop}>
                  {k.kStartStop}
                </Button>
              </>
            ) : (
              <>
                {error && (
                  <Notice tone="bad" role="alert">
                    {error}
                  </Notice>
                )}
                <Field label={k.kStartWhat} htmlFor="start-text">
                  <AutoTextarea id="start-text" className={cx(CONTROL, 'py-2')} minRows={4} maxRows={12} value={text} placeholder={k.kStartWhatPh} onChange={(event) => onText(event.target.value)} />
                </Field>
                <div role="group" aria-labelledby={oilId} className="mb-3">
                  <p id={oilId} className="m-0 mb-1.5 text-sm font-medium">
                    {k.kStartOil}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {OIL_PRESETS.map((grams) => (
                      <button key={grams} type="button" aria-pressed={oil === grams} onClick={() => setOil(grams)} className={cx(chipClass(oil === grams), 'pointer-coarse:h-11')}>
                        {grams} g
                      </button>
                    ))}
                    <button type="button" aria-pressed={oil === 'own'} onClick={() => setOil('own')} className={cx(chipClass(oil === 'own'), 'pointer-coarse:h-11')}>
                      {k.kStartOther}
                    </button>
                  </div>
                  {oil === 'own' && (
                    <Field label={k.kStartOwn} htmlFor="start-own" className="mt-3 mb-0! w-32" error={ownError && k.kStartOwnBad}>
                      <Input
                        id="start-own"
                        type="text"
                        inputMode="decimal"
                        autoFocus
                        value={own}
                        aria-invalid={ownError || undefined}
                        aria-describedby={ownError ? 'start-own-e' : undefined}
                        onChange={(event) => {
                          setOwn(event.target.value);
                          setOwnError(false);
                        }}
                      />
                    </Field>
                  )}
                  <p className="m-0 mt-2 text-xs text-muted">{k.kStartOilHelp}</p>
                </div>
                {hasStock && <Check className="mb-5" checked={onlyMine} onChange={(event) => setOnlyMine(event.target.checked)} label={k.kStartOnly} />}
                <Button variant="primary" className="mt-auto w-full" onClick={start}>
                  {error ? k.kStartAgain : k.kStartGo}
                </Button>
              </>
            )}
          </div>
        )}

        <div className="card flex min-w-0 flex-col rounded-card p-5">
          <h3 className="m-0 mb-4 flex min-h-7 items-center gap-2 text-md font-semibold text-ink">
            <Droplets className="size-4 text-accent-ink" aria-hidden="true" />
            {k.kStartPick}
          </h3>
          <Field label={k.kStartFind} htmlFor="start-pick">
            <MaterialPicker id="start-pick" value="" options={options} tierLabels={tierLabels} onChange={onPick} placeholder={k.kStartFindPh} empty={k.kStartNone} />
          </Field>
          <p id="start-chips" className="m-0 mb-1.5 text-sm font-medium">
            {chipsFit ? k.kStartFits : k.kStartYours}
          </p>
          <div role="group" aria-labelledby="start-chips" className="flex flex-wrap gap-2">
            {chips.map((chip) => (
              <button key={chip.id} type="button" onClick={() => onPick(chip.id)} className={cx(chipClass(false), 'inline-flex max-w-full items-center gap-1.5 pointer-coarse:h-11')}>
                <Plus className="size-3.5 shrink-0 text-accent-ink" aria-hidden="true" />
                <span className="truncate">{chip.name}</span>
              </button>
            ))}
          </div>
          <p className="m-0 mt-2 mb-5 text-xs text-muted">{k.kStartTap}</p>
          <Button variant={aiEnabled ? 'secondary' : 'primary'} className="mt-auto w-full" onClick={onOpenOrgan}>
            {k.kStartOrgan}
          </Button>
        </div>
      </div>
    </section>
  );
}
