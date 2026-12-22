'use client';

import { makeFormat } from '@/lib/utils/format';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, ExternalLink, Star, Trash2 } from 'lucide-react';
import { deleteFeedback, saveBatchCard } from '@/app/actions/cards';
import { plural } from '@/lib/utils/i18n/plural';
import { confirmAction } from '@/components/ui/Confirm';
import { pushToast } from '@/components/ui/ToastProvider';
import { Button, Card, Check, Input, SaveIndicator, Textarea, buttonClass, cx, type SaveState } from '@/components/ui';

export interface CardFeedback {
  id: string;
  name: string | null;
  rating: number;
  words: string;
  created_at: string;
}

interface Props {
  batchId: string;
  publicPath: string;
  story: string;
  maker: string;
  feedbackOpen: boolean;
  fallbackStory: string | null;
  feedback: CardFeedback[];
  /** Eigen beoordelingen: zolang dat 0 is, staan de reacties van testers dicht (F17, eerst je eigen indruk). */
  evalCount: number;
  locale: string;
  L: Record<string, string>;
}

/** Na zoveel ms zonder typen bewaart de kaart zichzelf (één bewaarmodel met de rest van de pagina). */
export const CARD_SAVE_MS = 650;

function Stars({ value }: { value: number }) {
  return (
    <span className="inline-flex text-warn" aria-label={`${value} / 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={cx('size-3.5', n <= value ? 'fill-current' : 'fill-none text-line')} aria-hidden="true" />
      ))}
    </span>
  );
}

/** Wat er op de publieke pagina achter de QR-code staat, en wat mensen erover zeggen. */
export function BatchCardPanel({ batchId, publicPath, story, maker, feedbackOpen, fallbackStory, feedback, evalCount, locale, L }: Props) {
  const router = useRouter();
  const f = makeFormat(locale === 'nl' ? 'nl' : 'en');
  const [draft, setDraft] = useState({ story, maker });
  const [open, setOpen] = useState(feedbackOpen);
  const [save, setSave] = useState<SaveState>('idle');
  const [shown, setShown] = useState(false);
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);

  /* Bewaren loopt één keer tegelijk; wat tijdens het bewaren getypt werd, gaat er meteen achteraan. */
  const latest = useRef({ story, maker, feedbackOpen });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef(false);
  const dirty = useRef(false);
  useEffect(() => () => clearTimeout(timer.current ?? undefined), []);

  const flush = async (): Promise<boolean> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (saving.current) return true;
    saving.current = true;
    dirty.current = false;
    setSave('saving');
    const res = await saveBatchCard(batchId, latest.current);
    saving.current = false;
    if (!res.ok) {
      dirty.current = true;
      setSave('error');
      pushToast({ message: L.hCardSaveErr, tone: 'bad' });
      return false;
    }
    if (dirty.current) return flush();
    setSave('saved');
    router.refresh();
    return true;
  };

  const schedule = (next: Partial<typeof latest.current>, delay = CARD_SAVE_MS) => {
    latest.current = { ...latest.current, ...next };
    dirty.current = true;
    setSave('pending');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void flush();
    }, delay);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${origin}${publicPath}`);
      pushToast({ message: L.hCardCopied, tone: 'ok' });
    } catch {
      pushToast({ message: L.hCardCopyErr, tone: 'bad' });
    }
  };

  const remove = async (id: string) => {
    const ok = await confirmAction({ title: L.hDeleteNoteTitle, confirmLabel: L.del, cancelLabel: L.cancel, danger: true });
    if (!ok) return;
    const res = await deleteFeedback(id, batchId);
    if (!res.ok) pushToast({ message: L.hCardDeleteErr, tone: 'bad' });
    else router.refresh();
  };

  const avg = feedback.length ? feedback.reduce((sum, item) => sum + item.rating, 0) / feedback.length : null;
  /* F17: eerst je eigen indruk. Eén klik toont ze toch. */
  const collapsed = evalCount === 0 && !shown && feedback.length > 0;

  return (
    <Card
      title={L.hCardTitle}
      className="print:hidden"
      actions={
        <div className="flex items-center gap-1.5">
          <SaveIndicator state={save} nl={locale === 'nl'} onRetry={() => void flush()} />
          <Button size="sm" variant="quiet" onClick={copy}>
            <Copy className="size-3.5" aria-hidden="true" />
            {L.hCardCopy}
          </Button>
          <a href={publicPath} target="_blank" rel="noreferrer" className={buttonClass('quiet', 'sm')}>
            <ExternalLink className="size-3.5" aria-hidden="true" />
            {L.hCardView}
          </a>
        </div>
      }
    >
      <p className="m-0 mb-4 text-sm text-muted">{L.hCardHelp}</p>

      <div className="space-y-3">
        <div>
          <label htmlFor="card-story" className="mb-1 block text-sm font-medium">
            {L.hCardStory}
          </label>
          <Textarea
            id="card-story"
            rows={4}
            maxLength={1200}
            value={draft.story}
            placeholder={fallbackStory ?? L.hCardStoryPh}
            onChange={(e) => {
              setDraft((d) => ({ ...d, story: e.target.value }));
              schedule({ story: e.target.value });
            }}
            onBlur={() => void (dirty.current && flush())}
            aria-describedby="card-story-h"
          />
          <p id="card-story-h" className="m-0 mt-1 text-xs text-muted">
            {fallbackStory ? L.hCardStoryFallback : `${draft.story.length} / 1200`}
          </p>
        </div>

        <div>
          <label htmlFor="card-maker" className="mb-1 block text-sm font-medium">
            {L.hCardMaker} <span className="font-normal text-muted">{L.hCardOptional}</span>
          </label>
          <Input
            id="card-maker"
            maxLength={80}
            value={draft.maker}
            onChange={(e) => {
              setDraft((d) => ({ ...d, maker: e.target.value }));
              schedule({ maker: e.target.value });
            }}
            onBlur={() => void (dirty.current && flush())}
          />
        </div>
      </div>

      <div className="mt-5 border-t border-line pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="m-0 text-base font-semibold">
            {L.hCardNotes}
            {feedback.length > 0 && !collapsed && <span className="ml-1.5 font-normal text-muted">{feedback.length}</span>}
          </h3>
          <Check
            label={L.hCardLetReact}
            checked={open}
            onChange={(e) => {
              setOpen(e.target.checked);
              schedule({ feedbackOpen: e.target.checked }, 0);
            }}
          />
        </div>

        {collapsed ? (
          <Button size="sm" variant="quiet" className="mt-3" onClick={() => setShown(true)} aria-expanded={false}>
            {plural(L, 'hShowTesterNotes', feedback.length)}
          </Button>
        ) : (
          <>
            {avg != null && (
              <p className="m-0 mt-2 flex items-center gap-2 text-sm text-muted">
                <Stars value={Math.round(avg)} />
                <span className="tabular-nums">{L.hCardAvg.replace('{n}', f.num(avg, 1))}</span>
              </p>
            )}

            {feedback.length === 0 ? (
              <p className="m-0 mt-3 text-sm text-muted">{L.hCardEmpty}</p>
            ) : (
              <ul id="card-feedback" data-ai-skip="" className="m-0 mt-3 list-none space-y-2 p-0">
                {feedback.map((item) => (
                  <li key={item.id} className="rounded-control border border-line bg-fill/40 px-3.5 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2 text-sm">
                        <Stars value={item.rating} />
                        <span className="truncate font-medium">{item.name || L.hCardAnon}</span>
                        <span className="text-muted">{f.dayMonth(item.created_at)}</span>
                      </div>
                      <button type="button" onClick={() => void remove(item.id)} className="rounded p-1 text-muted hover:text-danger" aria-label={L.hCardDeleteNote}>
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    {item.words && <p className="m-0 mt-1 whitespace-pre-line text-sm leading-relaxed">{item.words}</p>}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
