'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileSpreadsheet, Upload, X } from 'lucide-react';
import { importMaterials, importAllergens } from '@/app/actions/formulas';
import {
  buildMaterialEntryFromCells,
  parseFlexibleTable,
  suggestColumnMapping,
  type CsvDelimiter,
  type CsvTargetField,
} from '@/lib/materials/csv';
import { Button, Field, Select, Textarea, cx } from '@/components/ui';
import { pushToast } from '@/components/ui/ToastProvider';

type Props = {
  L: Record<string, string>;
  locale?: 'nl' | 'en';
  kind: 'materials' | 'allergens';
  help?: string;
  prominent?: boolean;
};

const TARGET_FIELDS: { value: CsvTargetField; nl: string; en: string }[] = [
  { value: 'ignore', nl: 'Negeren', en: 'Ignore' },
  { value: 'name', nl: 'Naam *', en: 'Name *' },
  { value: 'cas', nl: 'CAS-nummer', en: 'CAS number' },
  { value: 'inci', nl: 'INCI-naam', en: 'INCI name' },
  { value: 'supplier_name', nl: 'Leverancier', en: 'Supplier' },
  { value: 'note_position', nl: 'Piramide (top/hart/basis)', en: 'Note tier (top/heart/base)' },
  { value: 'family', nl: 'Geurfamilie', en: 'Scent family' },
  { value: 'odor_desc', nl: 'Geuromschrijving / notities', en: 'Odour / notes' },
  { value: 'dilution_pct', nl: 'Verdunning (%)', en: 'Dilution (%)' },
  { value: 'solvent', nl: 'Oplosmiddel', en: 'Solvent' },
  { value: 'is_solvent', nl: 'Is oplosmiddel (ja/nee)', en: 'Is solvent (yes/no)' },
  { value: 'price', nl: 'Prijs (€)', en: 'Price' },
  { value: 'pack_g', nl: 'Verpakking (g)', en: 'Pack size (g)' },
  { value: 'stock_g', nl: 'Voorraad (g)', en: 'Stock (g)' },
  { value: 'lot_code', nl: 'Lotcode', en: 'Lot code' },
  { value: 'density', nl: 'Dichtheid (g/ml)', en: 'Density (g/ml)' },
  { value: 'strength', nl: 'Sterkte (1–4)', en: 'Strength (1–4)' },
  { value: 'tenacity_hours', nl: 'Houdbaarheid (uur)', en: 'Longevity (hours)' },
  { value: 'ifra_all', nl: 'IFRA-limiet (%)', en: 'IFRA limit (%)' },
  { value: 'allergens', nl: 'Allergenen', en: 'Allergens' },
];

function delimLabel(d: CsvDelimiter, nl: boolean): string {
  if (d === ';') return nl ? 'puntkomma (;)' : 'semicolon (;)';
  if (d === '\t') return nl ? 'tab (Excel/Sheets)' : 'tab (Excel/Sheets)';
  if (d === '|') return nl ? 'verticale streep (|)' : 'pipe (|)';
  return nl ? 'komma (,)' : 'comma (,)';
}

