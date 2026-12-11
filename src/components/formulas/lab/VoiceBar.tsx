'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, Sparkles, Undo2, X } from 'lucide-react';
import { cx } from '@/components/ui';

/* De Web Speech API heeft geen typen in TypeScript; dit is het deel dat we gebruiken. */
interface SpeechResult {
  isFinal: boolean;
  0: { transcript: string };
}
interface SpeechEvent {
  resultIndex: number;
  results: ArrayLike<SpeechResult>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const recognitionCtor = (): (new () => Recognition) | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

export interface VoiceFeedback {
  heard: string;
  applied: string[];
  unknown: string[];
  sentToLumen: boolean;
  undo?: () => void;
}

/** Microfoonknop voor in de kop van de weegschaal. Toont niets in een browser zonder spraakherkenning. */
export function useVoice(nl: boolean, onFinal: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Recognition | null>(null);
  const finalText = useRef('');
  const silence = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;

  useEffect(() => setSupported(Boolean(recognitionCtor())), []);

  const stop = useCallback(() => {
    if (silence.current) clearTimeout(silence.current);
    rec.current?.stop();
  }, []);

  const start = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor || listening) return;
    const r = new Ctor();
    r.lang = nl ? 'nl-BE' : 'en-GB';
    r.continuous = true;
    r.interimResults = true;
    finalText.current = '';
    setInterim('');
    setError(null);
    r.onresult = (event) => {
      let live = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) finalText.current += `${res[0].transcript} `;
        else live += res[0].transcript;
      }
      setInterim(`${finalText.current}${live}`.trim());
      // Na een korte stilte is je zin af.
      if (silence.current) clearTimeout(silence.current);
      silence.current = setTimeout(() => r.stop(), 1600);
    };
    r.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return;
      setError(
        event.error === 'not-allowed' || event.error === 'service-not-allowed'
          ? nl
            ? 'De microfoon is geblokkeerd. Sta hem toe in je browser en probeer opnieuw.'
            : 'The microphone is blocked. Allow it in your browser and try again.'
          : nl
            ? 'Spraak werkte even niet. Probeer opnieuw.'
            : 'Speech didn’t work just now. Try again.',
      );
    };
    r.onend = () => {
      if (silence.current) clearTimeout(silence.current);
      setListening(false);
      const text = finalText.current.trim() || '';
      rec.current = null;
      if (text) onFinalRef.current(text);
    };
    rec.current = r;
    setListening(true);
    try {
      r.start();
    } catch {
      setListening(false);
    }
  }, [listening, nl]);

  useEffect(() => () => rec.current?.abort(), []);

  return { supported, listening, interim, error, start, stop, clearError: () => setError(null) };
}

export function MicButton({
  listening,
  onClick,
  nl,
}: {
  listening: boolean;
  onClick: () => void;
  nl: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={listening}
      title={nl ? 'Spreek een opdracht in, bv. “voeg 2 gram Hedione toe”' : 'Speak a command, e.g. “add 2 grams Hedione”'}
      className={cx(
        'inline-flex h-7 items-center gap-1.5 rounded-control px-2.5 text-[11.5px] font-medium whitespace-nowrap transition-colors',
        listening ? 'bg-danger text-white' : 'border border-line bg-solid text-ink hover:bg-fill',
      )}
    >
      <Mic className="size-3.5" aria-hidden="true" />
      {listening ? (nl ? 'Klaar' : 'Done') : nl ? 'Inspreken' : 'Speak'}
    </button>
  );
}

/** De strook onder de kop: wat je zegt terwijl je praat, daarna wat er op de weegschaal veranderde. */
export function VoiceStrip({
  listening,
  interim,
  error,
  feedback,
  onClose,
  onStop,
  aiEnabled,
  nl,
}: {
  listening: boolean;
  interim: string;
  error: string | null;
  feedback: VoiceFeedback | null;
  onClose: () => void;
  onStop: () => void;
  aiEnabled: boolean;
  nl: boolean;
}) {
  useEffect(() => {
    if (!listening) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onStop();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [listening, onStop]);

  if (!listening && !feedback && !error) return null;

  return (
    <div className="border-b border-line bg-tint/35 px-3.5 py-3 sm:px-4" aria-live="polite">
      {listening ? (
        <div className="flex items-start gap-3">
          <span className="relative mt-1.5 flex size-2.5 shrink-0" aria-hidden="true">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-danger/60 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2.5 rounded-full bg-danger" />
          </span>
          <p className={cx('m-0 min-h-6 flex-1 text-[17px] leading-snug tracking-[-0.01em]', interim ? 'text-ink' : 'text-muted')}>
            {interim || (nl ? 'Zeg bv. “voeg 2 gram Iso E Super en 3 druppels Hedione toe”' : 'Say e.g. “add 2 grams Iso E Super and 3 drops Hedione”')}
          </p>
        </div>
      ) : error ? (
        <div className="flex items-start justify-between gap-3 text-[13px] text-danger" role="alert">
          <p className="m-0">{error}</p>
          <button type="button" onClick={onClose} aria-label={nl ? 'Sluiten' : 'Close'} className="grid size-6 place-items-center rounded-full text-muted hover:bg-fill hover:text-ink">
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : feedback ? (
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="m-0 text-[12px] text-muted">“{feedback.heard}”</p>
            {feedback.applied.length > 0 && (
              <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                {feedback.applied.map((line) => (
                  <li key={line} className="rounded-pill border border-line bg-solid px-2.5 py-1 text-[12.5px] font-medium text-ink">
                    {line}
                  </li>
                ))}
              </ul>
            )}
            {feedback.unknown.length > 0 && (
              <p className="m-0 flex items-center gap-1.5 text-[12.5px] text-muted">
                {feedback.sentToLumen ? <Sparkles className="size-3.5 text-accent-ink" aria-hidden="true" /> : null}
                {feedback.sentToLumen
                  ? nl
                    ? `Lumen kijkt naar: “${feedback.unknown.join(', ')}”`
                    : `Lumen is looking at: “${feedback.unknown.join(', ')}”`
                  : nl
                    ? `Niet herkend: “${feedback.unknown.join(', ')}”. Noem een grondstof uit je bibliotheek en een hoeveelheid.${aiEnabled ? '' : ' Zet Lumen aan om vrijer te praten.'}`
                    : `Not recognised: “${feedback.unknown.join(', ')}”. Name a material from your library and an amount.${aiEnabled ? '' : ' Turn on Lumen to speak more freely.'}`}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {feedback.undo && (
              <button
                type="button"
                onClick={feedback.undo}
                className="inline-flex h-7 items-center gap-1 rounded-control px-2 text-[12px] font-medium text-accent-ink hover:bg-fill"
              >
                <Undo2 className="size-3.5" aria-hidden="true" />
                {nl ? 'Ongedaan maken' : 'Undo'}
              </button>
            )}
            <button type="button" onClick={onClose} aria-label={nl ? 'Sluiten' : 'Close'} className="grid size-7 place-items-center rounded-full text-muted hover:bg-fill hover:text-ink">
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
