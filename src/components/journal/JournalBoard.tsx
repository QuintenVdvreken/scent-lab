'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Camera, Lightbulb, MapPin, Mic, MicOff, Pencil, Search, Trash2, X } from 'lucide-react';
import { deleteJournalEntry, journalToIdea, saveJournalEntry } from '@/app/actions/journal';
import { pushToast } from '@/components/ui/ToastProvider';
import { Button, Input, Textarea, chipClass, cx } from '@/components/ui';

export interface JournalEntry {
  id: string;
  title: string;
  body: string;
  place: string | null;
  moods: string[];
  smelled_on: string;
  photo_url: string | null;
  formula_id: string | null;
}

const MOODS = {
  nl: ['warm', 'fris', 'zoet', 'groen', 'rokerig', 'zout', 'aards', 'poederig', 'schoon', 'nostalgisch', 'romig', 'kruidig'],
  en: ['warm', 'fresh', 'sweet', 'green', 'smoky', 'salty', 'earthy', 'powdery', 'clean', 'nostalgic', 'creamy', 'spicy'],
};

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Een foto verkleinen tot hoogstens 1600 px als JPEG: scherp genoeg, licht genoeg om te bewaren. */
async function shrinkPhoto(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('image'));
      el.src = url;
    });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * k));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * k));
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('blob'))), 'image/jpeg', 0.82));
  } finally {
    URL.revokeObjectURL(url);
  }
}

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

/** Inspreken in plaats van typen, als je browser het kan. Niets verlaat je toestel behalve via je browser. */
function useDictation(lang: string, onText: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  useEffect(() => {
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) return;
    setSupported(true);
    const r = new Ctor();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (event) => {
      let text = '';
      for (let i = event.resultIndex; i < event.results.length; i++) if (event.results[i].isFinal) text += event.results[i][0].transcript;
      if (text.trim()) onTextRef.current(text.trim());
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r;
    return () => r.stop();
  }, [lang]);

  const toggle = () => {
    if (!rec.current) return;
    if (listening) rec.current.stop();
    else {
      rec.current.start();
      setListening(true);
    }
  };
  return { supported, listening, toggle };
}

