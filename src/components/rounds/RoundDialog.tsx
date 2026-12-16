'use client';

import { makeFormat } from '@/lib/utils/format';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, X } from 'lucide-react';
import { startRound } from '@/app/actions/rounds';
import { describeChange, suggestChanges, type Change, type RoundLine, type Tier } from '@/lib/rounds';
import { pushToast } from '@/components/ui/ToastProvider';
import { Button, Dialog, Input, Select, Segmented, chipClass, cx } from '@/components/ui';

type Action = 'more' | 'less' | 'remove' | 'add';

const STRIP_TONE: Record<'A' | 'B' | 'C', string> = {
  A: 'bg-[#e8e2d4] text-[#5b4a2a] dark:bg-[#3a352b] dark:text-[#e6d8b8]',
  B: 'bg-[#dfe7f3] text-[#294a7a] dark:bg-[#26324a] dark:text-[#b9cff2]',
  C: 'bg-[#efe0ea] text-[#7a2f5d] dark:bg-[#40283a] dark:text-[#f0bfdc]',
};

const sameChange = (a: Change | null, b: Change | null) => Boolean(a && b && JSON.stringify(a) === JSON.stringify(b));

function CustomChange({ lines, library, nl, onPick }: { lines: RoundLine[]; library: { id: string; name: string }[]; nl: boolean; onPick: (change: Change) => void }) {
  const [action, setAction] = useState<Action>('more');
  const [materialId, setMaterialId] = useState(lines[0]?.material_id ?? '');
  const [amount, setAmount] = useState('25');
  const choices = action === 'add' ? library.filter((m) => !lines.some((line) => line.material_id === m.id)) : lines.map((line) => ({ id: line.material_id, name: line.name }));
  const picked = choices.some((m) => m.id === materialId) ? materialId : (choices[0]?.id ?? '');
  const value = Number(amount.replace(',', '.'));

  const build = (): Change | null => {
    if (!picked) return null;
    if (action === 'remove') return { kind: 'remove', material_id: picked };
    if (!(value > 0)) return null;
    if (action === 'add') return { kind: 'add', material_id: picked, grams: value };
    return { kind: 'scale', material_id: picked, factor: action === 'more' ? 1 + value / 100 : Math.max(0.05, 1 - value / 100) };
  };
  const change = build();

  return (
    <div className="mt-2 grid gap-2.5 rounded-[14px] bg-fill/60 p-3">
      <Segmented<Action>
        value={action}
        label={nl ? 'Wat verander je' : 'What do you change'}
        onChange={(next) => {
          setAction(next);
          setAmount(next === 'add' ? '0.2' : '25');
        }}
        options={[
          { value: 'more', label: nl ? 'Meer' : 'More' },
          { value: 'less', label: nl ? 'Minder' : 'Less' },
          { value: 'remove', label: nl ? 'Weg' : 'Drop' },
          { value: 'add', label: nl ? 'Erbij' : 'Add' },
        ]}
      />
      <Select value={picked} onChange={(event) => setMaterialId(event.target.value)} aria-label={nl ? 'Grondstof' : 'Material'}>
        {choices.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </Select>
      {action !== 'remove' && (
        <label className="flex items-center gap-2 text-sm text-muted">
          <Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} className="w-24" aria-label={action === 'add' ? 'gram' : '%'} />
          {action === 'add' ? (nl ? 'gram in de formule' : 'grams in the formula') : '%'}
        </label>
      )}
      <Button size="sm" variant="secondary" disabled={!change} onClick={() => change && onPick(change)}>
        {nl ? 'Deze verandering' : 'Use this change'}
      </Button>
    </div>
  );
}

