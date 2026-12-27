'use client';

import { useActionState, useEffect, useRef, useState, type CSSProperties } from 'react';
import { savePerfume, type PerfumeState } from '@/app/actions/perfumes';
import { profileFromDb, type DbPerfume } from '@/lib/formulas/profile';
import { COLORS, type PerfumeRow } from '@/lib/types';
import { useUnsavedChanges } from '@/lib/utils/hooks';
import { pushToast } from '@/components/ui/ToastProvider';
import { Actions, Button, ButtonLink, ErrorSummary, Field, Input, chipClass, cx, describedBy, fieldset, legend } from '@/components/ui';

const API = 'https://mcp.10ml.com/api/v1/perfumes';

export default function PerfumeForm({
  L,
  axes,
  initial,
  defaultColor,
  onCancel,
  onSaved,
}: {
  L: Record<string, string>;
  axes: string[];
  initial: PerfumeRow | null;
  defaultColor: string;
  /** In een paneel: sluit in plaats van terug te gaan naar de collectie. */
  onCancel?: () => void;
  onSaved?: (name: string) => void;
}) {
  const [state, action, pending] = useActionState<PerfumeState, FormData>(savePerfume, {});
  const [name, setName] = useState(initial?.name ?? '');
  const [house, setHouse] = useState(initial?.house ?? '');
  const [tester, setTester] = useState(initial?.is_tester ?? false);
  const [color, setColor] = useState(initial?.color ?? defaultColor);
  const [profile, setProfile] = useState<number[]>(initial?.profile ?? [2, 2, 2, 2, 2, 2]);
  const [projection, setProjection] = useState(initial?.projection ?? 3);
  const [longevity, setLongevity] = useState(initial?.longevity ?? 3);
  const [pyramid, setPyramid] = useState({
    top: initial?.pyramid?.top.join(', ') ?? '',
    heart: initial?.pyramid?.heart.join(', ') ?? '',
    base: initial?.pyramid?.base.join(', ') ?? '',
  });
  const [source, setSource] = useState(initial?.pyramid_src ?? '');
  const [errors, setErrors] = useState<{ name?: string; house?: string }>({});
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [dbQuery, setDbQuery] = useState('');
  const [dbResults, setDbResults] = useState<{ id: string; name: string; house: string }[]>([]);
  const [dbBusy, setDbBusy] = useState(false);
  const summary = useRef<HTMLDivElement>(null);
  const allErrors = { ...errors, ...state.errors };
  useUnsavedChanges(dirty);

  useEffect(() => {
    if (state.errors || state.error) summary.current?.focus();
    if (state.saved) onSaved?.(state.saved.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const touch = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setDirty(true);
  };

  const check = (key: 'name' | 'house', value: string) =>
    setErrors((current) => ({ ...current, [key]: value.trim() ? undefined : key === 'name' ? L.errName : L.errHouse }));

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    const next = { name: name.trim() ? undefined : L.errName, house: house.trim() ? undefined : L.errHouse };
    setErrors(next);
    if (next.name || next.house) {
      event.preventDefault();
      setTimeout(() => summary.current?.focus(), 0);
    } else setDirty(false);
  };

  async function search() {
    const query = dbQuery.trim();
    if (!query) return;
    setDbBusy(true);
    setDbResults([]);
    try {
      const data = (await (await fetch(`${API}?q=${encodeURIComponent(query)}&limit=6`)).json()) as { results?: { id: string; name: string; house: string }[] };
      const hits = data.results ?? [];
      setDbResults(hits);
      if (!hits.length) pushToast({ message: L.dbNone, tone: 'warn' });
    } catch {
      pushToast({ message: L.dbError, tone: 'bad' });
    } finally {
      setDbBusy(false);
    }
  }

  async function pick(id: string) {
    try {
      const perfume = (await (await fetch(`${API}/${encodeURIComponent(id)}?format=detailed`)).json() as { perfume?: DbPerfume & { name: string; house: string } }).perfume;
      if (!perfume) throw new Error('x');
      setName(perfume.name);
      setHouse(perfume.house);
      setErrors({});
      const values = profileFromDb(perfume);
      if (values.some((value) => value > 0)) setProfile(values);
      if (perfume.projection && perfume.projection >= 1 && perfume.projection <= 5) setProjection(Math.round(perfume.projection));
      if (perfume.longevity && perfume.longevity >= 1 && perfume.longevity <= 5) setLongevity(Math.round(perfume.longevity));
      if (perfume.pyramid) {
        setPyramid({
          top: (perfume.pyramid.top ?? []).join(', '),
          heart: (perfume.pyramid.heart ?? []).join(', '),
          base: (perfume.pyramid.base ?? []).join(', '),
        });
        setSource('db');
      }
      setDbResults([]);
      pushToast({ message: L.dbFilled, tone: 'ok' });
      setDirty(true);
    } catch {
      pushToast({ message: L.dbError, tone: 'bad' });
    }
  }

  return (
    <form action={action} onSubmit={submit} noValidate className={onCancel ? undefined : 'max-w-[600px]'}>
      {onSaved && <input type="hidden" name="then" value="stay" />}
      <ErrorSummary ref={summary} title={state.error ?? L.summaryTitle} errors={allErrors} prefix="f-" />
      <input type="hidden" name="id" value={initial?.id ?? ''} />
      <input type="hidden" name="pyramid_src" value={source} />

      <Field label={L.dbSearch} htmlFor="dbq">
        <div className="flex gap-2">
          <Input
            id="dbq"
            type="text"
            value={dbQuery}
            onChange={(event) => setDbQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void search();
              }
            }}
            autoComplete="off"
          />
          <Button onClick={search} aria-busy={dbBusy} disabled={dbBusy}>{L.dbBtn}</Button>
        </div>
      </Field>
      {dbResults.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5" role="listbox">
          {dbResults.map((result) => (
            <button
              type="button"
              key={result.id}
              className={chipClass(false)}
              style={{ '--c': 'var(--amber)' } as CSSProperties}
              onClick={() => pick(result.id)}
            >
              {result.name} ({result.house})
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-x-4 md:grid-cols-2">
        <Field label={L.fName} htmlFor="f-name" error={allErrors.name}>
          <Input
            id="f-name"
            name="name"
            type="text"
            value={name}
            autoComplete="off"
            aria-invalid={Boolean(allErrors.name)}
            aria-describedby={describedBy('f-name', undefined, allErrors.name)}
            onChange={(event) => {
              touch(setName)(event.target.value);
              if (errors.name && event.target.value.trim()) setErrors((current) => ({ ...current, name: undefined }));
            }}
            onBlur={(event) => check('name', event.target.value)}
          />
        </Field>
        <Field label={L.fHouse} htmlFor="f-house" help={allErrors.house ? undefined : L.fHouseHelp} error={allErrors.house}>
          <Input
            id="f-house"
            name="house"
            type="text"
            value={house}
            autoComplete="off"
            aria-invalid={Boolean(allErrors.house)}
            aria-describedby={describedBy('f-house', !allErrors.house && L.fHouseHelp, allErrors.house)}
            onChange={(event) => {
              touch(setHouse)(event.target.value);
              if (errors.house && event.target.value.trim()) setErrors((current) => ({ ...current, house: undefined }));
            }}
            onBlur={(event) => check('house', event.target.value)}
          />
        </Field>
      </div>

      <label className="mb-2 flex items-center gap-3">
        <input
          id="tester"
          name="is_tester"
          type="checkbox"
          checked={tester}
          onChange={(event) => touch(setTester)(event.target.checked)}
          className="size-[18px] accent-[var(--blue)]"
        />
        <span>{L.fTester}</span>
      </label>

      <fieldset className="mb-4 border-0 p-0">
        <legend className="mb-1 block text-sm font-medium">{L.fColor}</legend>
        <div className="flex flex-wrap gap-2">
          {COLORS.map((value) => (
            <label key={value} className="relative">
              <input type="radio" name="color" value={value} checked={color === value} onChange={() => touch(setColor)(value)} className="peer sr-only" />
              <span
                className="block size-[26px] cursor-pointer rounded-full border-2 border-solid shadow-[0_0_0_1px_var(--line)] transition-shadow peer-checked:shadow-[0_0_0_2px_var(--blue)] peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent/45"
                style={{ '--c': value, background: value } as CSSProperties}
              />
              <span className="sr-only">{value}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className={fieldset}>
        <legend className={legend}>{L.fProfile}</legend>
        <p className="mt-0 text-xs text-muted">{L.fProfileHelp}</p>
        {axes.map((axis, index) => (
          <div key={axis} className="my-2 grid grid-cols-[96px_1fr_2ch] items-center gap-3">
            <label htmlFor={`p${index}`} className="font-normal">{axis[0].toUpperCase() + axis.slice(1)}</label>
            <input
              id={`p${index}`}
              name={`p${index}`}
              type="range"
              min={0}
              max={5}
              value={profile[index]}
              className="h-5 accent-[var(--blue)]"
              onChange={(event) => touch(setProfile)(profile.map((value, position) => (position === index ? +event.target.value : value)))}
            />
            <output>{profile[index]}</output>
          </div>
        ))}
        <div className="my-2 grid grid-cols-[96px_1fr_2ch] items-center gap-3">
          <label htmlFor="projection" className="font-normal">{L.fProjection}</label>
          <input
            id="projection"
            name="projection"
            type="range"
            min={1}
            max={5}
            value={projection}
            className="h-5 accent-[var(--blue)]"
            onChange={(event) => touch(setProjection)(+event.target.value)}
          />
          <output>{projection}</output>
        </div>
        <div className="my-2 grid grid-cols-[96px_1fr_2ch] items-center gap-3">
          <label htmlFor="longevity" className="font-normal">{L.fLongevity}</label>
          <input
            id="longevity"
            name="longevity"
            type="range"
            min={1}
            max={5}
            value={longevity}
            className="h-5 accent-[var(--blue)]"
            onChange={(event) => touch(setLongevity)(+event.target.value)}
          />
          <output>{longevity}</output>
        </div>
      </fieldset>

      <fieldset className={fieldset}>
        <legend className={legend}>{L.fNotes}</legend>
        <p className="mt-0 text-xs text-muted">{L.fNotesHelp}</p>
        {(
          [
            ['top', 'fTop'],
            ['heart', 'fHeart'],
            ['base', 'fBase'],
          ] as const
        ).map(([tier, label]) => (
          <Field key={tier} label={L[label]} htmlFor={`n-${tier}`} className="mb-3">
            <Input
              id={`n-${tier}`}
              name={tier}
              type="text"
              value={pyramid[tier]}
              autoComplete="off"
              onChange={(event) => {
                touch(setPyramid)({ ...pyramid, [tier]: event.target.value });
                if (!source) setSource('user');
              }}
            />
          </Field>
        ))}
      </fieldset>

      {leaving && (
        <div className="mb-4 rounded-card bg-danger/10 p-4" role="alertdialog" aria-label={L.unsaved}>
          <strong>{L.unsaved}</strong>
          <div className="mt-2 flex gap-2">
            {onCancel ? (
              <Button variant="danger" size="sm" onClick={onCancel}>
                {L.discard}
              </Button>
            ) : (
              <ButtonLink href="/app/collection" variant="danger" size="sm">
                {L.discard}
              </ButtonLink>
            )}
            <Button size="sm" onClick={() => setLeaving(false)}>
              {L.keepEditing}
            </Button>
          </div>
        </div>
      )}
      <Actions inDrawer={Boolean(onCancel)}>
        {dirty ? (
          <Button onClick={() => setLeaving(true)}>{L.cancel}</Button>
        ) : onCancel ? (
          <Button onClick={onCancel}>{L.cancel}</Button>
        ) : (
          <ButtonLink href="/app/collection">{L.cancel}</ButtonLink>
        )}
        <Button type="submit" variant="primary" aria-busy={pending}>
          {pending ? L.loading : L.savePerfume}
        </Button>
      </Actions>
    </form>
  );
}
