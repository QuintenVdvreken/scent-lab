'use client';

import { useRef, useState, type RefObject } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { prepareDilution } from '@/app/actions/materials';
import { DILUTION_PRESETS, planDilution } from '@/lib/stock/dilution';
import { num } from '@/lib/materials';
import { makeFormat } from '@/lib/utils/format';
import { fill, kText } from '@/lib/i18n/wp/k';
import { pushToast } from '@/components/ui/ToastProvider';
import { Button, Drawer, DrawerActions, Field, Input, Select, chipClass, describedBy } from '@/components/ui';

export interface DilutionRow {
  id: string;
  name: string;
  pct: number;
  solvent: string | null;
  /** Op voorraad in gram; null = niet bijgehouden. */
  stock: number | null;
}

export interface SolventOption {
  id: string;
  name: string;
  stock: number | null;
}

/** Waarmee het paneel opent. Zonder `pct` staat de cursor in het veld voor een eigen sterkte. */
export interface DilutionStart {
  pct: number | null;
  solvent?: string | null;
  /** Voorgestelde hoeveelheid, bv. van Lumen. */
  grams?: number;
  /** Bijmaken van een bestaande verdunning: de sterkte ligt vast. */
  more?: boolean;
}

export interface MakeDilutionProps {
  open: boolean;
  onClose: () => void;
  /** De pure grondstof. */
  root: { id: string; name: string; stock: number | null };
  dilutions: DilutionRow[];
  solvents: SolventOption[];
  defaultSolvent: string;
  start: DilutionStart;
  nl: boolean;
}

const OTHER = '__other';

/**
 * Eén paneel om een verdunning te maken, overal hetzelfde: sterkte, hoeveelheid, oplosmiddel en wat je weegt.
 * Bevestigen zet het flesje op voorraad; pure grondstof en oplosmiddel gaan eraf.
 */
export default function MakeDilution({ open, onClose, ...rest }: MakeDilutionProps) {
  const focus = useRef<HTMLElement>(null);
  const k = kText(rest.nl);
  const { root, start, nl } = rest;
  const title = start.more
    ? fill(k.kDilMoreTitle, { name: root.name, pct: makeFormat(nl ? 'nl' : 'en').pct(start.pct!) })
    : fill(k.kDilTitle, { name: root.name });
  return (
    <Drawer open={open} onClose={onClose} title={title} size="md" initialFocus={focus}>
      <DilutionForm {...rest} onClose={onClose} focus={focus} />
    </Drawer>
  );
}

