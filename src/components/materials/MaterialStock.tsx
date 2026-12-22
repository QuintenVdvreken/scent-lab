'use client';

import { makeFormat } from '@/lib/utils/format';
import type { Locale } from '@/lib/i18n/dict';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { addLot, deleteLot } from '@/app/actions/formulas';
import { fill, kText } from '@/lib/i18n/wp/k';
import { Plus, Trash2 } from 'lucide-react';
import { num } from '@/lib/materials';
import { useToast } from '@/components/common/useToast';
import { Button, Card, Drawer, DrawerActions, Field, Input, describedBy } from '@/components/ui';

export interface Lot {
  id: string;
  qty_g: number;
  lot_code: string | null;
  received_on: string | null;
  opened_on: string | null;
  expires_on: string | null;
}

const sum = (lots: Lot[]) => lots.reduce((total, lot) => total + Number(lot.qty_g ?? 0), 0);
const emptyLot = { qty_g: '', lot_code: '', received_on: '', opened_on: '', expires_on: '' };

export default function MaterialStock({
  materialId,
  lots,
  L,
  locale,
}: {
  materialId: string;
  lots: Lot[];
  L: Record<string, string>;
  locale: Locale;
}) {
  const router = useRouter();
  const { flash } = useToast();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(emptyLot);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const k = kText(locale === 'nl');
  const f = makeFormat(locale);

  const set = (key: keyof typeof values) => (event: React.ChangeEvent<HTMLInputElement>) => {
    setValues({ ...values, [key]: event.target.value });
    if (error) setError('');
  };

  const add = async () => {
    const quantity = num(values.qty_g);
    if (quantity == null || quantity <= 0) {
      setError(L.stockErr);
      return;
    }
    setError('');
    setBusy(true);
    const result = await addLot(materialId, {
      qty_g: quantity,
      lot_code: values.lot_code.trim(),
      received_on: values.received_on || null,
      opened_on: values.opened_on || null,
      expires_on: values.expires_on || null,
    });
    setBusy(false);
    if (!result.ok) {
      setError(L.stockErr);
      return;
    }
    setValues(emptyLot);
    setOpen(false);
    flash(L.stockAdded.replace('{n}', String(quantity)));
    router.refresh();
  };

  const remove = async (lot: Lot) => {
    if (!(await deleteLot(lot.id)).ok) {
      flash(L.errSave);
      return;
    }
    flash(L.deleted.replace('{name}', lot.lot_code || `${lot.qty_g} g`));
    router.refresh();
  };

  const total = f.g(Math.round(sum(lots) * 1000) / 1000, { dp: 3 });

  return (
    <>
      <Card title={L.stockTitle} labelledBy="stock" className="mb-0!">
        <div className="flex items-center justify-between gap-3">
          <p className="m-0 whitespace-nowrap text-xl font-semibold tracking-tight tabular-nums">{total}</p>
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus aria-hidden="true" />
            {k.kStockAdd}
          </Button>
        </div>
        {lots.length ? (
          <ul className="m-0 mt-3 list-none divide-y divide-line border-t border-line p-0">
            {lots.map((lot) => {
              const code = lot.lot_code || k.kStockNoCode;
              /* Onder de lotcode wat er nog over te weten is: ontvangen, open sinds, vervalt. */
              const dates = [
                lot.received_on && `${L.stockReceived} ${f.date(lot.received_on)}`,
                lot.opened_on && `${L.stockOpened} ${f.date(lot.opened_on)}`,
                lot.expires_on && fill(k.kStockExpires, { date: f.date(lot.expires_on) }),
              ].filter(Boolean);
              return (
                <li key={lot.id} className="flex min-h-11 items-center gap-2 py-1.5 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{code}</span>
                    {dates.length > 0 && <span className="block text-xs text-muted">{dates.join(' · ')}</span>}
                  </span>
                  <span className="shrink-0 text-muted tabular-nums">{f.g(Number(lot.qty_g), { dp: 3 })}</span>
                  <Button size="sm" variant="quiet" aria-label={`${L.stockDelete}: ${code}`} onClick={() => void remove(lot)} className="text-muted hover:text-danger">
                    <Trash2 aria-hidden="true" />
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="m-0 mt-2 text-sm text-muted">{L.stockEmpty}</p>
        )}
      </Card>

      <Drawer open={open} onClose={() => setOpen(false)} title={k.kStockAdd} size="sm">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <Field label={L.stockQty} htmlFor="lot-qty" error={error}>
            <Input id="lot-qty" type="text" inputMode="decimal" value={values.qty_g} onChange={set('qty_g')} aria-invalid={Boolean(error)} aria-describedby={describedBy('lot-qty', false, error)} />
          </Field>
          <Field label={L.stockCode} htmlFor="lot-code">
            <Input id="lot-code" type="text" value={values.lot_code} onChange={set('lot_code')} autoComplete="off" />
          </Field>
          <Field label={L.stockReceived} htmlFor="lot-rec">
            <Input id="lot-rec" type="date" value={values.received_on} onChange={set('received_on')} />
          </Field>
          <Field label={L.stockOpened} htmlFor="lot-open">
            <Input id="lot-open" type="date" value={values.opened_on} onChange={set('opened_on')} />
          </Field>
          <Field label={L.stockExpires} htmlFor="lot-exp">
            <Input id="lot-exp" type="date" value={values.expires_on} onChange={set('expires_on')} />
          </Field>
          <DrawerActions>
            <Button type="submit" variant="primary" disabled={busy} aria-busy={busy}>
              {L.stockAdd}
            </Button>
          </DrawerActions>
        </form>
      </Drawer>
    </>
  );
}
