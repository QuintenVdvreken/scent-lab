'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, FileSpreadsheet, Upload, X } from 'lucide-react';
import {
  importMaterials,
  importAllergens,
  previewCsvIfra,
  type CsvIfraPreviewItem,
} from '@/app/actions/formulas';
import {
  buildMaterialEntryFromCells,
  parseFlexibleTable,
  suggestColumnMapping,
  type CsvDelimiter,
  type CsvTargetField,
  type ParsedMaterialEntry,
} from '@/lib/materials/csv';
import { scentLabel } from '@/lib/materials/families';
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
  { value: 'material_type', nl: 'Type (olie / aroma / hars)', en: 'Type (oil / aroma / resin)' },
  { value: 'supplier_name', nl: 'Leverancier / set', en: 'Supplier / kit' },
  { value: 'note_position', nl: 'Piramide (top/hart/basis)', en: 'Note tier (top/heart/base)' },
  { value: 'family', nl: 'Geurfamilie', en: 'Scent family' },
  { value: 'odor_desc', nl: 'Geuromschrijving / notities', en: 'Odour / notes' },
  { value: 'dilution_pct', nl: 'Verdunning (%)', en: 'Dilution (%)' },
  { value: 'solvent', nl: 'Oplosmiddel', en: 'Solvent' },
  { value: 'is_solvent', nl: 'Is oplosmiddel (ja/nee)', en: 'Is solvent (yes/no)' },
  { value: 'price', nl: 'Prijs (€)', en: 'Price' },
  { value: 'pack_g', nl: 'Verpakking (g)', en: 'Pack size (g)' },
  { value: 'stock_g', nl: 'Voorraad / hoeveelheid', en: 'Stock / quantity' },
  { value: 'unit', nl: 'Eenheid (g / ml / kg)', en: 'Unit (g / ml / kg)' },
  { value: 'lot_code', nl: 'Lotcode', en: 'Lot code' },
  { value: 'density', nl: 'Dichtheid (g/ml)', en: 'Density (g/ml)' },
  { value: 'strength', nl: 'Sterkte (1–4)', en: 'Strength (1–4)' },
  { value: 'tenacity_hours', nl: 'Houdbaarheid (uur)', en: 'Longevity (hours)' },
  { value: 'ifra_all', nl: 'IFRA-limiet (%)', en: 'IFRA limit (%)' },
  { value: 'allergens', nl: 'Allergenen', en: 'Allergens' },
];

const INITIAL_PREVIEW_ROWS = 8;

function delimLabel(d: CsvDelimiter, nl: boolean): string {
  if (d === ';') return nl ? 'puntkomma (;)' : 'semicolon (;)';
  if (d === '\t') return 'tab (Excel/Sheets)';
  if (d === '|') return nl ? 'verticale streep (|)' : 'pipe (|)';
  return nl ? 'komma (,)' : 'comma (,)';
}

function tierLabel(pos: string | null, nl: boolean): string {
  if (pos === 'top') return nl ? 'Top' : 'Top';
  if (pos === 'heart') return nl ? 'Hart' : 'Heart';
  if (pos === 'base') return nl ? 'Basis' : 'Base';
  return '—';
}

function formatNum(v: number, nl: boolean): string {
  return v.toLocaleString(nl ? 'nl-BE' : 'en-GB', { maximumFractionDigits: 2 });
}

