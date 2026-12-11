'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Copy, ExternalLink, Star, Trash2 } from 'lucide-react';
import { deleteFeedback, saveBatchCard } from '@/app/actions/cards';
import { pushToast } from '@/components/ui/ToastProvider';
import { Button, Card, Check, Input, Textarea, buttonClass, cx } from '@/components/ui';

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
  canReact: boolean;
  nl: boolean;
}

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
export function BatchCardPanel({ batchId, publicPath, story, maker, feedbackOpen, fallbackStory, feedback, canReact, nl }: Props) {
  const router = useRouter();
  const [draft, setDraft] = useState({ story, maker });
  const [open, setOpen] = useState(feedbackOpen);
  const [saving, setSaving] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);

  const dirty = draft.story !== story || draft.maker !== maker;
  const locale = nl ? 'nl-BE' : 'en-GB';

  const save = async (next: { story: string; maker: string; feedbackOpen: boolean }) => {
    setSaving(true);
    const res = await saveBatchCard(batchId, next);
    setSaving(false);
    if (!res.ok) {
      pushToast({ message: nl ? 'Niet bewaard. Controleer je verbinding en probeer opnieuw.' : 'Not saved. Check your connection and try again.', tone: 'bad' });
      return false;
    }
    router.refresh();
    return true;
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${origin}${publicPath}`);
      pushToast({ message: nl ? 'Link gekopieerd' : 'Link copied', tone: 'ok' });
    } catch {
      pushToast({ message: nl ? 'Kopiëren lukte niet. Open de kaart en kopieer de link uit de adresbalk.' : 'Couldn’t copy. Open the card and copy the address.', tone: 'bad' });
    }
  };

  const remove = async (id: string) => {
    setConfirmId(null);
    const res = await deleteFeedback(id, batchId);
    if (!res.ok) pushToast({ message: nl ? 'Reactie niet verwijderd. Probeer opnieuw.' : 'Note not deleted. Try again.', tone: 'bad' });
    else router.refresh();
  };

  const avg = feedback.length ? feedback.reduce((sum, f) => sum + f.rating, 0) / feedback.length : null;

  return (
    <Card
      title={nl ? 'Geurkaart' : 'Scent card'}
      className="print:hidden"
      actions={
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="quiet" onClick={copy}>
            <Copy className="size-3.5" aria-hidden="true" />
            {nl ? 'Kopieer link' : 'Copy link'}
          </Button>
          <a href={publicPath} target="_blank" rel="noreferrer" className={buttonClass('quiet', 'sm')}>
            <ExternalLink className="size-3.5" aria-hidden="true" />
            {nl ? 'Bekijk kaart' : 'View card'}
          </a>
        </div>
      }
    >
      <p className="m-0 mb-4 text-[13px] text-muted">
        {nl
          ? 'Dit is de pagina achter de QR-code op je etiket. Gewichten en percentages staan er nooit op.'
          : 'This is the page behind the QR code on your label. Weights and percentages are never shown.'}
      </p>

      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (await save({ ...draft, feedbackOpen: open })) pushToast({ message: nl ? 'Geurkaart bewaard' : 'Scent card saved', tone: 'ok' });
        }}
        className="space-y-3"
      >
        <div>
          <label htmlFor="card-story" className="mb-1 block text-[13px] font-medium">
            {nl ? 'Het verhaal achter deze geur' : 'The story behind this scent'}
          </label>
          <Textarea
            id="card-story"
            rows={4}
            maxLength={1200}
            value={draft.story}
            placeholder={fallbackStory ?? (nl ? 'Waar komt deze geur vandaan? Voor wie maakte je hem?' : 'Where does this scent come from? Who did you make it for?')}
            onChange={(e) => setDraft((d) => ({ ...d, story: e.target.value }))}
            aria-describedby="card-story-h"
          />
          <p id="card-story-h" className="m-0 mt-1 text-[12px] text-muted">
            {fallbackStory
              ? nl
                ? 'Laat je dit leeg, dan tonen we de notities van je idee.'
                : 'Leave it empty to show the notes from your idea.'
              : `${draft.story.length} / 1200`}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div>
            <label htmlFor="card-maker" className="mb-1 block text-[13px] font-medium">
              {nl ? 'Gemaakt door' : 'Made by'} <span className="font-normal text-muted">{nl ? '(mag leeg)' : '(optional)'}</span>
            </label>
            <Input id="card-maker" maxLength={80} value={draft.maker} onChange={(e) => setDraft((d) => ({ ...d, maker: e.target.value }))} />
          </div>
          <Button type="submit" variant={dirty ? 'primary' : 'tinted'} disabled={!dirty || saving}>
            {saving && dirty ? (nl ? 'Bewaren…' : 'Saving…') : nl ? 'Bewaar' : 'Save'}
          </Button>
        </div>
      </form>

      <div className="mt-5 border-t border-line pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="m-0 text-[14px] font-semibold">
            {nl ? 'Reacties' : 'Notes from people'}
            {feedback.length > 0 && <span className="ml-1.5 font-normal text-muted">{feedback.length}</span>}
          </h3>
          <Check
            label={nl ? 'Mensen mogen reageren' : 'Let people leave a note'}
            checked={open}
            disabled={saving}
            onChange={async (e) => {
              const value = e.target.checked;
              setOpen(value);
              if (!(await save({ story, maker, feedbackOpen: value }))) setOpen(!value);
            }}
          />
        </div>

        {!canReact && open && (
          <p className="m-0 mt-2 text-[12.5px] text-muted">
            {nl ? 'Het formulier verschijnt zodra de batch gebotteld is.' : 'The form appears once the batch is bottled.'}
          </p>
        )}

        {avg != null && (
          <p className="m-0 mt-2 flex items-center gap-2 text-[13px] text-muted">
            <Stars value={Math.round(avg)} />
            <span className="tabular-nums">
              {avg.toLocaleString(locale, { maximumFractionDigits: 1 })} {nl ? 'gemiddeld' : 'average'}
            </span>
          </p>
        )}

        {feedback.length === 0 ? (
          <p className="m-0 mt-3 text-[13px] text-muted">
            {nl
              ? 'Nog geen reacties. Wie de QR-code scant, kan je hier sterren en een paar woorden geven.'
              : 'No notes yet. Anyone who scans the QR code can leave stars and a few words here.'}
          </p>
        ) : (
          <ul className="m-0 mt-3 list-none space-y-2 p-0">
            {feedback.map((f) => (
              <li key={f.id} className="rounded-control border border-line bg-fill/40 px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2 text-[13px]">
                    <Stars value={f.rating} />
                    <span className="truncate font-medium">{f.name || (nl ? 'Anoniem' : 'Anonymous')}</span>
                    <span className="text-muted">
                      {new Date(f.created_at).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}
                    </span>
                  </div>
                  {confirmId === f.id ? (
                    <span className="flex items-center gap-1">
                      <Button size="sm" variant="danger" onClick={() => remove(f.id)}>
                        {nl ? 'Verwijder' : 'Delete'}
                      </Button>
                      <Button size="sm" variant="quiet" onClick={() => setConfirmId(null)}>
                        {nl ? 'Houden' : 'Keep'}
                      </Button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmId(f.id)}
                      className="rounded p-1 text-muted hover:text-danger"
                      aria-label={nl ? 'Reactie verwijderen' : 'Delete note'}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
                {f.words && <p className="m-0 mt-1 whitespace-pre-line text-[13.5px] leading-relaxed">{f.words}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
