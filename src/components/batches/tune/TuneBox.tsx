'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { addEvaluation } from '@/app/actions/evaluations';
import { pushToast } from '@/components/ui/ToastProvider';
import { AutoTextarea, Button, CONTROL, chipClass, cx } from '@/components/ui';
import { MAX_WISH, type TuneAnswer } from '@/lib/ai/tune';
import { fill, kText } from '@/lib/i18n/wp/k';
import { makeFormat } from '@/lib/utils/format';
import { useTune } from './useTune';

export interface TuneUse {
  lines: { materialId: string; g: string }[];
  /** Wat je rook of wilde; komt bij de toevoeging te staan. */
  why: string;
}
const parts = (text: string) => text.split(/,\s*/).filter(Boolean);

/**
 * Ruiken en bijsturen: schrijf wat je ruikt en wat je wilt, Lumen zet het om in grondstoffen met grammen uit je eigen
 * voorraad. Zelf kiezen kan ook. Toevoegen gebeurt pas in het paneel dat daarna opengaat.
 */
export default function TuneBox({ batchId, aiEnabled, start = '', log = [], onUse, nl }: { batchId: string; aiEnabled: boolean; start?: string; log?: string[]; onUse: (use: TuneUse) => void; nl: boolean }) {
  const router = useRouter();
  const k = kText(nl);
  const f = makeFormat(nl ? 'nl' : 'en');
  const id = useId();
  const lumen = useTune(batchId, nl);
  const [text, setText] = useState(start);
  const [answer, setAnswer] = useState<TuneAnswer | null>(null);
  const [saving, setSaving] = useState(false);
  const wish = text.trim();
  const words = k.kTuneWords.split('|');

  const toggle = (word: string) => {
    const now = parts(text);
    setText((now.includes(word) ? now.filter((part) => part !== word) : [...now, word]).join(', '));
  };
  const suggest = async () => {
    setAnswer(null);
    setAnswer(await lumen.ask({ kind: 'adjust', wish }));
  };
  const saveNote = async () => {
    setSaving(true);
    const result = await addEvaluation(batchId, { timepoint_min: 0, intensity: null, notes: wish.slice(0, 500) }).catch(() => ({ ok: false }));
    setSaving(false);
    pushToast(result.ok ? { message: k.kTuneNoteSaved, tone: 'ok' } : { message: k.kTuneNoteFail, tone: 'bad' });
    if (!result.ok) return;
    setText('');
    setAnswer(null);
    router.refresh();
  };

  return (
    <section aria-labelledby={`${id}-h`} className="grid gap-3 rounded-card bg-fill p-4">
      <div>
        <h3 id={`${id}-h`} className="m-0 text-base font-semibold text-ink">
          {k.kTuneTitle}
        </h3>
        <p className="m-0 mt-0.5 text-sm text-muted">{aiEnabled ? k.kTuneHelp : k.kTuneHelpNoAi}</p>
      </div>
      {log.length > 0 && (
        <ol aria-label={k.kTuneLog} className="m-0 list-none border-l-2 border-line p-0 pl-3 text-sm">
          {log.map((line, i) => (
            <li key={i} className="py-0.5 text-ink">
              {line}
            </li>
          ))}
        </ol>
      )}
      <div role="group" aria-label={k.kTuneMore} className="flex flex-wrap gap-1.5">
        {words.map((word) => (
          <button key={word} type="button" aria-pressed={parts(text).includes(word)} onClick={() => toggle(word)} className={cx(chipClass(parts(text).includes(word)), 'pointer-coarse:h-11')}>
            {word}
          </button>
        ))}
      </div>
      <AutoTextarea value={text} onChange={(event) => setText(event.target.value)} maxLength={MAX_WISH} aria-label={k.kTuneField} placeholder={k.kTunePh} className={cx(CONTROL, 'py-2')} />
      <div className="flex flex-wrap items-center gap-2">
        {aiEnabled && (
          <Button onClick={() => void suggest()} disabled={!wish || lumen.busy} aria-busy={lumen.busy}>
            <Sparkles aria-hidden="true" />
            {lumen.busy ? k.kTuneBusy : k.kTuneAsk}
          </Button>
        )}
        <Button variant={aiEnabled ? 'quiet' : 'secondary'} onClick={() => onUse({ lines: [], why: wish })}>
          {k.kTunePick}
        </Button>
        {wish && (
          <Button variant="quiet" onClick={() => void saveNote()} aria-busy={saving}>
            {k.kTuneNote}
          </Button>
        )}
      </div>
      {lumen.error && (
        <p role="alert" className="m-0 text-sm font-medium text-danger">
          {lumen.error}
        </p>
      )}
      {answer && (
        <div role="status" className="grid gap-2">
          {answer.say && <p className="m-0 max-w-[65ch] text-sm text-ink">{answer.say}</p>}
          {answer.options.map((option, i) => (
            <div key={i} className="card animate-pop-in flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card p-3 text-sm">
              <div className="min-w-0 flex-1 basis-56">
                <strong className="block text-ink">{option.title}</strong>
                <span className="block font-medium text-ink tabular-nums">{option.lines.map((line) => `${f.g(line.g, { dp: 3 })} ${line.name}`).join(' + ')}</span>
                {option.why && <span className="block text-muted">{option.why}</span>}
              </div>
              <Button aria-label={`${k.kTuneUse}: ${option.title}`} onClick={() => onUse({ lines: option.lines.map((line) => ({ materialId: line.materialId, g: String(line.g) })), why: wish })}>
                {k.kTuneUse}
              </Button>
            </div>
          ))}
          {answer.options.length === 0 && <p className="m-0 text-sm text-muted">{k.kTuneNothing}</p>}
          {answer.options.length > 0 && answer.dropped > 0 && <p className="m-0 text-xs text-muted">{answer.dropped === 1 ? k.kTuneDropped : fill(k.kTuneDroppedN, { n: answer.dropped })}</p>}
        </div>
      )}
    </section>
  );
}
