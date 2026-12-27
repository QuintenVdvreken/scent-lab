'use client';

import { useId, useState } from 'react';
import { fill, kText, type KText } from '@/lib/i18n/wp/k';
import { num } from '@/lib/materials';
import { AutoTextarea, Button, CONTROL, Check, Field, Input, Notice, chipClass, cx } from '@/components/ui';
import { Bone } from '@/components/ui/Skeleton';

const OIL_PRESETS = [2, 5, 10] as const;
/* De route neemt hoogstens 1000 tekens aan; de rest van de vraag moet er ook in. */
const MAX_TEXT = 700;

/** De vraag aan Lumen, in de taal van de app. */
export function startPrompt(k: KText, { text, grams, onlyMine, extra }: { text: string; grams: number; onlyMine: boolean; extra?: string }): string {
  return [fill(k.kStartPrompt, { g: grams }), onlyMine && k.kStartPromptOnly, extra, text.trim() && fill(k.kStartPromptText, { text: text.trim().slice(0, MAX_TEXT) })].filter(Boolean).join(' ');
}

export interface LumenStartProps {
  nl: boolean;
  text: string;
  onText: (text: string) => void;
  /** Zonder voorraad heeft "alleen wat ik in huis heb" geen zin. */
  hasStock: boolean;
  busy: boolean;
  /** Waarom de vorige poging mislukte. */
  error: string | null;
  onStart: (prompt: string, grams: number) => void;
  onStop: () => void;
  /** Een extra zin in de vraag, bv. dat de gekozen geuren moeten blijven. */
  extra?: string;
}

/** Lumen een eerste versie laten maken: waar het naar ruikt, hoeveel olie, en of het alleen uit je kast mag komen. */
export default function LumenStart({ nl, text, onText, hasStock, busy, error, onStart, onStop, extra }: LumenStartProps) {
  const k = kText(nl);
  const oilId = useId();
  const [oil, setOil] = useState<number | 'own'>(5);
  const [own, setOwn] = useState('');
  const [ownError, setOwnError] = useState(false);
  const [onlyMine, setOnlyMine] = useState(hasStock);

  const start = () => {
    const grams = oil === 'own' ? num(own) : oil;
    if (grams == null || grams <= 0) {
      setOwnError(true);
      document.getElementById('start-own')!.focus();
      return;
    }
    onStart(startPrompt(k, { text, grams, onlyMine, extra }), grams);
  };

  if (busy)
    return (
      <div aria-busy="true" className="flex flex-1 flex-col">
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
        <Button variant="secondary" className="w-full pointer-coarse:h-11" onClick={onStop}>
          {k.kStartStop}
        </Button>
      </div>
    );

  return (
    <div className="flex flex-1 flex-col">
      {error && (
        <Notice tone="bad" role="alert">
          {error}
        </Notice>
      )}
      <Field label={k.kStartWhat} htmlFor="start-text">
        <AutoTextarea id="start-text" className={cx(CONTROL, 'py-2')} minRows={3} maxRows={12} value={text} placeholder={k.kStartWhatPh} onChange={(event) => onText(event.target.value)} />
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
      <Button variant="secondary" className="mt-auto w-full pointer-coarse:h-11" onClick={start}>
        {error ? k.kStartAgain : k.kStartGo}
      </Button>
    </div>
  );
}