export default function JournalBoard({ entries, nl }: { entries: JournalEntry[]; nl: boolean }) {
  const router = useRouter();
  const loc = nl ? 'nl-BE' : 'en-GB';
  const formRef = useRef<HTMLFormElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [editing, setEditing] = useState<JournalEntry | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [place, setPlace] = useState('');
  const [date, setDate] = useState(today);
  const [moods, setMoods] = useState<string[]>([]);
  const [customMood, setCustomMood] = useState('');
  const [photo, setPhoto] = useState<{ blob: Blob; preview: string } | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [mood, setMood] = useState<string | null>(null);

  const dictation = useDictation(nl ? 'nl-BE' : 'en-GB', (text) => setBody((current) => (current ? `${current} ${text}` : text)));

  const reset = () => {
    setEditing(null);
    setTitle('');
    setBody('');
    setPlace('');
    setDate(today());
    setMoods([]);
    setCustomMood('');
    if (photo) URL.revokeObjectURL(photo.preview);
    setPhoto(null);
    setRemovePhoto(false);
  };

  const edit = (entry: JournalEntry) => {
    reset();
    setEditing(entry);
    setTitle(entry.title);
    setBody(entry.body);
    setPlace(entry.place ?? '');
    setDate(entry.smelled_on);
    setMoods(entry.moods);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      const blob = await shrinkPhoto(file);
      if (photo) URL.revokeObjectURL(photo.preview);
      setPhoto({ blob, preview: URL.createObjectURL(blob) });
      setRemovePhoto(false);
    } catch {
      pushToast({ message: nl ? 'Deze foto kon niet gelezen worden. Kies een JPG, PNG of WebP.' : 'This photo could not be read. Choose a JPG, PNG or WebP.', tone: 'bad' });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    const fd = new FormData();
    if (editing) fd.set('id', editing.id);
    fd.set('title', title.trim());
    fd.set('body', body.trim());
    fd.set('place', place.trim());
    fd.set('smelled_on', date);
    fd.set('moods', moods.join(','));
    if (photo) fd.set('photo', new File([photo.blob], 'photo.jpg', { type: 'image/jpeg' }));
    if (removePhoto) fd.set('remove_photo', '1');
    const result = await saveJournalEntry(fd).catch(() => ({ ok: false, error: 'save' as const }));
    setBusy(false);
    if (!result.ok) {
      pushToast({
        message:
          result.error === 'photo'
            ? nl
              ? 'De foto kon niet bewaard worden. Probeer een kleinere foto.'
              : 'The photo could not be saved. Try a smaller photo.'
            : nl
              ? 'Je notitie kon niet bewaard worden. Probeer opnieuw.'
              : 'Your note could not be saved. Try again.',
        tone: 'bad',
      });
      return;
    }
    pushToast({ message: editing ? (nl ? 'Notitie bijgewerkt.' : 'Note updated.') : nl ? 'Geur vastgelegd.' : 'Scent captured.', tone: 'ok' });
    reset();
    router.refresh();
  };

  const remove = async (entry: JournalEntry) => {
    if (!window.confirm(nl ? `“${entry.title}” verwijderen? De foto gaat mee.` : `Delete “${entry.title}”? The photo goes too.`)) return;
    const result = await deleteJournalEntry(entry.id).catch(() => ({ ok: false }));
    pushToast({ message: result.ok ? (nl ? 'Verwijderd.' : 'Deleted.') : nl ? 'Verwijderen lukte niet.' : 'Could not delete.', tone: result.ok ? 'ok' : 'bad' });
    if (editing?.id === entry.id) reset();
    router.refresh();
  };

  const toIdea = async (entry: JournalEntry) => {
    const result = await journalToIdea(entry.id).catch(() => ({ ok: false }) as { ok: boolean; formulaId?: string });
    if (!result.ok || !result.formulaId) {
      pushToast({ message: nl ? 'Er kon geen idee van gemaakt worden.' : 'Could not turn this into an idea.', tone: 'bad' });
      return;
    }
    router.push(`/app/atelier/${result.formulaId}`);
  };

  const suggestions = MOODS[nl ? 'nl' : 'en'];
  const allMoods = useMemo(() => [...new Set(entries.flatMap((e) => e.moods))].sort(), [entries]);
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return entries.filter((entry) => {
      if (mood && !entry.moods.includes(mood)) return false;
      const hay = `${entry.title} ${entry.body} ${entry.place ?? ''} ${entry.moods.join(' ')}`.toLowerCase();
      return words.every((word) => hay.includes(word));
    });
  }, [entries, query, mood]);

  const photoShown = photo?.preview ?? (!removePhoto ? editing?.photo_url : null) ?? null;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(320px,400px)_minmax(0,1fr)] xl:items-start">
      <form ref={formRef} onSubmit={submit} className="scroll-mt-6 rounded-card border border-line bg-solid p-5 shadow-soft xl:sticky xl:top-6" aria-labelledby="journal-form-title">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 id="journal-form-title" className="m-0 text-[16px] font-semibold tracking-tight">
            {editing ? (nl ? 'Notitie bewerken' : 'Edit note') : nl ? 'Wat rook je?' : 'What did you smell?'}
          </h2>
          {editing && (
            <button type="button" onClick={reset} className="rounded-control p-1 text-muted hover:bg-fill hover:text-ink" aria-label={nl ? 'Stoppen met bewerken' : 'Stop editing'}>
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="grid gap-3">
          <label className="grid gap-1.5 text-[13px] font-medium text-ink">
            {nl ? 'Kort, in je eigen woorden' : 'Briefly, in your own words'}
            <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} required placeholder={nl ? 'bv. natte stoep na de eerste zomerregen' : 'e.g. wet pavement after the first summer rain'} />
          </label>
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="journal-body" className="text-[13px] font-medium text-ink">
                {nl ? 'Wat maakte het bijzonder?' : 'What made it special?'}
              </label>
              {dictation.supported && (
                <button
                  type="button"
                  onClick={dictation.toggle}
                  aria-pressed={dictation.listening}
                  className={cx(
                    'inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[12px] transition-colors',
                    dictation.listening ? 'bg-danger/10 text-danger' : 'text-muted hover:bg-fill hover:text-ink',
                  )}
                >
                  {dictation.listening ? <MicOff className="size-3.5" aria-hidden="true" /> : <Mic className="size-3.5" aria-hidden="true" />}
                  {dictation.listening ? (nl ? 'Stop' : 'Stop') : nl ? 'Inspreken' : 'Dictate'}
                </button>
              )}
            </div>
            <Textarea
              id="journal-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={4}
              maxLength={4000}
              placeholder={nl ? 'Waar deed het je aan denken? Wat zat erin? Hoe voelde je je?' : 'What did it remind you of? What was in it? How did you feel?'}
            />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3">
            <label className="grid gap-1.5 text-[13px] font-medium text-ink">
              {nl ? 'Waar' : 'Where'}
              <Input value={place} onChange={(e) => setPlace(e.target.value)} maxLength={120} placeholder={nl ? 'bv. de markt in Gent' : 'e.g. the market in Ghent'} />
            </label>
            <label className="grid gap-1.5 text-[13px] font-medium text-ink">
              {nl ? 'Wanneer' : 'When'}
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} max={today()} required />
            </label>
          </div>
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-1.5 p-0 text-[13px] font-medium text-ink">{nl ? 'Sfeer' : 'Mood'}</legend>
            <div className="flex flex-wrap gap-1.5">
              {[...new Set([...suggestions, ...moods])].map((word) => (
                <button
                  key={word}
                  type="button"
                  className={chipClass(moods.includes(word))}
                  aria-pressed={moods.includes(word)}
                  onClick={() => setMoods((current) => (current.includes(word) ? current.filter((m) => m !== word) : [...current, word].slice(0, 12)))}
                >
                  {word}
                </button>
              ))}
              <input
                value={customMood}
                onChange={(e) => setCustomMood(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    const word = customMood.trim().toLowerCase().slice(0, 30);
                    if (word && !moods.includes(word)) setMoods([...moods, word].slice(0, 12));
                    setCustomMood('');
                  }
                }}
                placeholder={nl ? '+ eigen woord' : '+ own word'}
                aria-label={nl ? 'Eigen sfeerwoord, druk op Enter' : 'Own mood word, press Enter'}
                className="h-[30px] w-28 rounded-full border border-dashed border-line bg-transparent px-3 text-[13px] outline-none focus:border-accent"
              />
            </div>
          </fieldset>
          <div>
            <input ref={fileRef} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => pickPhoto(e.target.files?.[0])} tabIndex={-1} />
            {photoShown ? (
              <div className="relative overflow-hidden rounded-card border border-line">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoShown} alt="" className="max-h-56 w-full object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    if (photo) URL.revokeObjectURL(photo.preview);
                    setPhoto(null);
                    setRemovePhoto(true);
                  }}
                  className="absolute top-2 right-2 rounded-full bg-solid/90 p-1.5 text-ink shadow-soft hover:text-danger"
                  aria-label={nl ? 'Foto weghalen' : 'Remove photo'}
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex w-full items-center justify-center gap-2 rounded-card border border-dashed border-line px-3 py-4 text-[13px] text-muted transition-colors hover:border-accent/50 hover:text-ink"
              >
                <Camera className="size-4" aria-hidden="true" />
                {nl ? 'Foto toevoegen' : 'Add a photo'}
              </button>
            )}
          </div>
          <Button type="submit" variant="primary" disabled={busy || !title.trim()} aria-busy={busy}>
            {editing ? (nl ? 'Wijzigingen bewaren' : 'Save changes') : nl ? 'Vastleggen' : 'Capture'}
          </Button>
        </div>
      </form>

      <section aria-label={nl ? 'Je notities' : 'Your notes'}>
        {entries.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <label className="relative min-w-[200px] flex-1 sm:max-w-[320px]">
              <span className="sr-only">{nl ? 'Zoek in je dagboek' : 'Search your journal'}</span>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
              <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={nl ? 'Zoek op woord, plek of sfeer' : 'Search by word, place or mood'} className="pl-9" />
            </label>
            {allMoods.length > 0 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={nl ? 'Filter op sfeer' : 'Filter by mood'}>
                {allMoods.map((word) => (
                  <button key={word} type="button" className={chipClass(mood === word)} aria-pressed={mood === word} onClick={() => setMood(mood === word ? null : word)}>
                    {word}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {shown.length ? (
          <ul className="m-0 grid list-none gap-3 p-0 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">
            {shown.map((entry) => (
              <li key={entry.id} className="flex flex-col overflow-hidden rounded-card border border-line bg-solid shadow-soft">
                {entry.photo_url && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={entry.photo_url} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
                )}
                <div className="flex flex-1 flex-col gap-2 p-4">
                  <p className="m-0 flex items-center gap-2 text-[12px] text-muted">
                    <time dateTime={entry.smelled_on}>{new Date(`${entry.smelled_on}T12:00:00`).toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' })}</time>
                    {entry.place && (
                      <span className="inline-flex min-w-0 items-center gap-1">
                        <MapPin className="size-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">{entry.place}</span>
                      </span>
                    )}
                  </p>
                  <h3 className="m-0 text-[15px] leading-snug font-semibold text-ink">{entry.title}</h3>
                  {entry.body && <p className="m-0 line-clamp-4 text-[13.5px] leading-relaxed whitespace-pre-line text-ink/85">{entry.body}</p>}
                  {entry.moods.length > 0 && (
                    <p className="m-0 flex flex-wrap gap-1">
                      {entry.moods.map((word) => (
                        <span key={word} className="rounded-full bg-fill px-2 py-0.5 text-[11.5px] text-muted">
                          {word}
                        </span>
                      ))}
                    </p>
                  )}
                  <div className="mt-auto flex items-center gap-1 border-t border-line pt-2.5">
                    {entry.formula_id ? (
                      <Link href={`/app/atelier/${entry.formula_id}`} className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-accent-ink no-underline hover:underline">
                        <Lightbulb className="size-3.5" aria-hidden="true" />
                        {nl ? 'Naar het idee' : 'Open the idea'}
                      </Link>
                    ) : (
                      <button type="button" onClick={() => toIdea(entry)} className="inline-flex items-center gap-1.5 rounded-control px-1.5 py-1 text-[12.5px] font-medium text-accent-ink hover:bg-tint">
                        <Lightbulb className="size-3.5" aria-hidden="true" />
                        {nl ? 'Maak er een idee van' : 'Turn into an idea'}
                      </button>
                    )}
                    <button type="button" onClick={() => edit(entry)} className="ml-auto rounded-control p-1.5 text-muted hover:bg-fill hover:text-ink" aria-label={nl ? `${entry.title} bewerken` : `Edit ${entry.title}`}>
                      <Pencil className="size-3.5" aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => remove(entry)} className="rounded-control p-1.5 text-muted hover:bg-fill hover:text-danger" aria-label={nl ? `${entry.title} verwijderen` : `Delete ${entry.title}`}>
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : entries.length ? (
          <p className="text-muted">{nl ? 'Niets gevonden. Probeer een ander woord.' : 'Nothing found. Try another word.'}</p>
        ) : (
          <div className="rounded-card border border-dashed border-line p-8 text-center">
            <p className="m-0 text-[15px] font-medium text-ink">{nl ? 'Je dagboek is nog leeg.' : 'Your journal is still empty.'}</p>
            <p className="mx-auto mt-1.5 mb-0 max-w-[420px] text-[13.5px] text-muted">
              {nl
                ? 'Leg geuren vast die je onderweg tegenkomt: een markt, regen, een kast van vroeger. Later worden ze het begin van een idee.'
                : 'Capture scents you come across: a market, rain, an old cupboard. Later they become the start of an idea.'}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
