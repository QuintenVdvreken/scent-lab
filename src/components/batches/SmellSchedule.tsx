'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { addDrydown } from '@/app/actions/evaluations';
import type { BatchVerdict, ScentBalance } from '@/lib/batches/label';
import { scentChoices } from '@/lib/materials/families';
import {
  EVALUATE_EVENT,
  LOG_SMELL_EVENT,
  brusselsDay,
  daysBetween,
  maturationStart,
  smellSchedule,
  validateDrydown,
  type Drydown,
  type SmellKey,
  type SmellPoint,
} from '@/lib/smell';
import { makeFormat } from '@/lib/utils/format';
import type { Locale } from '@/lib/utils/i18n/dict';
import { useToast } from '@/components/common/useToast';
import { Button, Drawer, DrawerActions, Field, Input, Notice, Segmented, Status, Textarea, chipClass, cx, type PillTone } from '@/components/ui';

/** Wat de batchpagina doorgeeft om het ruikschema te tonen. `items`: grondstoffen (id = material_id). */
export interface SmellScheduleInput {
  maturationUntil: string | null;
  maturationDays: number | null;
  defaultDays?: number | null;
  items: { id: string; name: string }[];
  /** Versienummer dat een "nieuwe versie" zou krijgen; zonder formule leeg. */
  nextVersion?: number | null;
}

type Tier = 'opening' | 'heart' | 'drydown';
type Scale = 1 | 2 | 3 | 4 | 5;

export const ROW_KEY: Record<SmellKey, string> = { d1: 'fRowD1', d7: 'fRowD7', end: 'fRowEnd' };
export const STATE: Record<SmellPoint['state'], { key: string; tone: PillTone }> = {
  upcoming: { key: 'fStUpcoming', tone: 'neutral' },
  due: { key: 'fStDue', tone: 'accent' },
  done: { key: 'fStDone', tone: 'ok' },
  late: { key: 'fStLate', tone: 'warn' },
};

