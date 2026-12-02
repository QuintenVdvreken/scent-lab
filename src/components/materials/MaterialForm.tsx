'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { saveMaterial, type MatState } from '@/app/actions/formulas';
import { lookupMaterial } from '@/app/actions/lookup';
import { isValidCas } from '@/lib/materials/starter';
import { SCENT_FAMILIES, scentLabel } from '@/lib/materials/families';
import type { Locale } from '@/lib/utils/i18n/dict';
import { allergensToText, ifraToText, num } from '@/lib/materials';
import type { MaterialRow } from '@/lib/types/materials';
import { useUnsavedChanges } from '@/lib/utils/hooks';
import { Button, ButtonLink, ErrorSummary, Field, Input, Notice, Select, Textarea, cx, fieldset, legend } from '@/components/ui';

type Values = Record<string, string | boolean>;

export default function MaterialForm({
  L,
  initial,
  parents,
  locale,
}: {
  L: Record<string, string>;
  initial: MaterialRow | null;
  parents: { id: string; name: string }[];
  locale: Locale;
}) {
  const [state, action, pending] = useActionState<MatState, FormData>(saveMaterial, {});
  const text = (value: unknown) => (value == null ? '' : String(value));

  const [values, setValues] = useState({
    name: text(initial?.name),
    inci: text(initial?.inci),
    cas: text(initial?.cas),
    supplier_name: text(initial?.supplier_name),
    price: text(initial?.price),
    pack_g: text(initial?.pack_g),
    density: text(initial?.density),
    family: initial?.family ? scentLabel(initial.family, locale) : '',
    note_position: text(initial?.note_position),
    strength: text(initial?.strength),
    tenacity_hours: text(initial?.tenacity_hours),
    odor_desc: text(initial?.odor_desc),
    ifra: ifraToText(initial?.ifra ?? null),
    allergens: allergensToText(initial?.allergens ?? null),
    is_solvent: initial?.is_solvent ?? false,
    dilution_pct: text(initial?.dilution_pct ?? 100),
    parent_id: text(initial?.parent_id),
    solvent: text(initial?.solvent),
    low_stock_g: text(initial?.low_stock_g),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [lookup, setLookup] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupMsg, setLookupMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const summary = useRef<HTMLDivElement>(null);

  const allErrors = { ...errors, ...state.errors };
  useUnsavedChanges(dirty);

  useEffect(() => {
    if (state.errors || state.error) summary.current?.focus();
  }, [state]);

  const set =
    (key: keyof typeof values) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const next = event.target.type === 'checkbox' ? (event.target as HTMLInputElement).checked : event.target.value;
      setValues((current) => ({ ...current, [key]: next }));
      setDirty(true);
      if (errors[key] && (event.target.value || event.target.type === 'checkbox')) {
        setErrors((current) => {
          const copy = { ...current };
          delete copy[key];
          return copy;
        });
      }
    };

  const checkNumber = (key: string, min = 0, max = 1e9) => (event: React.FocusEvent<HTMLInputElement>) => {
    const raw = event.target.value.trim();
    const value = num(raw);
    setErrors((current) => {
      const next = { ...current };
      if (raw && (value == null || value < min || value > max)) next[key] = L.errMatNum;
      else delete next[key];
      return next;
    });
  };

  /* CAS-nummers hebben een controlecijfer: een typefout valt zo meteen op. */
  const checkCas = (event: React.FocusEvent<HTMLInputElement>) => {
    const raw = event.target.value.trim();
    setErrors((current) => {
      const next = { ...current };
      if (raw && !isValidCas(raw)) next.cas = L.errCas;
      else delete next.cas;
      return next;
    });
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    const next: Record<string, string> = {};
    if (!values.name.trim()) next.name = L.errMatName;
    if (values.cas.trim() && !isValidCas(values.cas.trim())) next.cas = L.errCas;
    const merged = { ...errors, ...next };
    if (!next.cas) delete merged.cas;
    setErrors(merged);
    if (Object.keys(merged).length) {
      event.preventDefault();
      setTimeout(() => summary.current?.focus(), 0);
    } else setDirty(false);
  };

  /* Naam of CAS bij PubChem opzoeken: de identiteit hoef je niet over te typen. */
  const runLookup = async () => {
    if (!lookup.trim()) return;
    setLookupBusy(true);
    setLookupMsg(null);
    const result = await lookupMaterial(lookup);
    setLookupBusy(false);
    if (!result.ok) {
      setLookupMsg({ ok: false, text: L.lookupNone });
      return;
    }
    const next = { ...values };
    const filled: string[] = [];
    const casQuery = /^\d{2,7}-\d{2}-\d$/.test(lookup.trim());
    /* Bij een CAS-zoekopdracht nooit het nummer als naam invullen. */
    if (!next.name.trim() && !casQuery) {
      next.name = lookup.trim();
      filled.push(L.mName);
    }
    if (!next.cas.trim() && result.hit.cas) {
      next.cas = result.hit.cas;
      filled.push('CAS');
    }
    setValues(next);
    if (filled.length) setDirty(true);
    const info = [result.hit.iupac, result.hit.formula, result.hit.molWeight != null ? `MW ${result.hit.molWeight}` : null, result.hit.cas ? `CAS ${result.hit.cas}` : null]
      .filter(Boolean)
      .join(' · ');
    setLookupMsg({
      ok: true,
      text: `${filled.length ? L.lookupDone.replace('{what}', filled.join(', ')) : L.lookupNothing} ${info}`.trim(),
    });
  };

  const textField = (
    key: keyof typeof values,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
    help?: string,
    onBlur?: (event: React.FocusEvent<HTMLInputElement>) => void,
  ) => (
    <Field key={key} label={label} htmlFor={`m-${key}`} help={help} error={allErrors[key]}>
      <Input
        id={`m-${key}`}
        name={key}
        type="text"
        value={String(values[key])}
        onChange={set(key)}
        onBlur={onBlur}
        aria-invalid={Boolean(allErrors[key])}
        aria-describedby={`m-${key}-h m-${key}-e`}
        autoComplete="off"
        {...props}
      />
    </Field>
  );

  return (
    <form action={action} onSubmit={submit} noValidate className="max-w-[600px]">
      <ErrorSummary ref={summary} title={state.error ?? L.summaryTitle} errors={allErrors} prefix="m-" />
      <input type="hidden" name="id" value={initial?.id ?? ''} />

      <Field label={L.lookupTitle} htmlFor="m-lookup" help={L.lookupHelp}>
        <div className="flex gap-2">
          <Input
            id="m-lookup"
            type="text"
            value={lookup}
            placeholder={L.lookupPlaceholder}
            onChange={(event) => setLookup(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void runLookup();
              }
            }}
            autoComplete="off"
            className="flex-1"
          />
          <Button onClick={runLookup} aria-busy={lookupBusy} disabled={lookupBusy || !lookup.trim()}>
            {lookupBusy ? L.lookupBusy : L.lookupBtn}
          </Button>
        </div>
      </Field>
      {lookupMsg && (
        <Notice tone={lookupMsg.ok ? 'ok' : 'bad'} role="status">
          {lookupMsg.text}
        </Notice>
      )}

      <div className="grid gap-x-4 md:grid-cols-2">
        {textField('name', L.mName, {}, undefined, (event) =>
          setErrors((current) => {
            const next = { ...current };
            if (!event.target.value.trim()) next.name = L.errMatName;
            else delete next.name;
            return next;
          }),
        )}
        {textField('cas', L.mCas, {}, undefined, checkCas)}
        {textField('inci', L.mInci)}
        {textField('supplier_name', L.mSupplier)}
      </div>

      <fieldset className={fieldset}>
        <legend className={legend}>{L.mDilution}</legend>
        <div className="grid gap-x-4 md:grid-cols-2">
          {textField('dilution_pct', L.mDilution, { inputMode: 'decimal' }, L.mDilutionHelp, (event) => {
            const value = num(event.target.value);
            setErrors((current) => {
              const next = { ...current };
              if (!(value != null && value > 0 && value <= 100)) next.dilution_pct = L.errMatPct;
              else delete next.dilution_pct;
              return next;
            });
          })}
          <Field label={L.mParent} htmlFor="m-parent_id">
            <Select id="m-parent_id" name="parent_id" value={values.parent_id} onChange={set('parent_id')}>
              <option value="">{L.mNone}</option>
              {parents.map((parent) => (
                <option key={parent.id} value={parent.id}>
                  {parent.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {textField('solvent', L.mSolvent.replace(/^Dit is een /, '').replace(/^This is a /, ''))}
        <label className="mb-2 flex items-center gap-3">
          <input
            id="m-solv"
            name="is_solvent"
            type="checkbox"
            checked={values.is_solvent}
            onChange={set('is_solvent')}
            className="size-[18px] accent-[var(--blue)]"
          />
          <span>{L.mSolvent}</span>
        </label>
      </fieldset>

      <div className="grid gap-x-4 md:grid-cols-2">
        {textField('price', L.mPrice, { inputMode: 'decimal' }, undefined, checkNumber('price'))}
        {textField('pack_g', L.mPack, { inputMode: 'decimal' }, undefined, checkNumber('pack_g'))}
        {textField('density', L.mDensity, { inputMode: 'decimal' }, undefined, checkNumber('density', 0.01, 5))}
        {textField('tenacity_hours', L.mTenacity, { inputMode: 'decimal' }, undefined, checkNumber('tenacity_hours', 0, 1000))}
        {textField('low_stock_g', L.mLowStock, { inputMode: 'decimal' }, L.mLowStockHelp, checkNumber('low_stock_g'))}
      </div>

      <div className="grid gap-x-4 md:grid-cols-2">
        <Field label={L.mPos} htmlFor="m-note_position">
          <Select id="m-note_position" name="note_position" value={values.note_position} onChange={set('note_position')}>
            <option value="">{L.unknown}</option>
            <option value="top">{L.noteTop}</option>
            <option value="heart">{L.noteHeart}</option>
            <option value="base">{L.noteBase}</option>
          </Select>
        </Field>
        <Field label={L.mStrength} htmlFor="m-strength">
          <Select id="m-strength" name="strength" value={values.strength} onChange={set('strength')}>
            <option value="">{L.unknown}</option>
            {[1, 2, 3, 4].map((strength) => (
              <option key={strength} value={strength}>
                {L[`strength${strength}`]}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="grid gap-x-4 md:grid-cols-2">
        <Field label={L.mFamily} htmlFor="m-family" help={L.mFamilyHelp}>
          <Input id="m-family" name="family" type="text" list="scent-families" value={values.family} onChange={set('family')} autoComplete="off" aria-describedby="m-family-h" />
          <datalist id="scent-families">
            {SCENT_FAMILIES.map((family) => (
              <option key={family.key} value={locale === 'nl' ? family.nl : family.en} />
            ))}
          </datalist>
        </Field>
        {textField('odor_desc', L.mOdor)}
      </div>

      <Field label={L.mIfra} htmlFor="m-ifra" help={L.mIfraHelp}>
        <Textarea id="m-ifra" name="ifra" value={values.ifra} onChange={set('ifra')} rows={2} aria-describedby="m-ifra-h" />
      </Field>
      <Field label={L.mAllergens} htmlFor="m-allergens" help={L.mAllergensHelp}>
        <Textarea id="m-allergens" name="allergens" value={values.allergens} onChange={set('allergens')} rows={3} aria-describedby="m-allergens-h" />
      </Field>

      {dirty && !leaving && (
        <p className="text-[12px] text-muted" role="status">
          {L.unsaved}
        </p>
      )}
      {leaving && (
        <div className="mb-4 rounded-card bg-danger/10 p-4" role="alertdialog" aria-label={L.unsaved}>
          <strong>{L.unsaved}</strong>
          <div className="mt-2 flex gap-2">
            <ButtonLink href="/app/materials" variant="danger" size="sm">
              {L.discard}
            </ButtonLink>
            <Button size="sm" onClick={() => setLeaving(false)}>
              {L.keepEditing}
            </Button>
          </div>
        </div>
      )}

      <div className="flex gap-2">
        <Button type="submit" variant="primary" aria-busy={pending}>
          {pending ? L.loading : L.mSave}
        </Button>
        {dirty ? (
          <Button onClick={() => setLeaving(true)}>{L.cancel}</Button>
        ) : (
          <ButtonLink href="/app/materials">{L.cancel}</ButtonLink>
        )}
      </div>
    </form>
  );
}
