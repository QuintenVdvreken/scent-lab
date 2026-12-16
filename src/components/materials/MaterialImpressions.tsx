'use client';

import { makeFormat } from '@/lib/utils/format';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Trash2, X } from 'lucide-react';
import { deleteImpression, saveImpression } from '@/app/actions/materials';
import { num } from '@/lib/materials';
import { pushToast } from '@/components/ui/ToastProvider';
import { Button, Card, Input, Textarea, chipClass, cx } from '@/components/ui';

export interface Impression {
  id: string;
  dilution_pct: number;
  minutes: number;
  intensity: number | null;
  words: string;
  created_at: string;
}

/** Vaste ruikmomenten op een strookje: vers, en dan hoe het verdampt. */
export const SMELL_TIMES = [0, 10, 60, 240, 1440] as const;

const timeLabel = (minutes: number, nl: boolean) => {
  if (minutes === 0) return nl ? 'Vers' : 'Fresh';
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${Math.round((minutes / 60) * 10) / 10} ${nl ? 'u' : 'h'}`;
  const days = Math.round((minutes / 1440) * 10) / 10;
  return nl ? `${days} ${days === 1 ? 'dag' : 'dagen'}` : `${days} ${days === 1 ? 'day' : 'days'}`;
};
const pctLabel = (pct: number, loc: string) => makeFormat(loc.startsWith('nl') ? 'nl' : 'en').pct(pct);

function Dots({ value }: { value: number | null }) {
  if (value == null) return null;
  return (
    <span className="inline-flex gap-0.5" aria-label={`${value}/5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={cx('size-1.5 rounded-full', n <= value ? 'bg-accent' : 'bg-line')} aria-hidden="true" />
      ))}
    </span>
  );
}

/**
 * Je eigen naslagwerk per grondstof: hoe ruikt het op 1 % of 10 %, vers en na een dag?
 * Rijen zijn sterktes, kolommen ruikmomenten; elke cel toont je laatste indruk.
 */
