'use client';

import { confirmAction } from '@/components/ui/Confirm';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Crown, Eye, EyeOff, Plus, Star, Trash2, X } from 'lucide-react';
import { createBlindTest, deleteBlindTest, saveBlindRatings } from '@/app/actions/blind';
import { ranking, type BlindItem, type BlindRating } from '@/lib/blind/codes';
import { pushToast } from '@/components/ui/ToastProvider';
import { Button, Dialog, Input, Select, Textarea, cx } from '@/components/ui';

const NEW_EVENT = 'scent:blind-new';

/** Knop in de paginakop: opent het paneel voor een nieuwe blindtest. */
export function NewBlindButton({ nl }: { nl: boolean }) {
  return (
    <Button variant="primary" onClick={() => window.dispatchEvent(new Event(NEW_EVENT))}>
      <Plus className="size-4" aria-hidden="true" />
      {nl ? 'Nieuwe blindtest' : 'New blind test'}
    </Button>
  );
}

export interface BlindTest {
  id: string;
  title: string;
  items: BlindItem[];
  ratings: Record<string, BlindRating>;
  winner: string | null;
  revealed_at: string | null;
  created_at: string;
}

export interface BatchChoice {
  id: string;
  label: string;
}

type Draft = { label: string; kind: 'batch' | 'free'; ref?: string };