export default function SmellSchedule({
  batchId,
  schedule,
  evals,
  L,
  locale,
}: {
  batchId: string;
  schedule: SmellScheduleInput;
  evals: { created_at: string; drydown: Drydown | null }[];
  L: Record<string, string>;
  locale: Locale;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const f = makeFormat(locale);
  const defaultDays = schedule.defaultDays ?? undefined;
  const points = useMemo(
    () => smellSchedule({ maturation_until: schedule.maturationUntil, maturation_days: schedule.maturationDays }, evals, new Date(), defaultDays),
    [schedule.maturationUntil, schedule.maturationDays, evals, defaultDays],
  );

  /* Dag sinds het begin van de rijping, vandaag (Brussel). */
  const ageToday = schedule.maturationUntil
    ? Math.max(0, Math.min(365, daysBetween(maturationStart(schedule.maturationUntil, schedule.maturationDays, defaultDays), brusselsDay(new Date()))))
    : 0;

  const [open, setOpen] = useState(false);
  const [day, setDay] = useState('0');
  const [medium, setMedium] = useState<Drydown['medium']>('blotter');
  const [tier, setTier] = useState<Tier>('opening');
  const [words, setWords] = useState<Record<Tier, string[]>>({ opening: [], heart: [], drydown: [] });
  const [longevity, setLongevity] = useState('');
  const [projection, setProjection] = useState<Scale | null>(null);
  const [rating, setRating] = useState<Scale | null>(null);
  const [items, setItems] = useState<Record<string, ScentBalance>>({});
  const [offNotes, setOffNotes] = useState('');
  const [verdict, setVerdict] = useState<BatchVerdict | null>(null);
  const [errors, setErrors] = useState<{ day?: string; longevityH?: string }>({});
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState(false);

  const startForm = () => {
    setDay(String(ageToday));
    setMedium('blotter');
    setTier('opening');
    setWords({ opening: [], heart: [], drydown: [] });
    setLongevity('');
    setProjection(null);
    setRating(null);
    setItems({});
    setOffNotes('');
    setVerdict(null);
    setErrors({});
    setSaveError(false);
    setOpen(true);
  };

  /* "Evaluate" elders op de pagina kan dit paneel openen. */
  useEffect(() => {
    const onLog = () => startForm();
    window.addEventListener(LOG_SMELL_EVENT, onLog);
    window.addEventListener(EVALUATE_EVENT, onLog);
    return () => {
      window.removeEventListener(LOG_SMELL_EVENT, onLog);
      window.removeEventListener(EVALUATE_EVENT, onLog);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ageToday]);

  const toggleWord = (key: string) =>
    setWords((cur) => {
      const list = cur[tier];
      const next = list.includes(key) ? list.filter((w) => w !== key) : [...list, key].slice(0, 12);
      return { ...cur, [tier]: next };
    });

  const save = async () => {
    const check = validateDrydown({ day, longevityH: longevity });
    const nextErrors = { day: check.day ? L.fErrDay : undefined, longevityH: check.longevityH ? L.fErrLongevity : undefined };
    setErrors(nextErrors);
    if (check.day || check.longevityH) {
      document.getElementById(check.day ? 'dd-day' : 'dd-long')?.focus();
      return;
    }
    const toNum = (v: string) => Number(v.trim().replace(',', '.'));
    setBusy(true);
    setSaveError(false);
    const res = await addDrydown(batchId, {
      day: toNum(day),
      medium,
      opening: words.opening,
      heart: words.heart,
      drydown: words.drydown,
      longevityH: longevity.trim() === '' ? null : toNum(longevity),
      projection,
      rating,
      items: Object.fromEntries(Object.entries(items).map(([k, balance]) => [k, { balance }])),
      offNotes: offNotes.trim(),
      verdict,
    });
    setBusy(false);
    if (!res.ok) {
      setSaveError(true);
      return;
    }
    setOpen(false);
    flash(L.fSaved);
    router.refresh();
  };

  const scaleGroup = (label: string, value: Scale | null, set: (v: Scale | null) => void) => (
    <div className="mb-4">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {([1, 2, 3, 4, 5] as Scale[]).map((v) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => set(value === v ? null : v)} className={cx(chipClass(value === v), 'min-w-10 font-mono tabular-nums')}>
            {v}
          </button>
        ))}
      </div>
    </div>
  );

  /* Elke grondstof één keer, ook als ze twee keer in de batch staat. */
  const materials = [...new Map(schedule.items.map((i) => [i.id, i])).values()];
  const balanceLabel: Record<ScentBalance, string> = { too_strong: L.fTooStrong, balanced: L.fBalanced, too_weak: L.fTooWeak };

  return (
    <section id="smell" className="card mb-4 scroll-mt-20 rounded-card p-5" aria-labelledby="smell-title">
      <h2 id="smell-title" className="m-0 mb-3 text-md font-semibold">
        {L.fSchedTitle}
      </h2>

      {points.length === 0 ? (
        <p className="m-0 text-sm text-muted">{L.fSchedEmpty}</p>
      ) : (
        <ul className="m-0 list-none divide-y divide-line p-0">
          {points.map((point) => (
            <li key={point.key} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-sm font-medium text-ink">{L[ROW_KEY[point.key]].replace('{date}', f.date(point.date))}</span>
                <Status tone={STATE[point.state].tone}>{L[STATE[point.state].key]}</Status>
              </div>
              {point.state !== 'done' && (point.state !== 'upcoming' || point === points.find((p) => p.state !== 'done')) && (
                <Button size="sm" variant="secondary" onClick={startForm}>
                  {L.fLogSmell}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <Drawer open={open} onClose={() => setOpen(false)} title={L.fDrawerTitle} description={L.fDrawerDesc} size="md">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="grid gap-x-4 sm:grid-cols-2">
            <Field label={L.fDay} htmlFor="dd-day" help={L.fDayHelp} error={errors.day}>
              <Input
                id="dd-day"
                inputMode="numeric"
                value={day}
                onChange={(e) => {
                  setDay(e.target.value);
                  if (errors.day) setErrors((c) => ({ ...c, day: undefined }));
                }}
                aria-invalid={Boolean(errors.day)}
                aria-describedby={errors.day ? 'dd-day-h dd-day-e' : 'dd-day-h'}
                className="font-mono tabular-nums"
              />
            </Field>
            <div className="mb-4">
              <span className="mb-1 block text-sm font-medium">{L.fMedium}</span>
              <Segmented
                label={L.fMedium}
                value={medium}
                onChange={setMedium}
                options={[
                  { value: 'blotter', label: L.fBlotter },
                  { value: 'skin', label: L.fSkin },
                ]}
              />
            </div>
          </div>

          <div className="mb-4">
            <span className="mb-1 block text-sm font-medium">{L.fDescriptors}</span>
            <Segmented
              label={L.fDescriptors}
              value={tier}
              onChange={setTier}
              options={(['opening', 'heart', 'drydown'] as Tier[]).map((t) => {
                const name = t === 'opening' ? L.fOpening : t === 'heart' ? L.fHeart : L.fDrydown;
                return { value: t, label: words[t].length ? `${name} · ${words[t].length}` : name };
              })}
            />
            <div role="group" aria-label={tier === 'opening' ? L.fOpening : tier === 'heart' ? L.fHeart : L.fDrydown} className="mt-2 flex flex-wrap gap-1.5">
              {scentChoices(locale).map((c) => (
                <button key={c.key} type="button" aria-pressed={words[tier].includes(c.key)} onClick={() => toggleWord(c.key)} className={chipClass(words[tier].includes(c.key))}>
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <Field label={L.fLongevity} htmlFor="dd-long" error={errors.longevityH}>
            <Input
              id="dd-long"
              inputMode="decimal"
              value={longevity}
              onChange={(e) => {
                setLongevity(e.target.value);
                if (errors.longevityH) setErrors((c) => ({ ...c, longevityH: undefined }));
              }}
              aria-invalid={Boolean(errors.longevityH)}
              aria-describedby={errors.longevityH ? 'dd-long-e' : undefined}
              className="!w-28 font-mono tabular-nums"
            />
          </Field>

          {scaleGroup(L.fProjection, projection, setProjection)}
          {scaleGroup(L.fRating, rating, setRating)}

          {materials.length > 0 && (
            <div className="mb-4">
              <span className="mb-1 block text-sm font-medium">{L.fPerMaterial}</span>
              <ul className="m-0 list-none divide-y divide-line rounded-control bg-fill/40 p-0">
                {materials.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <span className="min-w-0 truncate text-sm">{item.name}</span>
                    <div role="group" aria-label={item.name} className="flex flex-wrap gap-1">
                      {(['too_strong', 'balanced', 'too_weak'] as ScentBalance[]).map((b) => (
                        <button
                          key={b}
                          type="button"
                          aria-pressed={items[item.id] === b}
                          onClick={() =>
                            setItems((cur) => {
                              const next = { ...cur };
                              if (next[item.id] === b) delete next[item.id];
                              else next[item.id] = b;
                              return next;
                            })
                          }
                          className={cx(chipClass(items[item.id] === b), 'text-xs')}
                        >
                          {balanceLabel[b]}
                        </button>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <Field label={L.fOffNotes} htmlFor="dd-off">
            <Textarea id="dd-off" value={offNotes} maxLength={500} rows={2} placeholder={L.fOffNotesPh} onChange={(e) => setOffNotes(e.target.value)} />
          </Field>

          <div className="mb-2">
            <span className="mb-1 block text-sm font-medium">{L.fVerdict}</span>
            <div role="group" aria-label={L.fVerdict} className="flex flex-wrap gap-1.5">
              {(['keep', 'adjust', 'reject'] as BatchVerdict[]).map((v) => (
                <button key={v} type="button" aria-pressed={verdict === v} onClick={() => setVerdict(verdict === v ? null : v)} className={chipClass(verdict === v)}>
                  {v === 'keep' ? L.fKeep : v === 'adjust' ? L.fAdjust : L.fReject}
                </button>
              ))}
            </div>
          </div>

          {saveError && (
            <div className="mt-4">
              <Notice tone="bad" role="alert">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  {L.fErrSave}
                  <Button size="sm" variant="quiet" onClick={() => void save()}>
                    {L.fRetry}
                  </Button>
                </span>
              </Notice>
            </div>
          )}

          <DrawerActions>
            <Button onClick={() => setOpen(false)}>{L.fCancel}</Button>
            <Button type="submit" variant="primary" aria-busy={busy} disabled={busy}>
              {L.fSave}
            </Button>
          </DrawerActions>
        </form>
      </Drawer>
      {node}
    </section>
  );
}