function DilutionForm({
  root,
  dilutions,
  solvents,
  defaultSolvent,
  start,
  nl,
  onClose,
  focus,
}: Omit<MakeDilutionProps, 'open'> & { focus: RefObject<HTMLElement | null> }) {
  const router = useRouter();
  const k = kText(nl);
  const f = makeFormat(nl ? 'nl' : 'en');
  const g = (n: number) => f.g(n, { dp: 3 });

  const wanted = start.solvent || defaultSolvent;
  const [pctText, setPctText] = useState(start.pct == null ? '' : String(start.pct));
  const [totalText, setTotalText] = useState(String(start.grams ?? 10));
  const [solventId, setSolventId] = useState(() => {
    const name = wanted.toLowerCase();
    /* Een naam die je zelf niet bijhoudt blijft die naam: nooit stil een ander oplosmiddel nemen. */
    return (solvents.find((s) => s.name.toLowerCase() === name) ?? solvents.find((s) => s.name.toLowerCase().includes(name)))?.id ?? OTHER;
  });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const pct = num(pctText);
  const total = num(totalText);
  const plan = pct != null && total != null ? planDilution(total, pct) : null;
  const solvent = solvents.find((s) => s.id === solventId) ?? null;
  const solventLabel = solvent?.name ?? wanted;
  const shortPure = plan !== null && root.stock != null && root.stock < plan.pureG;
  const shortSolvent = plan !== null && solvent?.stock != null && solvent.stock < plan.solventG;
  /* Naar beneden afgerond op 0,1 g: wat je maakt past dan altijd in wat je hebt. */
  const makes = shortPure ? Math.floor((root.stock! / pct!) * 1000) / 10 : 0;
  const have = plan && dilutions.find((d) => Math.abs(d.pct - pct!) < 0.001 && (d.solvent ?? '').toLowerCase() === solventLabel.toLowerCase());

  const make = async () => {
    setBusy(true);
    setFailed(false);
    /* De knop staat uit zonder plan, en een plan bestaat alleen met een sterkte en een hoeveelheid. */
    const amount = total!;
    const result = await prepareDilution({
      materialId: root.id,
      pct: pct!,
      totalG: amount,
      solventId: solvent?.id ?? null,
      solventName: solventLabel,
    }).catch(() => ({ ok: false }) as const);
    setBusy(false);
    if (!result.ok) {
      setFailed(true);
      return;
    }
    const { id, name } = result;
    const shortages = [
      [result.shortPure, root.name] as const,
      [result.shortSolvent, solventLabel] as const,
    ].flatMap(([short, material]) => (short ? [fill(k.kDilShortNote, { g: g(short), name: material })] : []));
    pushToast({
      message: [fill(k.kDilDone, { g: g(amount), name }), shortages.length ? `${shortages.join('; ')}.` : ''].join(' ').trim(),
      tone: shortages.length ? 'warn' : 'ok',
      action: { label: k.kOpen, run: () => router.push(`/app/materials/edit/${id}`) },
    });
    onClose();
    router.refresh();
  };

  return (
    <>
      {!start.more && (
        <fieldset className="m-0 mb-4 border-0 p-0">
          <legend className="mb-1.5 p-0 text-sm font-medium">{k.kDilStrength}</legend>
          <div className="flex flex-wrap items-center gap-1.5">
            {DILUTION_PRESETS.map((preset) => (
              <button key={preset} type="button" className={chipClass(pct === preset)} aria-pressed={pct === preset} onClick={() => setPctText(String(preset))}>
                {f.pct(preset)}
              </button>
            ))}
            <span className="flex items-center gap-1.5">
              <span className="w-20">
              <Input
                ref={start.pct == null ? (focus as RefObject<HTMLInputElement | null>) : undefined}
                inputMode="decimal"
                value={pctText}
                onChange={(e) => setPctText(e.target.value)}
                aria-label={k.kDilOwnPct}
                className="tabular-nums"
              />
              </span>
              <span className="text-sm" aria-hidden="true">%</span>
            </span>
          </div>
        </fieldset>
      )}

      <div className="grid gap-x-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
        <Field label={k.kDilHowMuch} htmlFor="dil-total">
          <span className="flex items-center gap-1.5">
            <Input
              id="dil-total"
              inputMode="decimal"
              value={totalText}
              onChange={(e) => setTotalText(e.target.value)}
              aria-invalid={!(total != null && total > 0)}
              aria-describedby={describedBy('dil', false, !plan)}
              className="tabular-nums"
            />
            <span className="text-sm" aria-hidden="true">g</span>
          </span>
        </Field>
        <Field label={k.kDilSolvent} htmlFor="dil-solvent">
          <Select id="dil-solvent" value={solventId} onChange={(e) => setSolventId(e.target.value)}>
            {solvents.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value={OTHER}>{`${wanted} (${k.kNotTracked})`}</option>
          </Select>
        </Field>
      </div>

      {plan ? (
        <div className="rounded-card bg-fill/60 px-4 py-3">
          <p className="m-0 text-xs text-muted">{k.kDilWeigh}</p>
          <p className="m-0 mt-1 text-md leading-relaxed" data-testid="dilution-plan">
            <b className="tabular-nums">{g(plan.pureG)}</b> {root.name} + <b className="tabular-nums">{g(plan.solventG)}</b> {solventLabel}
          </p>
        </div>
      ) : (
        <p id="dil-e" className="m-0 text-sm text-danger" role="alert">
          {k.kDilInvalid}
        </p>
      )}

      {shortPure && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-warn">
          <span>{makes > 0 ? fill(k.kDilShortPure, { have: g(root.stock!), name: root.name, makes: g(makes) }) : fill(k.kDilNoPure, { name: root.name })}</span>
          {makes > 0 && (
            <Button size="sm" onClick={() => setTotalText(String(makes))}>
              {fill(k.kDilMakeLess, { makes: g(makes) })}
            </Button>
          )}
        </div>
      )}
      {shortSolvent && <p className="mt-3 mb-0 text-sm text-warn">{fill(k.kDilShortSolvent, { have: g(solvent!.stock!), name: solventLabel })}</p>}
      {have && !start.more && (
        <p className="mt-3 mb-0 text-sm text-muted">
          {have.stock != null ? fill(k.kDilHave, { have: g(have.stock) }) : k.kDilHaveUntracked}{' '}
          <Link href={`/app/materials/edit/${have.id}`} className="text-accent-ink">
            {k.kOpen}
          </Link>
        </p>
      )}
      <p className="mt-3 mb-0 text-xs text-muted">{k.kDilNote}</p>
      {failed && (
        <p role="alert" className="mt-3 mb-0 text-sm text-danger">
          {k.kDilFailed}
        </p>
      )}

      <DrawerActions>
        <Button
          ref={start.pct == null ? undefined : (focus as RefObject<HTMLButtonElement | null>)}
          variant="primary"
          onClick={() => void make()}
          disabled={!plan || busy}
          aria-busy={busy}
        >
          {k.kDilMade}
        </Button>
      </DrawerActions>
    </>
  );
}
