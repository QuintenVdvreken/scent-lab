'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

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

/* Alleen in de browser aangeroepen (vanuit een effect of een klik). */
const recognitionCtor = (): (new () => Recognition) | null => {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

/** Spraakherkenning van de browser: live tekst terwijl je praat, en de hele zin na een korte stilte. */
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

export type Voice = ReturnType<typeof useVoice>;
