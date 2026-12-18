'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { addDrydown, addEvaluation } from '@/app/actions/evaluations';
import type { BatchVerdict, ScentBalance } from '@/lib/batches/label';
import { num } from '@/lib/materials';
import { scentChoices } from '@/lib/materials/families';
import { EVALUATE_EVENT, LOG_SMELL_EVENT, brusselsDay, daysBetween, validateDrydown, type Drydown, type SmellKey, type SmellPoint } from '@/lib/smell';
import type { Locale } from '@/lib/utils/i18n/dict';
import { useToast } from '@/components/common/useToast';
import { Button, Drawer, DrawerActions, Field, Input, Notice, Segmented, Textarea, chipClass, cx } from '@/components/ui';
import { useReturnFocus } from './now/focus';

type Tier = 'opening' | 'heart' | 'drydown';
type Scale = 1 | 2 | 3 | 4 | 5;

/** Snelkeuzes voor de tijdmeting, in uren na het dippen (verplaatst uit het oude formulier). */
const PRESETS = [1, 4, 8, 24, 168, 336, 672] as const;

export interface EvaluationDrawerProps {
  batchId: string;
  /** Grondstoffen zonder draagstof (id = material_id), voor de balans per grondstof. */
  items: { id: string; name: string }[];
  /** Het ruikschema: een knop op een rij opent het paneel op de dag van dat moment. */
  points: SmellPoint[];
  /** Vanaf welke dag geteld wordt: het begin van de rijping, anders de dag van aanmaken (YYYY-MM-DD). */
  start: string | null;
  L: Record<string, string>;
  locale: Locale;
}

/**
 * Het ene beoordelingspaneel van de batchpagina (F8). Log smell, Evaluate, Opnieuw beoordelen, de knoppen in het
 * ruikschema en Beoordeling toevoegen openen het via `scentlab:log-smell` of `scentlab:evaluate`.
 * Snel: drager, score, geurwoorden en één notitie. Meer details: houdbaarheid, uitstraling, balans per
 * grondstof, oordeel, en de gewone tijdmeting (uren na het dippen, intensiteit) die addEvaluation bewaart.
 */
