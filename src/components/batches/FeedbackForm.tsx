'use client';

import { useEffect, useState } from 'react';
import { Check, MessageCircle, Star } from 'lucide-react';
import { sendFeedback } from '@/app/actions/cards';
import { Button, Input, Textarea, cx } from '@/components/ui';

const sentKey = (token: string) => `scentlab:feedback:${token}`;

/** Publiek formulier onder de geurkaart: wie de QR-code scant, laat weten wat die ervan vindt. */
export function FeedbackForm({ token, maker, nl }: { token: string; maker: string | null; nl: boolean }) {
  const [rating, setRating] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [words, setWords] = useState('');
  const [website, setWebsite] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(sentKey(token))) setState('sent');
    } catch {}
  }, [token]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (rating == null) {
      setMissing(true);
      return;
    }
    setState('sending');
    const res = await sendFeedback({ token, name, rating, words, website });
    if (!res.ok) {
      setState('error');
      return;
    }
    try {
      localStorage.setItem(sentKey(token), new Date().toISOString());
    } catch {}
    setState('sent');
  };

  const who = maker?.trim() || (nl ? 'de maker' : 'the maker');

  if (state === 'sent') {
    return (
      <section className="rounded-[22px] border border-line bg-surface p-6 backdrop-blur-xl" aria-live="polite">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-tint text-accent-ink">
            <Check className="size-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="m-0 text-[15px] font-semibold text-ink">{nl ? 'Bedankt voor je reactie' : 'Thanks for your note'}</h2>
            <p className="m-0 mt-1 text-[13.5px] text-muted">
              {nl ? `${who} leest ze allemaal.` : `${who} reads every one of them.`}
            </p>
          </div>
        </div>
      </section>
    );
  }

  const shown = hover ?? rating;
  const words5 = nl
    ? ['Niet voor mij', 'Gaat wel', 'Fijn', 'Heel mooi', 'Mijn favoriet']
    : ['Not for me', 'It’s okay', 'Nice', 'Really lovely', 'My favourite'];

  return (
    <section className="rounded-[22px] border border-line bg-surface p-6 backdrop-blur-xl">
      <h2 className="m-0 flex items-center gap-2 text-[15px] font-semibold text-ink">
        <MessageCircle className="size-4 text-accent-ink" aria-hidden="true" />
        {nl ? `Laat ${who} weten wat je ervan vindt` : `Tell ${who} what you think`}
      </h2>
      <p className="m-0 mt-1 text-[13px] text-muted">
        {nl ? 'Je reactie gaat alleen naar de maker. Je naam is niet verplicht.' : 'Only the maker sees your note. Your name is optional.'}
      </p>

      <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
        <fieldset className="m-0 border-0 p-0">
          <legend className="mb-1.5 text-[13px] font-medium text-ink">{nl ? 'Hoe vind je de geur?' : 'How do you like it?'}</legend>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex gap-0.5" role="radiogroup" aria-label={nl ? 'Sterren' : 'Stars'} onMouseLeave={() => setHover(null)}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={rating === n}
                  aria-label={`${n} — ${words5[n - 1]}`}
                  onMouseEnter={() => setHover(n)}
                  onClick={() => {
                    setRating(n);
                    setMissing(false);
                  }}
                  className="rounded p-1 text-warn transition-transform hover:scale-110 focus-visible:outline-2"
                >
                  <Star className={cx('size-7', shown != null && n <= shown ? 'fill-current' : 'fill-none text-line')} aria-hidden="true" />
                </button>
              ))}
            </div>
            <span className="text-[13px] text-muted" aria-hidden="true">
              {shown != null ? words5[shown - 1] : ''}
            </span>
          </div>
          {missing && (
            <p className="m-0 mt-1.5 text-[12.5px] text-danger" role="alert">
              {nl ? 'Kies eerst een aantal sterren.' : 'Pick a number of stars first.'}
            </p>
          )}
        </fieldset>

        <div>
          <label htmlFor="fb-words" className="mb-1 block text-[13px] font-medium text-ink">
            {nl ? 'Wat ruik je, waar doet het je aan denken?' : 'What do you smell, what does it remind you of?'}
          </label>
          <Textarea id="fb-words" rows={3} maxLength={1000} value={words} onChange={(e) => setWords(e.target.value)} />
        </div>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div>
            <label htmlFor="fb-name" className="mb-1 block text-[13px] font-medium text-ink">
              {nl ? 'Je naam' : 'Your name'} <span className="font-normal text-muted">{nl ? '(mag leeg)' : '(optional)'}</span>
            </label>
            <Input id="fb-name" maxLength={60} autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <Button type="submit" variant="primary" disabled={state === 'sending'}>
            {state === 'sending' ? (nl ? 'Versturen…' : 'Sending…') : nl ? 'Verstuur je reactie' : 'Send your note'}
          </Button>
        </div>

        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            Website
            <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </label>
        </div>

        {state === 'error' && (
          <p className="m-0 text-[13px] text-danger" role="alert">
            {nl
              ? 'Je reactie is niet verstuurd. Controleer je verbinding en probeer opnieuw.'
              : 'Your note wasn’t sent. Check your connection and try again.'}
          </p>
        )}
      </form>
    </section>
  );
}