function renderIfraCell(
  entry: ParsedMaterialEntry,
  ifraInfo: CsvIfraPreviewItem | undefined,
  autoEnrich: boolean,
  nl: boolean,
  loading: boolean,
) {
  const csvCat4 = entry.material.ifra?.['4'];
  if (csvCat4 != null) {
    return <span className="font-mono text-ink">{formatNum(csvCat4, nl)}%</span>;
  }
  if (!autoEnrich) {
    return <span className="text-muted">—</span>;
  }
  if (loading && !ifraInfo) {
    return <span className="text-[11px] text-muted">…</span>;
  }
  if (ifraInfo?.status === 'restricted' && ifraInfo.cat4 != null) {
    return (
      <span className="font-mono font-medium text-ink" title={`IFRA ${ifraInfo.amendment ?? '51'}`}>
        {formatNum(ifraInfo.cat4, nl)}%
      </span>
    );
  }
  if (ifraInfo?.status === 'no_limit') {
    return (
      <span className="text-success" title={nl ? 'Geen IFRA 51-restrictie voor deze enkele stof' : 'No IFRA 51 restriction for this single chemical'}>
        {nl ? 'Geen limiet' : 'No limit'}
      </span>
    );
  }
  if (ifraInfo?.status === 'check_fcr' || entry.warnings.includes('fcr_check_ifra')) {
    return (
      <span
        className="text-[#B25E00]"
        title={nl ? 'FCR/FCF is bergapteen-arm; controleer het leverancierscertificaat (niet blind 0,4%)' : 'FCR/FCF is bergapten-reduced; verify supplier IFRA certificate'}
      >
        {nl ? 'FCR · check PDF' : 'FCR · check cert'}
      </span>
    );
  }
  if (ifraInfo?.status === 'check_schiff' || entry.warnings.includes('schiff_check_ifra')) {
    return (
      <span
        className="text-[#B25E00]"
        title={nl ? 'Schiff-base bevat IFRA-beperkte bestanddelen (bv. hydroxycitronellal); upload SDS/IFRA' : 'Schiff base carries IFRA-restricted constituents; upload SDS/IFRA'}
      >
        {nl ? 'Check certificaat' : 'Check cert'}
      </span>
    );
  }
  if (ifraInfo?.status === 'check_natural' || entry.warnings.includes('natural_check_ifra')) {
    return (
      <span
        className="text-[#B25E00]"
        title={nl ? 'Natuurlijk extract bevat eigen allergenen/IFRA-stoffen; upload leveranciers-IFRA' : 'Natural oil/extract contains restricted constituents; check supplier IFRA'}
      >
        {nl ? 'Check certificaat' : 'Check cert'}
      </span>
    );
  }
  return (
    <span
      className="text-[#B25E00]"
      title={nl ? 'Niet gevonden in databank — upload SDS/IFRA of vul CAS aan' : 'Not matched in catalog — upload SDS/IFRA or add CAS'}
    >
      {nl ? 'Onbekend' : 'Unknown'}
    </span>
  );
}