/** Het paneel om een proefronde te starten, vanuit The Lab. */
export default function RoundDialog({
  open,
  onClose,
  versionId,
  versionNumber,
  lines,
  library,
  beforeCreate,
  nl,
}: {
  open: boolean;
  onClose: () => void;
  versionId: string;
  versionNumber: number;
  lines: RoundLine[];
  library: { id: string; name: string }[];
  beforeCreate: () => Promise<boolean>;
  nl: boolean;
}) {
  const router = useRouter();
  const suggestions = useMemo(() => suggestChanges(lines), [lines]);
  const [picks, setPicks] = useState<(Change | null)[]>([null]);
  const [custom, setCustom] = useState<number | null>(null);
  const [size, setSize] = useState(2);
  const [busy, setBusy] = useState(false);

  /* Een verandering gaat altijd over een regel uit de formule of (bij "erbij") een grondstof uit je bibliotheek. */
  const nameOf = (id: string) => lines.find((line) => line.material_id === id)?.name ?? library.find((m) => m.id === id)!.name;
  const label = (change: Change) => describeChange(change, nameOf, nl);
  const ready = picks.filter(Boolean) as Change[];
  const valid = ready.length === picks.length && ready.length > 0 && !(ready.length === 2 && sameChange(ready[0], ready[1]));

  const setPick = (index: number, change: Change | null) => {
    setPicks((current) => current.map((item, i) => (i === index ? change : item)));
    setCustom(null);
  };

  /* De startknop staat uit zolang de keuze niet geldig is. */
  const start = async () => {
    setBusy(true);
    const saved = await beforeCreate().catch(() => false);
    if (!saved) {
      setBusy(false);
      pushToast({ message: nl ? 'Je formule kon niet eerst bewaard worden.' : 'Your formula could not be saved first.', tone: 'bad' });
      return;
    }
    const result = await startRound(versionId, ready, size, nl).catch(() => ({ ok: false as const, detail: 'network' }));
    setBusy(false);
    if (!result.ok) {
      pushToast({
        message: result.detail === 'empty' ? (nl ? 'Er staat nog niets op de weegschaal.' : 'There is nothing on the scale yet.') : nl ? 'De proefronde kon niet starten. Probeer opnieuw.' : 'The trial round could not start. Try again.',
        tone: 'bad',
      });
      return;
    }
    onClose();
    router.push(`/app/rounds/${result.id}`);
  };

  const fmt = (n: number) => makeFormat(nl ? 'nl' : 'en').num(n, 1);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={nl ? 'Proefronde' : 'Trial round'}
      description={
        nl
          ? `Zet versie ${versionNumber} naast een of twee varianten met elk één verandering. Je weegt van elk een klein proefje af en ruikt ze naast elkaar op strips. De beste wordt je volgende versie.`
          : `Put version ${versionNumber} next to one or two variants with one change each. You weigh a small sample of each and smell them side by side on blotters. The best becomes your next version.`
      }
      size="md"
      footer={
        <>
          <Button onClick={onClose}>{nl ? 'Annuleren' : 'Cancel'}</Button>
          <Button variant="primary" onClick={start} disabled={!valid || busy} aria-busy={busy}>
            {nl ? `Start met ${picks.length + 1} proefjes` : `Start with ${picks.length + 1} samples`}
          </Button>
        </>
      }
    >
      <ol className="m-0 grid list-none gap-3 p-0">
        <li className="card flex items-center gap-3 rounded-shell p-3">
          <span className={cx('grid h-12 w-8 shrink-0 place-items-center rounded-sm text-md font-semibold', STRIP_TONE.A)} aria-hidden="true">
            A
          </span>
          <span className="min-w-0">
            <strong className="block text-base text-ink">{nl ? `Versie ${versionNumber} zoals ze is` : `Version ${versionNumber} as it is`}</strong>
            <span className="text-sm text-muted">{nl ? 'Je vergelijkt alles hiermee.' : 'Everything is compared with this.'}</span>
          </span>
        </li>

        {picks.map((pick, index) => {
          const mod = index === 0 ? 'B' : 'C';
          const other = picks[index === 0 ? 1 : 0] ?? null;
          return (
            <li key={mod} className="card rounded-shell p-3">
              <div className="flex items-start gap-3">
                <span className={cx('grid h-12 w-8 shrink-0 place-items-center rounded-sm text-md font-semibold', STRIP_TONE[mod])} aria-hidden="true">
                  {mod}
                </span>
                <div className="min-w-0 flex-1">
                  {pick ? (
                    <>
                      <strong className="block text-base text-ink">{label(pick)}</strong>
                      <span className="text-sm text-muted">
                        {suggestions.find((s) => sameChange(s.change, pick))?.why[nl ? 'nl' : 'en'] ?? (nl ? 'Je eigen verandering.' : 'Your own change.')}
                      </span>
                    </>
                  ) : (
                    <>
                      <strong className="block text-base text-ink">{nl ? `Variant ${mod}: wat verander je?` : `Variant ${mod}: what do you change?`}</strong>
                      <span className="text-sm text-muted">{nl ? 'Eén verandering per variant, dan weet je wat het verschil maakt.' : 'One change per variant, so you know what made the difference.'}</span>
                    </>
                  )}
                </div>
                {pick ? (
                  <Button size="sm" variant="quiet" onClick={() => setPick(index, null)}>
                    {nl ? 'Wijzig' : 'Change'}
                  </Button>
                ) : index === 1 ? (
                  <button type="button" onClick={() => setPicks((current) => current.slice(0, 1))} className="grid size-7 place-items-center rounded-full text-muted hover:bg-fill hover:text-ink" aria-label={nl ? 'Variant C weghalen' : 'Remove variant C'}>
                    <X className="size-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              {!pick && (
                <div className="mt-3 flex flex-wrap gap-1.5 pl-11">
                  {suggestions
                    .filter((s) => !sameChange(s.change, other))
                    .slice(0, 6)
                    .map((s) => (
                      <button key={JSON.stringify(s.change)} type="button" className={chipClass(false)} title={s.why[nl ? 'nl' : 'en']} onClick={() => setPick(index, s.change)}>
                        {label(s.change)}
                      </button>
                    ))}
                  <button type="button" className={chipClass(custom === index)} aria-pressed={custom === index} onClick={() => setCustom(custom === index ? null : index)}>
                    {nl ? 'Zelf kiezen' : 'Choose yourself'}
                  </button>
                </div>
              )}
              {!pick && custom === index && (
                <div className="pl-11">
                  <CustomChange lines={lines} library={library} nl={nl} onPick={(change) => setPick(index, change)} />
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {picks.length < 2 && (
        <Button variant="quiet" className="mt-3" onClick={() => setPicks((current) => [...current, null])}>
          <Plus className="size-4" aria-hidden="true" />
          {nl ? 'Nog een variant (C)' : 'Another variant (C)'}
        </Button>
      )}

      <div className="mt-5 border-t border-line pt-4">
        <p className="m-0 mb-2 text-sm font-medium text-ink">{nl ? 'Hoeveel per proefje' : 'How much per sample'}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented<string>
            value={String(size)}
            label={nl ? 'Grootte van een proefje' : 'Sample size'}
            onChange={(value) => setSize(Number(value))}
            options={[1, 2, 5].map((g) => ({ value: String(g), label: `${g} g` }))}
          />
          <span className="text-sm text-muted">
            {nl
              ? `Alleen de grondstoffen, zonder alcohol. Samen ${fmt(size * (picks.length + 1))} g.`
              : `Only the materials, no alcohol. ${fmt(size * (picks.length + 1))} g in total.`}
          </span>
        </div>
      </div>
    </Dialog>
  );
}

export type { Tier };