function Stars({ value, onChange, label }: { value: number | null; onChange: (value: number | null) => void; label: string }) {
  return (
    <div className="flex gap-0.5" role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n}`}
          onClick={() => onChange(value === n ? null : n)}
          className="rounded p-0.5 text-warn transition-transform hover:scale-110"
        >
          <Star className={cx('size-6', value != null && n <= value ? 'fill-current' : 'fill-none text-line')} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/** Een lopende of afgeronde blindtest. */
function TestRunner({ test, nl, onBack }: { test: BlindTest; nl: boolean; onBack: () => void }) {
  const router = useRouter();
  const loc = nl ? 'nl-BE' : 'en-GB';
  const revealed = Boolean(test.revealed_at);
  const fresh = !revealed && !Object.keys(test.ratings ?? {}).length;
  const [stage, setStage] = useState<'prep' | 'rate'>(fresh ? 'prep' : 'rate');
  const [ratings, setRatings] = useState<Record<string, BlindRating>>(test.ratings ?? {});
  const [winner, setWinner] = useState<string | null>(test.winner);
  const [peek, setPeek] = useState(false);
  const [busy, setBusy] = useState(false);
  const dirty = useRef(false);

  /* Je oordeel bewaart vanzelf, zodat je kunt ruiken over een uur of morgen. */
  useEffect(() => {
    if (revealed || !dirty.current) return;
    const t = setTimeout(() => void saveBlindRatings(test.id, ratings, winner, false).catch(() => undefined), 800);
    return () => clearTimeout(t);
  }, [ratings, winner, revealed, test.id]);

  const setRating = (code: string, patch: Partial<BlindRating>) => {
    dirty.current = true;
    setRatings((current) => ({ ...current, [code]: { score: current[code]?.score ?? null, words: current[code]?.words ?? '', ...patch } }));
  };

  const reveal = async () => {
    setBusy(true);
    const result = await saveBlindRatings(test.id, ratings, winner, true).catch(() => ({ ok: false }));
    setBusy(false);
    if (!result.ok) {
      pushToast({ message: nl ? 'Onthullen lukte niet. Probeer opnieuw.' : 'Could not reveal. Try again.', tone: 'bad' });
      return;
    }
    router.refresh();
  };

  const rated = test.items.filter((item) => ratings[item.code]?.score != null).length;
  const order = test.items.slice().sort((a, b) => a.code.localeCompare(b.code));

  return (
    <div className="max-w-[880px]">
      <button type="button" onClick={onBack} className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden="true" />
        {nl ? 'Alle blindtests' : 'All blind tests'}
      </button>
      <h2 className="m-0 text-xl font-semibold tracking-tight">{test.title || (nl ? 'Blindtest' : 'Blind test')}</h2>
      <p className="mt-1 mb-5 text-sm text-muted">
        {new Date(test.created_at).toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' })}, {test.items.length} {nl ? 'stalen' : 'samples'}
      </p>

      {revealed ? (
        <ol className="m-0 grid list-none gap-2 p-0">
          {ranking(test.items, test.ratings ?? {}, test.winner).map((item, index) => (
            <li key={item.code} className={cx('flex items-start gap-4 rounded-card border bg-solid p-4 shadow-soft', item.code === test.winner ? 'border-warn/50' : 'border-line')}>
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-fill font-mono text-sm font-semibold text-muted tabular-nums">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="m-0 flex flex-wrap items-center gap-2">
                  {item.kind === 'batch' && item.ref ? (
                    <Link href={`/app/batches/${item.ref}`} className="text-md font-semibold text-ink hover:text-accent-ink">
                      {item.label}
                    </Link>
                  ) : (
                    <span className="text-md font-semibold text-ink">{item.label}</span>
                  )}
                  <span className="font-mono text-xs text-muted">#{item.code}</span>
                  {item.code === test.winner && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-warn/12 px-2 py-0.5 text-xs font-medium text-warn">
                      <Crown className="size-3" aria-hidden="true" />
                      {nl ? 'Je favoriet' : 'Your favourite'}
                    </span>
                  )}
                </p>
                {item.words && <p className="m-0 mt-1 text-sm text-ink/85">{item.words}</p>}
              </div>
              <span className="shrink-0 text-md font-semibold text-ink tabular-nums">{item.score != null ? `${item.score}/5` : '—'}</span>
            </li>
          ))}
        </ol>
      ) : stage === 'prep' ? (
        <section className="rounded-card border border-line bg-solid p-5 shadow-soft" aria-labelledby="prep-title">
          <h3 id="prep-title" className="m-0 text-md font-semibold">{nl ? 'Zet de codes op je stalen' : 'Put the codes on your samples'}</h3>
          <p className="mt-1 mb-4 text-sm text-muted">
            {nl
              ? 'Schrijf elke code op een strookje of flesje. Het eerlijkst is als iemand anders dit voor je doet en jij niet kijkt.'
              : 'Write each code on a blotter or vial. It is fairest when someone else does this while you look away.'}
          </p>
          <ul className="m-0 mb-5 grid list-none gap-2 p-0 sm:grid-cols-2">
            {test.items.map((item) => (
              <li key={item.code} className="flex items-center gap-3 rounded-card bg-fill/60 px-3 py-2.5">
                <span className="font-mono text-xl font-semibold tracking-wider text-ink tabular-nums">{item.code}</span>
                <span className="min-w-0 truncate text-sm text-muted">{item.label}</span>
              </li>
            ))}
          </ul>
          <Button variant="primary" onClick={() => setStage('rate')}>
            <EyeOff className="size-4" aria-hidden="true" />
            {nl ? 'Gelabeld, verberg de namen' : 'Labelled, hide the names'}
          </Button>
        </section>
      ) : (
        <>
          <p className="mt-0 mb-4 text-sm text-muted">
            {nl
              ? 'Ruik elke code zonder te weten wat het is. Geef sterren, schrijf op wat je ruikt en kies je favoriet. Je oordeel bewaart vanzelf; kom gerust later terug.'
              : 'Smell each code without knowing what it is. Give stars, write what you smell and pick your favourite. Your verdict saves itself; come back later if you like.'}
          </p>
          <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
            {order.map((item) => (
              <li key={item.code} className={cx('rounded-card border bg-solid p-4 shadow-soft', winner === item.code ? 'border-warn/60' : 'border-line')}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="font-mono text-2xl font-semibold tracking-wider text-ink tabular-nums">{item.code}</span>
                  <button
                    type="button"
                    onClick={() => {
                      dirty.current = true;
                      setWinner(winner === item.code ? null : item.code);
                    }}
                    aria-pressed={winner === item.code}
                    className={cx(
                      'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs transition-colors',
                      winner === item.code ? 'bg-warn/15 font-medium text-warn' : 'text-muted hover:bg-fill hover:text-ink',
                    )}
                  >
                    <Crown className="size-3.5" aria-hidden="true" />
                    {nl ? 'Favoriet' : 'Favourite'}
                  </button>
                </div>
                {peek && <p className="m-0 mb-2 text-sm text-muted">{item.label}</p>}
                <Stars value={ratings[item.code]?.score ?? null} onChange={(score) => setRating(item.code, { score })} label={nl ? `Sterren voor ${item.code}` : `Stars for ${item.code}`} />
                <Textarea
                  className="mt-2"
                  rows={2}
                  maxLength={500}
                  value={ratings[item.code]?.words ?? ''}
                  onChange={(e) => setRating(item.code, { words: e.target.value })}
                  placeholder={nl ? 'Wat ruik je?' : 'What do you smell?'}
                  aria-label={nl ? `Notities bij ${item.code}` : `Notes for ${item.code}`}
                />
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button variant="primary" onClick={reveal} disabled={busy || rated === 0} aria-busy={busy}>
              <Eye className="size-4" aria-hidden="true" />
              {nl ? 'Onthullen' : 'Reveal'}
            </Button>
            <span className="text-sm text-muted">
              {nl ? `${rated} van ${test.items.length} beoordeeld` : `${rated} of ${test.items.length} rated`}
            </span>
            <button
              type="button"
              className="ml-auto text-sm text-muted underline-offset-2 hover:text-ink hover:underline"
              onClick={async () => {
                if (peek) return setPeek(false);
                const ok = await confirmAction({
                  title: nl ? 'De namen tonen?' : 'Show the names?',
                  body: nl ? 'Dan is de test niet meer blind.' : 'The test is then no longer blind.',
                  confirmLabel: nl ? 'Namen tonen' : 'Show names',
                });
                if (ok) setPeek(true);
              }}
            >
              {peek ? (nl ? 'Namen verbergen' : 'Hide names') : nl ? 'Toch spieken' : 'Peek anyway'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export default function BlindTests({ tests, batches, nl, openId }: { tests: BlindTest[]; batches: BatchChoice[]; nl: boolean; openId?: string }) {
  const router = useRouter();
  const loc = nl ? 'nl-BE' : 'en-GB';
  const [active, setActive] = useState<string | null>(openId ?? null);
  const [title, setTitle] = useState('');
  const [samples, setSamples] = useState<Draft[]>([]);
  const [pick, setPick] = useState('');
  const [free, setFree] = useState('');
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  useEffect(() => {
    const show = () => setFormOpen(true);
    window.addEventListener(NEW_EVENT, show);
    return () => window.removeEventListener(NEW_EVENT, show);
  }, []);

  const current = useMemo(() => tests.find((test) => test.id === active) ?? null, [tests, active]);
  const open = (id: string | null) => {
    setActive(id);
    const url = id ? `/app/blind?t=${id}` : '/app/blind';
    window.history.replaceState(null, '', url);
  };

  const addBatch = () => {
    const batch = batches.find((b) => b.id === pick);
    if (!batch || samples.length >= 6) return;
    setSamples([...samples, { label: batch.label, kind: 'batch', ref: batch.id }]);
    setPick('');
  };
  const addFree = () => {
    const label = free.trim().slice(0, 80);
    if (!label || samples.length >= 6) return;
    setSamples([...samples, { label, kind: 'free' }]);
    setFree('');
  };

  const create = async () => {
    if (samples.length < 2) return;
    setBusy(true);
    const result = await createBlindTest({ title: title.trim(), samples }).catch(() => ({ ok: false }) as { ok: boolean; id?: string });
    setBusy(false);
    if (!result.ok || !result.id) {
      pushToast({ message: nl ? 'De blindtest kon niet gestart worden.' : 'The blind test could not be started.', tone: 'bad' });
      return;
    }
    setTitle('');
    setSamples([]);
    setFormOpen(false);
    open(result.id);
    router.refresh();
  };

  const remove = async (test: BlindTest) => {
    if (!(await confirmAction({ title: nl ? 'Deze blindtest verwijderen?' : 'Delete this blind test?', body: nl ? 'Dit kan niet ongedaan worden gemaakt.' : 'This can’t be undone.', confirmLabel: nl ? 'Verwijderen' : 'Delete', danger: true }))) return;
    const result = await deleteBlindTest(test.id).catch(() => ({ ok: false }));
    if (!result.ok) pushToast({ message: nl ? 'Verwijderen lukte niet.' : 'Could not delete.', tone: 'bad' });
    router.refresh();
  };

  if (current) return <TestRunner key={current.id} test={current} nl={nl} onBack={() => open(null)} />;

  return (
    <div>
      <Dialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={nl ? 'Nieuwe blindtest' : 'New blind test'}
        description={nl ? 'Kies twee tot zes stalen. Elke staal krijgt een willekeurige code, zodat je beoordeelt wat je ruikt en niet wat je verwacht.' : 'Choose two to six samples. Each gets a random code, so you judge what you smell, not what you expect.'}
        size="sm"
      >
        <label className="mb-3 grid gap-1.5 text-sm font-medium text-ink">
          {nl ? 'Wat test je?' : 'What are you testing?'}
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder={nl ? 'bv. Zomeravond v2 tegen v3' : 'e.g. Summer evening v2 vs v3'} />
        </label>

        {samples.length > 0 && (
          <ul className="m-0 mb-3 grid list-none gap-1.5 p-0">
            {samples.map((sample, index) => (
              <li key={`${sample.label}-${index}`} className="flex items-center gap-2 rounded-card bg-fill/60 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{sample.label}</span>
                <button
                  type="button"
                  onClick={() => setSamples(samples.filter((_, i) => i !== index))}
                  className="rounded-control p-1 text-muted hover:text-danger"
                  aria-label={nl ? `${sample.label} weghalen` : `Remove ${sample.label}`}
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {samples.length < 6 && (
          <div className="grid gap-2">
            {batches.length > 0 && (
              <div className="flex gap-2">
                <Select value={pick} onChange={(e) => setPick(e.target.value)} aria-label={nl ? 'Kies een batch' : 'Choose a batch'}>
                  <option value="">{nl ? 'Een batch…' : 'A batch…'}</option>
                  {batches.map((batch) => (
                    <option key={batch.id} value={batch.id}>
                      {batch.label}
                    </option>
                  ))}
                </Select>
                <Button onClick={addBatch} disabled={!pick}>
                  <Plus className="size-4" aria-hidden="true" />
                  {nl ? 'Voeg toe' : 'Add'}
                </Button>
              </div>
            )}
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                addFree();
              }}
            >
              <Input value={free} onChange={(e) => setFree(e.target.value)} maxLength={80} placeholder={nl ? 'Of iets anders, bv. een referentieparfum' : 'Or something else, e.g. a reference perfume'} />
              <Button type="submit" disabled={!free.trim()}>
                <Plus className="size-4" aria-hidden="true" />
                {nl ? 'Voeg toe' : 'Add'}
              </Button>
            </form>
          </div>
        )}

        <Button variant="primary" className="mt-4 w-full" onClick={create} disabled={busy || samples.length < 2} aria-busy={busy}>
          {samples.length < 2 ? (nl ? `Nog ${2 - samples.length} ${2 - samples.length === 1 ? 'staal' : 'stalen'} nodig` : `${2 - samples.length} more needed`) : nl ? 'Start de blindtest' : 'Start the blind test'}
        </Button>
      </Dialog>

      <section aria-label={nl ? 'Je blindtests' : 'Your blind tests'}>
        {tests.length ? (
          <ul className="m-0 grid list-none gap-2 p-0">
            {tests.map((test) => {
              const win = test.revealed_at ? test.items.find((item) => item.code === test.winner) : null;
              return (
                <li key={test.id} className="flex items-center gap-3 rounded-card border border-line bg-solid p-4 shadow-soft">
                  <button type="button" onClick={() => open(test.id)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-base font-semibold text-ink hover:text-accent-ink">{test.title || (nl ? 'Blindtest' : 'Blind test')}</span>
                    <span className="mt-0.5 block truncate text-sm text-muted">
                      {new Date(test.created_at).toLocaleDateString(loc, { day: 'numeric', month: 'short' })},{' '}
                      {test.revealed_at
                        ? win
                          ? nl
                            ? `Favoriet: ${win.label}`
                            : `Favourite: ${win.label}`
                          : nl
                            ? 'Onthuld'
                            : 'Revealed'
                        : nl
                          ? 'Nog blind'
                          : 'Still blind'}
                    </span>
                  </button>
                  <button type="button" onClick={() => remove(test)} className="rounded-control p-1.5 text-muted hover:bg-fill hover:text-danger" aria-label={nl ? 'Verwijderen' : 'Delete'}>
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="rounded-card border border-dashed border-line p-8 text-center">
            <p className="m-0 text-md font-medium text-ink">{nl ? 'Nog geen blindtests.' : 'No blind tests yet.'}</p>
            <p className="mx-auto mt-1.5 mb-0 max-w-[420px] text-sm text-muted">
              {nl
                ? 'Twijfel je tussen twee versies? Test ze blind. Je neus is eerlijker als je niet weet welke welke is.'
                : 'Torn between two versions? Test them blind. Your nose is more honest when it does not know which is which.'}
            </p>
            <Button variant="primary" className="mt-4" onClick={() => setFormOpen(true)}>
              <Plus className="size-4" aria-hidden="true" />
              {nl ? 'Eerste blindtest' : 'First blind test'}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
