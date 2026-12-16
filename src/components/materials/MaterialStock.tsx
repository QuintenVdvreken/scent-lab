'use client';

import { makeFormat } from '@/lib/utils/format';
import type { Locale } from '@/lib/i18n/dict';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { addLot, deleteLot } from '@/app/actions/formulas';
import { num } from '@/lib/materials';
import { useToast } from '@/components/common/useToast';
import { Button, Card, Field, Input, table, td, th } from '@/components/ui';

export interface Lot {
  id: string;
  qty_g: number;
  lot_code: string | null;
  received_on: string | null;
  opened_on: string | null;
  expires_on: string | null;
}

const HIDE_SM = 'max-sm:hidden';

const sum = (lots: Lot[]) => lots.reduce((total, lot) => total + Number(lot.qty_g ?? 0), 0);
const shortDate = (date: string | null, locale: Locale) => (date ? makeFormat(locale).date(date) : '—');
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
  locale: string;
}) {
  const router = useRouter();
  const { flash, node } = useToast();
  const [values, setValues] = useState(emptyLot);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const localDate: Locale = locale === 'nl' ? 'nl' : 'en';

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

  return (
    <Card title={L.stockTitle} labelledBy="stock">
      <p className="mt-0 text-xs text-muted">{L.stockHelp}</p>
      <p className="mb-3">
        {L.stockTotal}: <strong>{Math.round(sum(lots) * 1000) / 1000} g</strong>
      </p>

      {lots.length ? (
        <div className="overflow-hidden rounded-card border border-line">
          <table className={table}>
            <thead>
              <tr>
                <th scope="col" className={th}>{L.stockQty}</th>
                <th scope="col" className={th}>{L.stockCode}</th>
                <th scope="col" className={`${th} ${HIDE_SM}`}>{L.stockReceived}</th>
                <th scope="col" className={`${th} ${HIDE_SM}`}>{L.stockOpened}</th>
                <th scope="col" className={`${th} ${HIDE_SM}`}>{L.stockExpires}</th>
                <th scope="col" className={th}><span className="sr-only">{L.stockDelete}</span></th>
              </tr>
            </thead>
            <tbody>
              {lots.map((lot) => (
                <tr key={lot.id}>
                  <td className={td}>{Math.round(Number(lot.qty_g) * 1000) / 1000} g</td>
                  <td className={td}>{lot.lot_code || <span className="text-muted">—</span>}</td>
                  <td className={`${td} ${HIDE_SM}`}>{shortDate(lot.received_on, localDate)}</td>
                  <td className={`${td} ${HIDE_SM}`}>{shortDate(lot.opened_on, localDate)}</td>
                  <td className={`${td} ${HIDE_SM}`}>{shortDate(lot.expires_on, localDate)}</td>
                  <td className={`${td} text-right`}>
                    <Button size="sm" variant="danger" onClick={() => remove(lot)}>
                      {L.del}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="m-0 text-muted">{L.stockEmpty}</p>
      )}

      <div className="mt-4 grid gap-x-4 md:grid-cols-2">
        <Field label={L.stockQty} htmlFor="lot-qty">
          <Input id="lot-qty" type="text" inputMode="decimal" value={values.qty_g} onChange={set('qty_g')} aria-invalid={Boolean(error)} />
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
      </div>

      {error && (
        <p className="mb-2 text-xs text-danger" role="alert">
          {error}
        </p>
      )}
      <Button variant="primary" onClick={add} aria-busy={busy}>
        {L.stockAdd}
      </Button>
      {node}
    </Card>
  );
}