export default function CsvImport({ L, locale = 'nl', kind, help, prominent }: Props) {
  const nl = locale === 'nl';
  const router = useRouter();
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [mapping, setMapping] = useState<CsvTargetField[]>([]);
  const file = useRef<HTMLInputElement>(null);

  const table = useMemo(() => {
    if (kind !== 'materials' || !text.trim()) return null;
    return parseFlexibleTable(text);
  }, [kind, text]);

  const headerSig = table ? `${table.delimiter}:${table.headers.join('\u0001')}` : '';

  useEffect(() => {
    if (!table || !table.headers.length) {
      setMapping([]);
      return;
    }
    setMapping(suggestColumnMapping(table.headers, table.rows));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headerSig]);

  const previewEntries = useMemo(() => {
    if (!table || !table.rows.length || mapping.length !== table.headers.length) return [];
    return table.rows
      .slice(0, 3)
      .map((cells) => buildMaterialEntryFromCells(cells, table.headers, mapping))
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [table, mapping]);

  const hasNameMapping = mapping.includes('name');
  const validCount = useMemo(() => {
    if (!table || !table.rows.length || !hasNameMapping || mapping.length !== table.headers.length) return 0;
    const nameIndices = mapping.flatMap((m, i) => (m === 'name' ? [i] : []));
    return table.rows.filter((cells) => nameIndices.some((i) => (cells[i] ?? '').trim().length > 0)).length;
  }, [table, mapping, hasNameMapping]);

  const pickFile = async (selected?: File) => {
    if (!selected) return;
    setFileName(selected.name);
    setText(await selected.text());
  };

  const reset = () => {
    setText('');
    setFileName(null);
    setMapping([]);
    if (file.current) file.current.value = '';
  };

  const run = async () => {
    setBusy(true);
    try {
      if (kind === 'allergens') {
        const result = await importAllergens(text);
        if ('error' in result) {
          pushToast({ message: L.csvBad, tone: 'bad' });
          return;
        }
        pushToast({ tone: 'ok', message: L.allergenDone.replace('{n}', String(result.n)) });
        reset();
        router.refresh();
        return;
      }

      const result = await importMaterials(text, {
        mapping: mapping.length === table?.headers.length ? mapping : undefined,
        skipDuplicates,
      });
      if ('error' in result) {
        pushToast({ message: L.csvBad, tone: 'bad' });
        return;
      }

      const parts = [L.csvDone.replace('{n}', String(result.n)).replace('{s}', String(result.s))];
      if (result.ifraMatched > 0) {
        parts.push(nl ? `${result.ifraMatched} met IFRA aangevuld` : `${result.ifraMatched} enriched with IFRA`);
      }
      if (result.lots > 0) {
        parts.push(nl ? `${result.lots} voorraadloten` : `${result.lots} stock lots`);
      }
      pushToast({ tone: 'ok', message: parts.join(' · ') });
      reset();
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  if (kind === 'allergens') {
    return (
      <details className="rounded-card border border-line bg-surface p-4 backdrop-blur-xl">
        <summary className="font-semibold">{L.csvImport}</summary>
        {help && <p className="mt-1.5 text-[12px] text-muted">{help}</p>}
        <Field label={<span className="sr-only">{L.csvPaste}</span>} htmlFor={`csv-${kind}`}>
          <Textarea
            id={`csv-${kind}`}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={L.csvPaste}
            spellCheck={false}
            mono
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          <input
            ref={file}
            type="file"
            accept=".csv,.tsv,text/csv,text/tab-separated-values,text/plain"
            className="sr-only"
            aria-label={L.csvFile}
            onChange={(event) => pickFile(event.target.files?.[0])}
          />
          <Button onClick={() => file.current?.click()}>{L.csvFile}</Button>
          <Button variant="primary" onClick={run} aria-busy={busy} disabled={!text.trim()}>
            {L.csvRun}
          </Button>
        </div>
      </details>
    );
  }

  const content = (
    <div className="space-y-4">
      <p className="m-0 text-[13px] text-muted">{help ?? L.csvFlexHelp}</p>

      <input
        ref={file}
        type="file"
        accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
        className="sr-only"
        aria-label={L.csvFile}
        onChange={(event) => pickFile(event.target.files?.[0])}
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setDragOver(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) await pickFile(dropped);
        }}
        className={cx(
          'flex flex-wrap items-center justify-between gap-3 rounded-control border border-dashed px-4 py-3.5 transition-colors',
          dragOver ? 'border-accent bg-tint' : 'border-line bg-fill/40',
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-control bg-solid text-muted shadow-soft">
            <FileSpreadsheet className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <strong className="block truncate text-[13px]">
              {fileName ?? L.csvDropPrompt}
            </strong>
            <span className="block text-[12px] text-muted">
              {L.csvFormatsHint}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" onClick={() => file.current?.click()}>
            <Upload className="size-3.5" aria-hidden="true" />
            {L.csvFile}
          </Button>
          {text.trim() && (
            <Button type="button" size="sm" variant="quiet" onClick={reset} aria-label={L.cancel}>
              <X className="size-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {!text.trim() ? (
        <Field label={<span className="sr-only">{L.csvPaste}</span>} htmlFor="csv-materials">
          <Textarea
            id="csv-materials"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={L.csvFlexPaste}
            spellCheck={false}
            mono
            className="min-h-[84px] text-[12px]"
          />
        </Field>
      ) : table && table.headers.length > 0 && table.rows.length > 0 ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted">
            <span>
              <strong className="text-ink">{table.rows.length}</strong> {nl ? 'rijen herkend' : 'rows detected'} ·{' '}
              {nl ? 'scheidingsteken' : 'delimiter'}: <strong className="text-ink">{delimLabel(table.delimiter, nl)}</strong>
            </span>
            {!hasNameMapping && (
              <span className="font-medium text-danger">
                {nl ? 'Wijs minstens één kolom toe aan Naam *' : 'Map at least one column to Name *'}
              </span>
            )}
          </div>

          <div className="rounded-control border border-line bg-fill/30 p-3">
            <div className="mb-2 text-[12px] font-semibold text-ink">
              {nl ? 'Kolommen koppelen (automatisch herkend)' : 'Column mapping (auto-detected)'}
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {table.headers.map((header, idx) => {
                const sample = table.rows.slice(0, 5).map((r) => r[idx]).find((v) => v && v.trim()) ?? '';
                const current = mapping[idx] ?? 'ignore';
                return (
                  <div key={`${header}-${idx}`} className="rounded-control border border-line bg-solid p-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[12px] font-semibold text-ink" title={header}>
                        {header}
                      </span>
                      {sample && (
                        <span className="max-w-[120px] truncate text-[11px] text-muted" title={sample}>
                          {sample}
                        </span>
                      )}
                    </div>
                    <Select
                      aria-label={`${header}`}
                      value={current}
                      onChange={(e) => {
                        const val = e.target.value as CsvTargetField;
                        setMapping((prev) => prev.map((item, i) => (i === idx ? val : item)));
                      }}
                      className="mt-1.5 h-8 text-[12px]"
                    >
                      {TARGET_FIELDS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {nl ? opt.nl : opt.en}
                        </option>
                      ))}
                    </Select>
                  </div>
                );
              })}
            </div>
          </div>

          {previewEntries.length > 0 && (
            <div className="overflow-x-auto rounded-control border border-line bg-solid">
              <table className="w-full border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="px-2.5 py-1.5 font-medium">{L.mName}</th>
                    <th className="px-2.5 py-1.5 font-medium">CAS</th>
                    <th className="px-2.5 py-1.5 font-medium">{L.mPos}</th>
                    <th className="px-2.5 py-1.5 font-medium">{L.mDilution}</th>
                    <th className="px-2.5 py-1.5 font-medium">{L.mPrice}</th>
                    <th className="px-2.5 py-1.5 font-medium">{L.colStock}</th>
                  </tr>
                </thead>
                <tbody>
                  {previewEntries.map((entry, idx) => (
                    <tr key={idx} className="border-b border-line/60 last:border-0">
                      <td className="px-2.5 py-1.5 font-medium text-ink">{entry.material.name}</td>
                      <td className="px-2.5 py-1.5 font-mono text-muted">{entry.material.cas ?? '—'}</td>
                      <td className="px-2.5 py-1.5 text-muted">{entry.material.note_position ?? '—'}</td>
                      <td className="px-2.5 py-1.5 font-mono text-muted">
                        {entry.material.dilution_pct}%{entry.material.solvent ? ` · ${entry.material.solvent}` : ''}
                      </td>
                      <td className="px-2.5 py-1.5 font-mono text-muted">
                        {entry.material.price != null ? entry.material.price : '—'}
                      </td>
                      <td className="px-2.5 py-1.5 font-mono text-muted">
                        {entry.stockG != null ? `${entry.stockG} g` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 text-[13px] text-muted">
              <input
                type="checkbox"
                checked={skipDuplicates}
                onChange={(e) => setSkipDuplicates(e.target.checked)}
                className="size-4 accent-[var(--blue)]"
              />
              <span>{nl ? 'Bestaande grondstoffen (zelfde CAS of naam) overslaan' : 'Skip existing materials (same CAS or name)'}</span>
            </label>
            <Button
              variant="primary"
              onClick={run}
              aria-busy={busy}
              disabled={!hasNameMapping || validCount === 0 || busy}
            >
              {busy
                ? L.loading
                : nl
                  ? `${validCount} grondstoffen importeren`
                  : `Import ${validCount} materials`}
            </Button>
          </div>
        </div>
      ) : (
        <p className="m-0 text-[13px] text-danger">{L.csvBad}</p>
      )}
    </div>
  );

  if (prominent) {
    return (
      <section className="rounded-shell border border-line bg-surface p-6 backdrop-blur-xl" aria-labelledby="csv-import-h">
        <h2 id="csv-import-h" className="mb-1.5 text-base font-semibold">
          {L.csvImport}
        </h2>
        {content}
      </section>
    );
  }

  return (
    <details className="rounded-card border border-line bg-surface p-4 backdrop-blur-xl">
      <summary className="cursor-pointer font-semibold">{L.csvImport}</summary>
      <div className="mt-3">{content}</div>
    </details>
  );
}