export default function EvaluationDrawer({ batchId, items, points, start, L, locale }: EvaluationDrawerProps) {
  const router = useRouter();
  const { flash, node } = useToast();
  const dayRef = useRef<HTMLInputElement>(null);
  /* Wat focus krijgt bij openen (B5): op een aanraakscherm het paneel zelf (geen toetsenbord), anders de eerste score. */
  const focusRef = useRef<HTMLElement>(null);
  const [coarse, setCoarse] = useState(false);
  const [dayEdit, setDayEdit] = useState(false);

  const [open, setOpen] = useState(false);
  const finalFocus = useReturnFocus(open);
  const [more, setMore] = useState(false);
  const [day, setDay] = useState('0');
  const [medium, setMedium] = useState<Drydown['medium']>('blotter');
  const [tier, setTier] = useState<Tier>('opening');
  const [words, setWords] = useState<Record<Tier, string[]>>({ opening: [], heart: [], drydown: [] });
  const [note, setNote] = useState('');
  const [rating, setRating] = useState<Scale | null>(null);
  const [longevity, setLongevity] = useState('');
  const [projection, setProjection] = useState<Scale | null>(null);
  const [balance, setBalance] = useState<Record<string, ScentBalance>>({});
  const [verdict, setVerdict] = useState<BatchVerdict | null>(null);
  const [hours, setHours] = useState('24');
  const [intensity, setIntensity] = useState(3);
  const [errors, setErrors] = useState<{ day?: string; longevityH?: string; hours?: string }>({});
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState(false);
  /* Opnieuw proberen herhaalt wat mislukte: de notitie of de tijdmeting. */
  const retry = useRef<(() => Promise<void>) | null>(null);

  const pointsRef = useRef(points);
  pointsRef.current = points;
  const startRef = useRef(start);
  startRef.current = start;

  useEffect(() => {
    /* De dag: van het ruikmoment, anders dagen sinds het begin van de rijping (of sinds het aanmaken). */
    const startForm = (event: Event) => {
      const key = (event as CustomEvent<SmellKey | null>).detail;
      const point = key ? pointsRef.current.find((p) => p.key === key) : undefined;
      const age = startRef.current ? Math.max(0, Math.min(365, daysBetween(startRef.current, brusselsDay(new Date())))) : 0;
      setDay(String(point ? point.day : age));
      setDayEdit(false);
      setCoarse(window.matchMedia('(pointer: coarse)').matches);
      setMore(false);
      setMedium('blotter');
      setTier('opening');
      setWords({ opening: [], heart: [], drydown: [] });
      setNote('');
      setRating(null);
      setLongevity('');
      setProjection(null);
      setBalance({});
      setVerdict(null);
      setHours('24');
      setIntensity(3);
      setErrors({});
      setSaveError(false);
      setOpen(true);
    };
    window.addEventListener(LOG_SMELL_EVENT, startForm);
    window.addEventListener(EVALUATE_EVENT, startForm);
    /* Van het dashboard of het bord (Log smell): #log-smell opent het paneel op het moment dat nu aan de beurt is. */
    if (window.location.hash === '#log-smell') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      startForm(new CustomEvent(LOG_SMELL_EVENT, { detail: pointsRef.current.find((p) => p.remind)?.key ?? null }));
    }
    return () => {
      window.removeEventListener(LOG_SMELL_EVENT, startForm);
      window.removeEventListener(EVALUATE_EVENT, startForm);
    };
  }, []);

  const toggleWord = (key: string) =>
    setWords((cur) => {
      const list = cur[tier];
      const next = list.includes(key) ? list.filter((w) => w !== key) : [...list, key].slice(0, 12);
      return { ...cur, [tier]: next };
    });

  const done = (message: string) => {
    setOpen(false);
    flash(message);
    router.refresh();
  };

  /* Snel bewaren stuurt alleen de snelle velden en de dag; de details alleen als je ze opende. */
  const save = async () => {
    const check = validateDrydown({ day, longevityH: more ? longevity : null });
    setErrors({ day: check.day ? L.fErrDay : undefined, longevityH: check.longevityH ? L.fErrLongevity : undefined });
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
      longevityH: more && longevity.trim() !== '' ? toNum(longevity) : null,
      projection: more ? projection : null,
      rating,
      items: more ? Object.fromEntries(Object.entries(balance).map(([k, b]) => [k, { balance: b }])) : {},
      offNotes: note.trim(),
      verdict: more ? verdict : null,
    });
    setBusy(false);
    if (!res.ok) {
      retry.current = save;
      setSaveError(true);
      return;
    }
    done(L.fSaved);
  };

  /* De gewone tijdmeting: uren na het dippen en intensiteit, zoals voorheen via addEvaluation. */
  const saveTimed = async () => {
    const value = num(hours);
    if (value == null || value < 0) {
      setErrors((c) => ({ ...c, hours: L.evalErr }));
      document.getElementById('ev-h')?.focus();
      return;
    }
    setBusy(true);
    setSaveError(false);
    const res = await addEvaluation(batchId, { timepoint_min: Math.round(value * 60), intensity, notes: note.trim() });
    setBusy(false);
    if (!res.ok) {
      retry.current = saveTimed;
      setSaveError(true);
      return;
    }
    done(L.evalSaved);
  };

  useEffect(() => {
    if (dayEdit) dayRef.current?.focus();
  }, [dayEdit]);

  /* Een score als segment van vijf (B5): elk vak 40 px hoog, op een aanraakscherm 48 px. Nog eens tikken wist hem. */
  const scaleGroup = (label: string, value: Scale | null, set: (v: Scale | null) => void, first = false) => (
    <div className="mb-4">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      <div role="group" aria-label={label} className="grid max-w-sm grid-cols-5 gap-1 rounded-control bg-fill p-1">
        {([1, 2, 3, 4, 5] as Scale[]).map((v) => (
          <button
            key={v}
            ref={first && v === 1 && !coarse ? (focusRef as RefObject<HTMLButtonElement>) : undefined}
            type="button"
            aria-pressed={value === v}
            onClick={() => set(value === v ? null : v)}
            className={cx('press h-10 rounded-inner font-mono text-base font-semibold tabular-nums pointer-coarse:h-12', value === v ? 'bg-accent text-on-accent' : 'text-ink hover:bg-solid')}
          >
            {v}
          </button>
        ))}
      </div>
    </div>
  );
  const chip = (active: boolean) => cx(chipClass(active), 'pointer-coarse:h-11 pointer-coarse:px-4');
  const dayOk = /^\d+$/.test(day.trim());

  /* Elke grondstof één keer, ook als ze twee keer in de batch staat. */
  const materials = [...new Map(items.map((i) => [i.id, i])).values()];
  const balanceLabel: Record<ScentBalance, string> = { too_strong: L.fTooStrong, balanced: L.fBalanced, too_weak: L.fTooWeak };
  const tierName = (t: Tier) => (t === 'opening' ? L.fOpening : t === 'heart' ? L.fHeart : L.fDrydown);

  return (
    <>
      <Drawer open={open} onClose={() => setOpen(false)} title={dayOk ? L.hSmellDay.replace('{n}', day.trim()) : L.hSmellTitle} description={L.fDrawerDesc} size="md" initialFocus={focusRef} finalFocus={finalFocus}>
        <form
          ref={coarse ? (focusRef as RefObject<HTMLFormElement>) : undefined}
          tabIndex={-1}
          className="outline-none"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="grid gap-x-4 sm:grid-cols-2">
            {/* De dag als tekst (B5): geen getallenveld dat meteen het toetsenbord opent. Wijzigen toont het veld. */}
            {!dayEdit ? (
              <div className="mb-4">
                <span className="mb-1 block text-sm font-medium">{L.fDay}</span>
                <p className="m-0 flex items-center gap-2 text-base text-ink">
                  <span className="font-mono tabular-nums" data-testid="dd-day-text">
                    {L.hDayText.replace('{n}', day)}
                  </span>
                  <span aria-hidden="true" className="text-muted">
                    ·
                  </span>
                  <Button variant="quiet" size="sm" className="pointer-coarse:h-11" onClick={() => setDayEdit(true)} aria-label={`${L.hChangeDay}: ${L.fDay}`}>
                    {L.hChangeDay}
                  </Button>
                </p>
              </div>
            ) : (
            <Field label={L.fDay} htmlFor="dd-day" help={L.fDayHelp} error={errors.day}>
              <Input
                ref={dayRef}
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
            )}
            <div className="mb-4">
              <span className="mb-1 block text-sm font-medium">{L.fMedium}</span>
              <Segmented
                touch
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

          {scaleGroup(L.fRating, rating, setRating, true)}

          <div className="mb-4">
            <span className="mb-1 block text-sm font-medium">{L.fDescriptors}</span>
            <Segmented
              touch
              label={L.fDescriptors}
              value={tier}
              onChange={setTier}
              options={(['opening', 'heart', 'drydown'] as Tier[]).map((t) => ({ value: t, label: words[t].length ? `${tierName(t)} · ${words[t].length}` : tierName(t) }))}
            />
            <div role="group" aria-label={tierName(tier)} className="mt-2 flex flex-wrap gap-2">
              {scentChoices(locale).map((c) => (
                <button key={c.key} type="button" aria-pressed={words[tier].includes(c.key)} onClick={() => toggleWord(c.key)} className={chip(words[tier].includes(c.key))}>
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <Field label={L.hNote} htmlFor="dd-note">
            <Textarea id="dd-note" value={note} maxLength={500} rows={2} placeholder={L.fOffNotesPh} onChange={(e) => setNote(e.target.value)} />
          </Field>

          <Button variant="quiet" size="sm" onClick={() => setMore((m) => !m)} aria-expanded={more} aria-controls="dd-more" className="mb-3 pointer-coarse:h-11">
            <ChevronDown className={cx('size-4 transition-transform', more && 'rotate-180')} aria-hidden="true" />
            {more ? L.hLessDetail : L.hMoreDetail}
          </Button>

          {more && (
            <div id="dd-more">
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
                              aria-pressed={balance[item.id] === b}
                              onClick={() =>
                                setBalance((cur) => {
                                  const next = { ...cur };
                                  if (next[item.id] === b) delete next[item.id];
                                  else next[item.id] = b;
                                  return next;
                                })
                              }
                              className={cx(chipClass(balance[item.id] === b), 'text-xs')}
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

              <div className="mb-4">
                <span className="mb-1 block text-sm font-medium">{L.fVerdict}</span>
                <div role="group" aria-label={L.fVerdict} className="flex flex-wrap gap-1.5">
                  {(['keep', 'adjust', 'reject'] as BatchVerdict[]).map((v) => (
                    <button key={v} type="button" aria-pressed={verdict === v} onClick={() => setVerdict(verdict === v ? null : v)} className={chipClass(verdict === v)}>
                      {v === 'keep' ? L.fKeep : v === 'adjust' ? L.fAdjust : L.fReject}
                    </button>
                  ))}
                </div>
              </div>

              <fieldset className="m-0 mb-2 rounded-control bg-fill/40 p-3">
                <legend className="float-left mb-2 w-full text-sm font-semibold">{L.hTimedCheck}</legend>
                <Field label={L.evalWhen} htmlFor="ev-h" error={errors.hours}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      id="ev-h"
                      type="text"
                      inputMode="decimal"
                      value={hours}
                      onChange={(event) => {
                        setHours(event.target.value);
                        if (errors.hours) setErrors((c) => ({ ...c, hours: undefined }));
                      }}
                      aria-invalid={Boolean(errors.hours)}
                      className="!w-20 font-mono tabular-nums"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {PRESETS.map((h) => {
                        const active = num(hours) === h;
                        const label = h >= 168 ? `${h / 168}${L.week.charAt(0)}` : `${h}${L.hours.charAt(0)}`;
                        return (
                          <button key={h} type="button" className={chipClass(active)} aria-pressed={active} onClick={() => setHours(String(h))}>
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </Field>
                <div className="mb-3">
                  <span className="mb-1 block text-sm font-medium">{L.evalIntensity}</span>
                  <div role="group" aria-label={L.evalIntensity} className="flex flex-wrap gap-1.5">
                    {[0, 1, 2, 3, 4, 5].map((value) => (
                      <button key={value} type="button" aria-pressed={intensity === value} onClick={() => setIntensity(value)} className={cx(chipClass(intensity === value), 'min-w-10 font-mono tabular-nums')}>
                        {value}
                      </button>
                    ))}
                  </div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => void saveTimed()} disabled={busy}>
                  {L.hSaveTimed}
                </Button>
              </fieldset>
            </div>
          )}

          {saveError && (
            <div className="mt-4">
              <Notice tone="bad" role="alert">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  {L.fErrSave}
                  <Button size="sm" variant="quiet" onClick={() => void retry.current!()}>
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
    </>
  );
}