export default function MaterialImpressions({
  materialId,
  name,
  impressions,
  levels,
  nl,
}: {
  /** Altijd de pure grondstof, ook als je op de pagina van een verdunning staat. */
  materialId: string;
  name: string;
  impressions: Impression[];
  /** Sterktes die je in huis hebt (100 % en je verdunningen). */
  levels: number[];
  nl: boolean;
}) {
  const router = useRouter();
  const loc = nl ? 'nl-BE' : 'en-GB';
  const [open, setOpen] = useState<{ pct: number; minutes: number } | null>(null);
  const [intensity, setIntensity] = useState<number | null>(null);
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const [extraLevel, setExtraLevel] = useState('');

  const rows = useMemo(() => {
    const set = new Set<number>([...levels, ...impressions.map((i) => Number(i.dilution_pct))]);
    return [...set].sort((a, b) => b - a);
  }, [levels, impressions]);
  const columns = useMemo(() => {
    const set = new Set<number>([...SMELL_TIMES, ...impressions.map((i) => i.minutes)]);
    return [...set].sort((a, b) => a - b);
  }, [impressions]);

  const cell = (pct: number, minutes: number) =>
    impressions.filter((i) => Math.abs(Number(i.dilution_pct) - pct) < 0.001 && i.minutes === minutes).sort((a, b) => b.created_at.localeCompare(a.created_at));

  const start = (pct: number, minutes: number) => {
    setOpen({ pct, minutes });
    setIntensity(null);
    setWords('');
  };

  const save = async () => {
    /* The save button only shows while a cell is open and is disabled until there is a word or an intensity. */
    const target = open!;
    setBusy(true);
    const result = await saveImpression({ materialId, dilutionPct: target.pct, minutes: target.minutes, intensity, words: words.trim() }).catch(() => ({ ok: false }));
    setBusy(false);
    if (!result.ok) {
      pushToast({ message: nl ? 'Je indruk kon niet bewaard worden.' : 'Your impression could not be saved.', tone: 'bad' });
      return;
    }
    setWords('');
    setIntensity(null);
    pushToast({ message: nl ? 'Indruk bewaard.' : 'Impression saved.', tone: 'ok' });
    router.refresh();
  };

  const remove = async (id: string) => {
    const result = await deleteImpression(id).catch(() => ({ ok: false }));
    if (!result.ok) pushToast({ message: nl ? 'Verwijderen lukte niet.' : 'Could not delete.', tone: 'bad' });
    router.refresh();
  };

  const history = open ? cell(open.pct, open.minutes) : [];

  return (
    <Card title={nl ? 'Hoe ruikt het?' : 'How does it smell?'} id="impressions">
      <p className="mt-0 text-sm text-muted">
        {nl
          ? `Dip een strookje en noteer wat je ruikt, vers en terwijl het verdampt. Zo bouw je je eigen beeld van ${name} op, in jouw woorden.`
          : `Dip a blotter and note what you smell, fresh and as it dries down. This builds your own picture of ${name}, in your words.`}
      </p>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] table-fixed border-separate border-spacing-1 text-sm">
          <thead>
            <tr>
              <th scope="col" className="w-[72px] px-1 text-left font-medium text-muted">
                <span className="sr-only">{nl ? 'Sterkte' : 'Strength'}</span>
              </th>
              {columns.map((minutes) => (
                <th key={minutes} scope="col" className="px-1 text-left font-medium text-muted">
                  {timeLabel(minutes, nl)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((pct) => (
              <tr key={pct}>
                <th scope="row" className="px-1 text-left font-mono font-medium whitespace-nowrap text-ink tabular-nums">
                  {pctLabel(pct, loc)}
                </th>
                {columns.map((minutes) => {
                  const latest = cell(pct, minutes)[0];
                  const active = open?.pct === pct && open.minutes === minutes;
                  return (
                    <td key={minutes} className="align-top">
                      <button
                        type="button"
                        onClick={() => (active ? setOpen(null) : start(pct, minutes))}
                        aria-pressed={active}
                        aria-label={`${pctLabel(pct, loc)}, ${timeLabel(minutes, nl)}${latest ? `: ${latest.words}` : nl ? ': nog niets' : ': nothing yet'}`}
                        className={cx(
                          'flex h-full min-h-[52px] w-full flex-col items-start gap-1 rounded-control border px-2 py-1.5 text-left transition-colors',
                          active ? 'border-accent bg-tint' : latest ? 'border-line bg-solid hover:border-accent/40' : 'border-dashed border-line text-muted hover:border-accent/40 hover:text-ink',
                        )}
                      >
                        {latest ? (
                          <>
                            <Dots value={latest.intensity} />
                            <span className="line-clamp-2 text-ink">{latest.words || (nl ? '(geen woorden)' : '(no words)')}</span>
                          </>
                        ) : (
                          <Plus className="m-auto size-3.5 opacity-60" aria-hidden="true" />
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form
        className="mt-2 flex items-center gap-1.5 text-sm text-muted"
        onSubmit={(event) => {
          event.preventDefault();
          const value = num(extraLevel);
          if (value != null && value > 0 && value <= 100) {
            start(value, 0);
            setExtraLevel('');
          }
        }}
      >
        <label htmlFor="imp-level" className="whitespace-nowrap">{nl ? 'Andere sterkte' : 'Other strength'}</label>
        <span className="w-20">
          <Input id="imp-level" inputMode="decimal" value={extraLevel} onChange={(e) => setExtraLevel(e.target.value)} placeholder="5" />
        </span>
        <span>%</span>
        <Button size="sm" type="submit">
          {nl ? 'Toevoegen' : 'Add'}
        </Button>
      </form>

      {open && (
        <div className="mt-4 rounded-card border border-line bg-fill/50 p-4" role="group" aria-label={nl ? 'Nieuwe indruk' : 'New impression'}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="m-0 text-base font-semibold text-ink">
              {name} {nl ? 'op' : 'at'} {pctLabel(open.pct, loc)}, {timeLabel(open.minutes, nl).toLowerCase()}
            </p>
            <button type="button" className="rounded-control p-1 text-muted hover:bg-fill hover:text-ink" onClick={() => setOpen(null)} aria-label={nl ? 'Sluiten' : 'Close'}>
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          <fieldset className="m-0 mb-3 border-0 p-0">
            <legend className="mb-1.5 p-0 text-sm text-muted">{nl ? 'Hoe sterk ruik je het?' : 'How strong is it?'}</legend>
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" className={chipClass(intensity === n)} aria-pressed={intensity === n} onClick={() => setIntensity(intensity === n ? null : n)}>
                  {n} · {[nl ? 'nauwelijks' : 'faint', nl ? 'zacht' : 'soft', nl ? 'duidelijk' : 'clear', nl ? 'sterk' : 'strong', nl ? 'overweldigend' : 'overpowering'][n - 1]}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="mb-3 grid gap-1.5 text-sm text-muted">
            {nl ? 'Wat ruik je? In je eigen woorden.' : 'What do you smell? In your own words.'}
            <Textarea
              value={words}
              onChange={(e) => setWords(e.target.value)}
              rows={2}
              maxLength={600}
              placeholder={nl ? 'bv. potloodslijpsel, warme steen, een beetje zeep' : 'e.g. pencil shavings, warm stone, a little soap'}
            />
          </label>
          <Button variant="primary" onClick={save} disabled={busy || (!words.trim() && intensity == null)} aria-busy={busy}>
            {nl ? 'Bewaar indruk' : 'Save impression'}
          </Button>

          {history.length > 0 && (
            <ul className="m-0 mt-4 list-none divide-y divide-line border-t border-line p-0">
              {history.map((item) => (
                <li key={item.id} className="flex items-start gap-3 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-xs text-muted">
                      {makeFormat(nl ? 'nl' : 'en').date(item.created_at)}
                      <Dots value={item.intensity} />
                    </span>
                    <span className="text-ink">{item.words}</span>
                  </span>
                  <button
                    type="button"
                    className="rounded-control p-1 text-muted hover:bg-fill hover:text-danger"
                    onClick={() => remove(item.id)}
                    aria-label={nl ? 'Indruk verwijderen' : 'Delete impression'}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}