export default function CsvImport({ L, locale = 'nl', kind, help, prominent }: Props) {
  const nl = locale === 'nl';
  const router = useRouter();
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [autoEnrich, setAutoEnrich] = useState(true);
  const [showAllRows, setShowAllRows] = useState(false);
  const [mapping, setMapping] = useState<CsvTargetField[]>([]);
  const [ifraPreview, setIfraPreview] = useState<CsvIfraPreviewItem[]>([]);
  const [ifraLoading, setIfraLoading] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const table = useMemo(() => {
    if (kind !== 'materials' || !text.trim()) return null;
    return parseFlexibleTable(text);
  }, [kind, text]);

  const headerSig = table ? `${table.delimiter}:${table.headers.join('\u0001')}` : '';

  useEffect(() => {
    if (!table || !table.headers.length) {
      setMapping([]);
      setIfraPreview([]);
      setShowAllRows(false);
      return;
    }
    setMapping(suggestColumnMapping(table.headers, table.rows));
    setShowAllRows(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headerSig]);

  const hasNameMapping = mapping.includes('name');

  const allEntries = useMemo(() => {
    if (!table || !table.rows.length || !hasNameMapping || mapping.length !== table.headers.length) return [];
    return table.rows
      .map((cells) => buildMaterialEntryFromCells(cells, table.headers, mapping, { autoEnrich }))
      .filter((entry): entry is ParsedMaterialEntry => entry !== null);
  }, [table, mapping, hasNameMapping, autoEnrich]);

  const ifraSig = useMemo(() => {
    if (!autoEnrich || !allEntries.length) return '';
    return allEntries
      .slice(0, 250)
      .map((e) => `${e.material.name}|${e.material.cas ?? ''}|${e.materialType ?? ''}|${e.material.ifra?.['4'] ?? ''}`)
      .join('\n');
  }, [allEntries, autoEnrich]);

  useEffect(() => {
    if (!ifraSig) {
      setIfraPreview([]);
      setIfraLoading(false);
      return;
    }
    let cancelled = false;
    setIfraLoading(true);
    const payload = allEntries.slice(0, 250).map((e) => ({
      name: e.material.name,
      cas: e.material.cas,
      isSolvent: e.material.is_solvent,
      materialType: e.materialType,
      cat4Override: e.material.ifra?.['4'] ?? null,
    }));
    previewCsvIfra(payload)
      .then((res) => {
        if (!cancelled) setIfraPreview(res);
      })
      .catch(() => {
        if (!cancelled) setIfraPreview([]);
      })
      .finally(() => {
        if (!cancelled) setIfraLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ifraSig]);

  const stats = useMemo(() => {
    const matched = allEntries.filter((e) => e.catalogMatched).length;
    const mlConverted = allEntries.filter((e) => e.stockEstimated).length;
    const mlFallback = allEntries.filter((e) => e.warnings.includes('ml_default_density')).length;
    const unmatched = allEntries.filter((e) => e.warnings.includes('unmatched')).length;
    const needsIfraCert = ifraPreview.length
      ? ifraPreview.filter((i) => i.status === 'check_fcr' || i.status === 'check_natural' || i.status === 'check_schiff' || i.status === 'unknown').length
      : allEntries.filter((e) =>
          e.warnings.includes('fcr_check_ifra') ||
          e.warnings.includes('natural_check_ifra') ||
          e.warnings.includes('schiff_check_ifra') ||
          e.warnings.includes('unmatched'),
        ).length;
    const ifraLimits = ifraPreview.filter((i) => i.status === 'restricted').length;
    return { matched, mlConverted, mlFallback, unmatched, needsIfraCert, ifraLimits };
  }, [allEntries, ifraPreview]);

  const visibleEntries = showAllRows ? allEntries : allEntries.slice(0, INITIAL_PREVIEW_ROWS);
  const validCount = allEntries.length;

  const pickFile = async (selected?: File) => {
    if (!selected) return;
    setFileName(selected.name);
    setText(await selected.text());
  };

  const reset = () => {
    setText('');
    setFileName(null);
    setMapping([]);
    setIfraPreview([]);
    setShowAllRows(false);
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
        autoEnrich,
      });
      if ('error' in result) {
        pushToast({ message: L.csvBad, tone: 'bad' });
        return;
      }

      const parts = [L.csvDone.replace('{n}', String(result.n)).replace('{s}', String(result.s))];
      if (result.catalogMatched > 0) {
        parts.push(nl ? `${result.catalogMatched} automatisch aangevuld` : `${result.catalogMatched} auto-enriched`);
      }
      if (result.ifraMatched > 0) {
        parts.push(nl ? `${result.ifraMatched} met IFRA-limiet` : `${result.ifraMatched} with IFRA limits`);
      }
      if (result.lots > 0) {
        parts.push(nl ? `${result.lots} voorraadloten` : `${result.lots} stock lots`);
      }
      if (result.needsReview > 0) {
        parts.push(nl ? `${result.needsReview} IFRA nog na te kijken` : `${result.needsReview} need IFRA check`);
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
                      aria-label={header}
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

          {allEntries.length > 0 && (
            <div className="space-y-2.5">
              {autoEnrich && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-control border border-line bg-solid/80 px-3.5 py-2.5 text-[12px]">
                  <span className="inline-flex items-center gap-1.5 text-ink">
                    <CheckCircle2 className="size-3.5 text-success" aria-hidden="true" />
                    <strong>{stats.matched}/{allEntries.length}</strong>{' '}
                    {nl ? 'herkend in parfumdatabank' : 'matched in catalog'}
                  </span>
                  {stats.ifraLimits > 0 && (
                    <span className="text-muted">
                      <strong className="text-ink">{stats.ifraLimits}</strong>{' '}
                      {nl ? 'IFRA 51-limieten gevonden' : 'IFRA 51 limits matched'}
                    </span>
                  )}
                  {stats.mlConverted > 0 && (
                    <span className="text-muted">
                      <strong className="text-ink">{stats.mlConverted}×</strong>{' '}
                      {nl ? 'ml → g omgerekend via dichtheid' : 'ml → g converted via density'}
                      {stats.mlFallback > 0
                        ? nl
                          ? ` (${stats.mlFallback} geschat op 0,90 g/ml)`
                          : ` (${stats.mlFallback} est. at 0.90 g/ml)`
                        : ''}
                    </span>
                  )}
                  {stats.needsIfraCert > 0 && (
                    <span className="inline-flex items-center gap-1 text-[#B25E00]">
                      <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                      <strong>{stats.needsIfraCert}</strong>{' '}
                      {nl ? 'IFRA-certificaat nog na te kijken' : 'need IFRA certificate check'}
                    </span>
                  )}
                </div>
              )}

              <div className="overflow-x-auto rounded-control border border-line bg-solid">
                <table className="w-full border-collapse text-left text-[12px]">
                  <thead>
                    <tr className="border-b border-line text-muted">
                      <th className="px-2.5 py-2 font-medium">{L.mName}</th>
                      <th className="px-2.5 py-2 font-medium">CAS</th>
                      <th className="px-2.5 py-2 font-medium">{nl ? 'Piramide · Familie' : 'Tier · Family'}</th>
                      <th className="px-2.5 py-2 font-medium">{L.mDilution}</th>
                      <th className="px-2.5 py-2 font-medium">{L.colStock}</th>
                      <th className="px-2.5 py-2 font-medium">IFRA Cat. 4</th>
                      <th className="px-2.5 py-2 font-medium">{nl ? 'EU-allergeen' : 'EU allergen'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleEntries.map((entry, idx) => {
                      const fam = entry.material.family ? scentLabel(entry.material.family, locale) : null;
                      const ifraInfo = ifraPreview[idx];
                      const allergenCount = entry.material.allergens?.length ?? 0;
                      const isUnmatched = entry.warnings.includes('unmatched');
                      return (
                        <tr key={`${entry.material.name}-${idx}`} className="border-b border-line/60 last:border-0">
                          <td className="px-2.5 py-2">
                            <div className="flex items-center gap-1.5 font-medium text-ink">
                              <span>{entry.material.name}</span>
                              {autoEnrich && isUnmatched && (
                                <span
                                  className="text-[11px] font-normal text-[#B25E00]"
                                  title={nl ? 'Niet automatisch gevonden — specialty of eigen mengsel' : 'Not found in catalog — specialty or custom blend'}
                                >
                                  ({nl ? 'handmatig aanvullen' : 'manual'})
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2 font-mono text-muted">
                            {entry.material.cas ?? '—'}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2 text-muted">
                            {entry.material.note_position || fam
                              ? [entry.material.note_position ? tierLabel(entry.material.note_position, nl) : null, fam].filter(Boolean).join(' · ')
                              : '—'}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2 font-mono text-muted">
                            {entry.material.dilution_pct}%{entry.material.solvent ? ` · ${entry.material.solvent}` : ''}
                          </td>
                          <td
                            className="whitespace-nowrap px-2.5 py-2 font-mono text-muted"
                            title={
                              entry.stockEstimated
                                ? nl
                                  ? `Omgerekend met dichtheid ${entry.material.density ?? 0.9} g/ml${entry.material.density == null ? ' (schatting)' : ''}`
                                  : `Converted using density ${entry.material.density ?? 0.9} g/ml${entry.material.density == null ? ' (estimate)' : ''}`
                                : undefined
                            }
                          >
                            {entry.stockG != null ? (
                              entry.stockEstimated && entry.rawQty != null && entry.rawUnit ? (
                                <span>
                                  {formatNum(entry.rawQty, nl)} {entry.rawUnit} →{' '}
                                  <span className="text-ink">~{formatNum(entry.stockG, nl)} g</span>
                                </span>
                              ) : (
                                <span className="text-ink">{formatNum(entry.stockG, nl)} g</span>
                              )
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2">
                            {renderIfraCell(entry, ifraInfo, autoEnrich, nl, ifraLoading)}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-2 text-muted">
                            {allergenCount > 0
                              ? allergenCount === 1
                                ? nl ? 'Ja (1)' : 'Yes (1)'
                                : `${allergenCount}`
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {allEntries.length > INITIAL_PREVIEW_ROWS && (
                <button
                  type="button"
                  onClick={() => setShowAllRows((v) => !v)}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-accent-ink hover:underline"
                >
                  {showAllRows ? (
                    <>
                      <ChevronUp className="size-3.5" aria-hidden="true" />
                      {nl ? 'Minder rijen tonen' : 'Show fewer rows'}
                    </>
                  ) : (
                    <>
                      <ChevronDown className="size-3.5" aria-hidden="true" />
                      {nl
                        ? `Alle ${allEntries.length} rijen bekijken`
                        : `View all ${allEntries.length} rows`}
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-end justify-between gap-3 border-t border-line/70 pt-3">
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-[13px] text-ink">
                <input
                  type="checkbox"
                  checked={autoEnrich}
                  onChange={(e) => setAutoEnrich(e.target.checked)}
                  className="size-4 accent-[var(--blue)]"
                />
                <span>
                  {nl
                    ? 'Ontbrekende data automatisch aanvullen (CAS, piramide, dichtheid, allergenen & IFRA 51)'
                    : 'Auto-fill missing fields (CAS, note tier, density, EU allergens & IFRA 51)'}
                </span>
              </label>
              <label className="flex items-center gap-2 text-[13px] text-muted">
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                  className="size-4 accent-[var(--blue)]"
                />
                <span>
                  {nl
                    ? 'Bestaande grondstoffen (zelfde CAS of naam) overslaan'
                    : 'Skip existing materials (same CAS or name)'}
                </span>
              </label>
            </div>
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
