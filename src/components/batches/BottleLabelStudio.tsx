'use client';

import { forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, Download, ExternalLink, Minus, Plus, Printer } from 'lucide-react';
import { Button, ButtonLink, Input, Segmented, Select, cx } from '@/components/ui';
import { LABEL_MM, LABEL_SIZES, clampMm, layoutLabel, perA4, sizeForBottle, type LabelLayout } from '@/lib/batches/labelLayout';

type LabelTheme = 'light' | 'dark';
type PrintMode = 'sheet' | 'roll';

export interface BottleLabelStudioProps {
  batchId: string;
  number: string;
  productName: string;
  version?: number | null;
  bottleMl: number;
  /** Hoeveel flesjes de batch vult: zoveel etiketten staan klaar om af te drukken. */
  bottles?: number | null;
  concentratePct?: number | null;
  concentrationLabel?: string | null;
  publicUrl: string;
  qrSize: number;
  qrPath: string;
  embedded?: boolean;
  locale?: string;
  L: Record<string, string>;
}

/** Wat je de vorige keer koos, zodat je volgende batch meteen goed staat. */
interface Saved {
  sizeId: string;
  w: number;
  h: number;
  theme: LabelTheme;
  conc: boolean;
  ml: boolean;
  batch: boolean;
  qr: boolean;
  mode: PrintMode;
}
const STORE = 'scentlab:label';
const MAX_COPIES = 200;

const PALETTE = {
  light: { bg: '#FFFFFF', ink: '#161411', muted: '#6D675E', border: '#D9D3C8', qrBg: '#FFFFFF' },
  dark: { bg: '#161618', ink: '#F5F2EB', muted: '#A39D92', border: '#3A3A3F', qrBg: '#FFFFFF' },
} as const;

const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, system-ui, sans-serif";
const MONO = "ui-monospace, 'SF Mono', Menlo, Consolas, monospace";

const LabelSvg = forwardRef<
  SVGSVGElement,
  { lay: LabelLayout; theme: LabelTheme; qrPath: string; qrSize: number; style?: React.CSSProperties; className?: string; title?: string }
>(function LabelSvg({ lay, theme, qrPath, qrSize, style, className, title }, ref) {
  const p = PALETTE[theme];
  const quiet = lay.qr ? lay.qr.size * 0.07 : 0;
  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      width={`${lay.w}mm`}
      height={`${lay.h}mm`}
      viewBox={`0 0 ${lay.w} ${lay.h}`}
      style={style}
      className={className}
      role="img"
      aria-label={title}
    >
      <rect width={lay.w} height={lay.h} rx={lay.radius} fill={p.bg} />
      <rect x={lay.frame.x} y={lay.frame.y} width={lay.frame.w} height={lay.frame.h} rx={lay.frame.r} fill="none" stroke={p.border} strokeWidth={lay.frame.stroke} />
      {lay.conc && (
        <text x={lay.conc.x} y={lay.conc.y} textAnchor={lay.conc.anchor} fontFamily={SANS} fontSize={lay.conc.size} fontWeight={600} letterSpacing={lay.conc.size * 0.16} fill={p.muted}>
          {lay.conc.text}
        </text>
      )}
      <text x={lay.name.x} y={lay.name.y} textAnchor={lay.name.anchor} fontFamily={SANS} fontSize={lay.name.size} fontWeight={700} letterSpacing={-lay.name.size * 0.02} fill={p.ink}>
        {lay.name.text}
      </text>
      {lay.ml && (
        <text x={lay.ml.x} y={lay.ml.y} textAnchor={lay.ml.anchor} fontFamily={MONO} fontSize={lay.ml.size} fontWeight={600} fill={p.ink}>
          {lay.ml.text}
        </text>
      )}
      {lay.batch && (
        <text x={lay.batch.x} y={lay.batch.y} textAnchor={lay.batch.anchor} fontFamily={MONO} fontSize={lay.batch.size} fill={p.muted}>
          {lay.batch.text}
        </text>
      )}
      {lay.qr && (
        <>
          <rect x={lay.qr.x} y={lay.qr.y} width={lay.qr.size} height={lay.qr.size} rx={lay.qr.size * 0.06} fill={p.qrBg} />
          <g transform={`translate(${lay.qr.x + quiet}, ${lay.qr.y + quiet}) scale(${(lay.qr.size - 2 * quiet) / qrSize})`}>
            <path d={qrPath} fill="#141416" />
          </g>
        </>
      )}
    </svg>
  );
});

export default function BottleLabelStudio({
  batchId,
  number,
  productName,
  version,
  bottleMl,
  bottles,
  concentratePct,
  concentrationLabel,
  publicUrl,
  qrSize,
  qrPath,
  embedded = false,
  locale = 'nl',
  L,
}: BottleLabelStudioProps) {
  const nl = locale === 'nl';
  const svgRef = useRef<SVGSVGElement>(null);
  const start = sizeForBottle(bottleMl);
  const [sizeId, setSizeId] = useState(start.id);
  const [w, setW] = useState(start.w);
  const [h, setH] = useState(start.h);
  const [wText, setWText] = useState(String(start.w));
  const [hText, setHText] = useState(String(start.h));
  const [theme, setTheme] = useState<LabelTheme>('light');
  const [show, setShow] = useState({ conc: true, ml: true, batch: true, qr: true });
  const [mode, setMode] = useState<PrintMode>('sheet');
  const [name, setName] = useState(productName || number);
  const [copies, setCopies] = useState(() => Math.min(MAX_COPIES, Math.max(1, Math.round(bottles ?? 1))));
  const [downloading, setDownloading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const loaded = useRef(false);

  /* Je vorige keuze terughalen; de maat enkel als je toen een eigen maat had (anders past de maat bij dit flesje). */
  useEffect(() => {
    setMounted(true);
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) {
        const s = JSON.parse(raw) as Partial<Saved>;
        if (s.sizeId === 'custom' && typeof s.w === 'number' && typeof s.h === 'number') {
          setSizeId('custom');
          setW(clampMm(s.w));
          setH(clampMm(s.h));
          setWText(String(clampMm(s.w)));
          setHText(String(clampMm(s.h)));
        }
        if (s.theme === 'light' || s.theme === 'dark') setTheme(s.theme);
        if (s.mode === 'sheet' || s.mode === 'roll') setMode(s.mode);
        setShow((cur) => ({
          conc: typeof s.conc === 'boolean' ? s.conc : cur.conc,
          ml: typeof s.ml === 'boolean' ? s.ml : cur.ml,
          batch: typeof s.batch === 'boolean' ? s.batch : cur.batch,
          qr: typeof s.qr === 'boolean' ? s.qr : cur.qr,
        }));
      }
    } catch {
      /* geen opslag beschikbaar: standaarden blijven */
    }
    loaded.current = true;
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      const s: Saved = { sizeId, w, h, theme, mode, ...show };
      localStorage.setItem(STORE, JSON.stringify(s));
    } catch {
      /* niet erg */
    }
  }, [sizeId, w, h, theme, mode, show]);

  const fmtNum = (n: number) => (nl ? String(n).replace('.', ',') : String(n));
  const mlStr = `${fmtNum(Number.isInteger(bottleMl) ? bottleMl : Math.round(bottleMl * 10) / 10)} ml`;
  const concLine =
    concentrationLabel && concentratePct != null && concentratePct > 0
      ? `${concentrationLabel.toUpperCase()} · ${Math.round(concentratePct)}%`
      : concentrationLabel
        ? concentrationLabel.toUpperCase()
        : '';
  const batchLine = version ? `v${version} · ${number}` : number;

  const lay = useMemo(
    () =>
      layoutLabel(w, h, {
        name,
        conc: show.conc && concLine ? concLine : undefined,
        ml: show.ml ? mlStr : undefined,
        batch: show.batch ? batchLine : undefined,
        qr: show.qr,
      }),
    [w, h, name, show, concLine, mlStr, batchLine],
  );
  const sheet = perA4(w, h);

  const pickSize = (id: string) => {
    setSizeId(id);
    const s = LABEL_SIZES.find((x) => x.id === id);
    if (!s) return;
    setW(s.w);
    setH(s.h);
    setWText(String(s.w));
    setHText(String(s.h));
  };
  const commitDim = (which: 'w' | 'h', text: string) => {
    const n = Number(text.replace(',', '.'));
    const set = which === 'w' ? setW : setH;
    const setText = which === 'w' ? setWText : setHText;
    if (!Number.isFinite(n) || n <= 0) {
      setText(String(which === 'w' ? w : h));
      return;
    }
    const v = clampMm(n);
    set(v);
    setText(String(v));
    const other = which === 'w' ? h : w;
    const match = LABEL_SIZES.find((s) => (which === 'w' ? s.w === v && s.h === other : s.h === v && s.w === other));
    setSizeId(match?.id ?? 'custom');
  };
  const swap = () => {
    setW(h);
    setH(w);
    setWText(String(h));
    setHText(String(w));
    setSizeId('custom');
  };

  /* De gedownloade SVG heeft de echte maat in mm, zonder de schermschaal van het voorbeeld. */
  const serializeSvg = () => {
    if (!svgRef.current) return '';
    const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
    clone.removeAttribute('style');
    clone.removeAttribute('class');
    return new XMLSerializer().serializeToString(clone);
  };
  const fileBase = `etiket-${number}-${w}x${h}mm`;

  const downloadSvg = () => {
    const xml = serializeSvg();
    if (!xml) return;
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileBase}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /* PNG op 300 dpi: scherp genoeg voor een labelprinter of drukker. */
  const downloadPng = async () => {
    const xml = serializeSvg();
    if (!xml) return;
    setDownloading(true);
    try {
      const blobUrl = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
      const img = new window.Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('SVG load error'));
        img.src = blobUrl;
      });
      const px = (mm: number) => Math.round((mm / 25.4) * 300);
      const canvas = document.createElement('canvas');
      canvas.width = px(w);
      canvas.height = px(h);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = `${fileBase}.png`;
        a.click();
      }
      URL.revokeObjectURL(blobUrl);
    } finally {
      setDownloading(false);
    }
  };

  const printLabels = () => {
    document.body.dataset.printingLabel = '1';
    const cleanup = () => {
      delete document.body.dataset.printingLabel;
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1500);
  };

  /* Het voorbeeld zo groot als past, met de echte maat ernaast. */
  const previewScale = Math.min(360 / w, 260 / h, 9);
  const sizeName = (id: string) => {
    const s = LABEL_SIZES.find((x) => x.id === id);
    return s ? (nl ? s.nl : s.en) : nl ? 'Eigen maat' : 'Custom size';
  };
  const dimLabel = `${fmtNum(w)} × ${fmtNum(h)} mm`;

  const printSheet = mounted
    ? createPortal(
        <div data-label-print="1" aria-hidden="true">
          <style>{mode === 'roll' ? `@page { size: ${w}mm ${h}mm; margin: 0; }` : '@page { size: A4; margin: 10mm; }'}</style>
          {mode === 'roll' ? (
            Array.from({ length: copies }, (_, i) => (
              <div key={i} style={{ width: `${w}mm`, height: `${h}mm`, breakAfter: i < copies - 1 ? 'page' : 'auto', overflow: 'hidden' }}>
                <LabelSvg lay={lay} theme={theme} qrPath={qrPath} qrSize={qrSize} style={{ display: 'block' }} />
              </div>
            ))
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3mm', alignContent: 'flex-start', padding: '0.5mm' }}>
              {Array.from({ length: copies }, (_, i) => (
                <div key={i} style={{ width: `${w}mm`, height: `${h}mm`, outline: '0.1mm dashed #bbb', breakInside: 'avoid' }}>
                  <LabelSvg lay={lay} theme={theme} qrPath={qrPath} qrSize={qrSize} style={{ display: 'block' }} />
                </div>
              ))}
            </div>
          )}
        </div>,
        document.body,
      )
    : null;

  const toggle = (key: keyof typeof show, label: string, hint?: string) => (
    <label className="flex cursor-pointer items-start gap-2.5 text-[13px] text-ink">
      <input type="checkbox" checked={show[key]} onChange={(e) => setShow((s) => ({ ...s, [key]: e.target.checked }))} className="mt-0.5 size-4 accent-[var(--blue)]" />
      <span>
        {label}
        {hint && <span className="block text-[12px] text-muted">{hint}</span>}
      </span>
    </label>
  );

  return (
    <div className={embedded ? 'space-y-4' : 'space-y-6'}>
      {printSheet}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {embedded ? (
          <div className="font-mono text-[12px] text-muted">{batchLine}</div>
        ) : (
          <Link href={`/app/batches/${batchId}`} className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted transition-colors hover:text-ink">
            <ArrowLeft className="size-4" aria-hidden="true" />
            {L.pubBackToBatch}
          </Link>
        )}
        <ButtonLink href={publicUrl} target="_blank" variant="quiet" size="sm">
          {L.lblViewQr}
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </ButtonLink>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_290px]">
        <div className="space-y-3">
          <div className="flex min-h-[320px] flex-col items-center justify-center gap-4 rounded-card border border-line bg-fill/40 p-6">
            <LabelSvg
              ref={svgRef}
              lay={lay}
              theme={theme}
              qrPath={qrPath}
              qrSize={qrSize}
              title={`${name}, ${dimLabel}`}
              className="max-w-full rounded-[6px] shadow-lift"
              style={{ width: `${w * previewScale}px`, height: 'auto' }}
            />
            <div className="flex items-center gap-3 text-[12px] leading-snug text-muted">
              <LabelSvg lay={lay} theme={theme} qrPath={qrPath} qrSize={qrSize} className="shrink-0 rounded-[2px] ring-1 ring-line" />
              <span>
                <span className="block font-medium text-ink tabular-nums">{dimLabel}</span>
                {nl ? 'Links op ware grootte' : 'Left: actual size'}
              </span>
            </div>
          </div>
          {(lay.qrTooSmall || lay.textTiny) && (
            <p className="m-0 flex items-start gap-2 rounded-control border border-warn/30 bg-warn/10 px-3 py-2 text-[12.5px] text-ink">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warn-ink" aria-hidden="true" />
              <span>
                {lay.qrTooSmall
                  ? nl
                    ? 'De QR-code wordt kleiner dan 1 cm en is dan moeilijk te scannen. Maak het etiket hoger of laat de QR weg.'
                    : 'The QR code gets smaller than 1 cm and is hard to scan. Make the label taller or leave the QR out.'
                  : nl
                    ? 'De naam wordt erg klein. Kies een kortere naam, laat een regel weg of maak het etiket groter.'
                    : 'The name gets very small. Use a shorter name, hide a line or make the label bigger.'}
              </span>
            </p>
          )}
        </div>

        <aside className="space-y-4 rounded-card border border-line bg-surface p-4">
          <section className="space-y-2">
            <label htmlFor="label-size" className="block text-[12px] font-semibold text-muted">
              {nl ? 'Maat' : 'Size'}
            </label>
            <Select id="label-size" value={sizeId} onChange={(e) => pickSize(e.target.value)}>
              {LABEL_SIZES.map((s) => (
                <option key={s.id} value={s.id}>
                  {nl ? s.nl : s.en} · {s.w} × {s.h} mm
                </option>
              ))}
              <option value="custom">{nl ? 'Eigen maat' : 'Custom size'}</option>
            </Select>
            <div className="flex items-center gap-1.5">
              <Input
                aria-label={nl ? 'Breedte in mm' : 'Width in mm'}
                inputMode="decimal"
                value={wText}
                onChange={(e) => setWText(e.target.value)}
                onBlur={(e) => commitDim('w', e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && commitDim('w', (e.target as HTMLInputElement).value)}
                className="!h-8 w-full text-right tabular-nums"
              />
              <button
                type="button"
                onClick={swap}
                title={nl ? 'Liggend of staand' : 'Landscape or portrait'}
                aria-label={nl ? 'Breedte en hoogte omwisselen' : 'Swap width and height'}
                className="grid h-8 shrink-0 place-items-center rounded-control px-1.5 text-[13px] text-muted transition-colors hover:bg-fill hover:text-ink"
              >
                ×
              </button>
              <Input
                aria-label={nl ? 'Hoogte in mm' : 'Height in mm'}
                inputMode="decimal"
                value={hText}
                onChange={(e) => setHText(e.target.value)}
                onBlur={(e) => commitDim('h', e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && commitDim('h', (e.target as HTMLInputElement).value)}
                className="!h-8 w-full text-right tabular-nums"
              />
              <span className="text-[12px] text-muted">mm</span>
            </div>
            <p className="m-0 text-[12px] text-muted">
              {sizeId === start.id ? (
                nl ? `Past bij dit flesje (${mlStr}).` : `Fits this bottle (${mlStr}).`
              ) : (
                <>
                  {sizeId === 'custom' && (nl ? `Tussen ${LABEL_MM.min} en ${LABEL_MM.max} mm. ` : `Between ${LABEL_MM.min} and ${LABEL_MM.max} mm. `)}
                  {nl ? `Voor dit flesje (${mlStr}) past ${sizeName(start.id).toLowerCase()}. ` : `For this bottle (${mlStr}) ${sizeName(start.id).toLowerCase()} fits. `}
                  <button type="button" onClick={() => pickSize(start.id)} className="font-medium text-accent-ink hover:underline">
                    {nl ? 'Gebruiken' : 'Use it'}
                  </button>
                </>
              )}
            </p>
          </section>

          <section className="space-y-2 border-t border-line pt-3">
            <label htmlFor="label-name" className="block text-[12px] font-semibold text-muted">
              {nl ? 'Naam op het etiket' : 'Name on the label'}
            </label>
            <Input id="label-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} className="!h-8" />
            <div className="space-y-2 pt-1">
              {Boolean(concLine) && toggle('conc', L.lblShowConc)}
              {toggle('ml', nl ? 'Inhoud tonen' : 'Show volume')}
              {toggle('batch', L.lblShowBatch)}
              {toggle('qr', nl ? 'QR-code tonen' : 'Show QR code', nl ? 'Leidt naar de pagina met geurnoten en ingrediënten.' : 'Links to the page with notes and ingredients.')}
            </div>
          </section>

          <section className="space-y-2 border-t border-line pt-3">
            <p className="m-0 text-[12px] font-semibold text-muted">{nl ? 'Stijl' : 'Style'}</p>
            <Segmented
              value={theme}
              onChange={setTheme}
              options={[
                { value: 'light', label: L.lblThemeLight },
                { value: 'dark', label: L.lblThemeDark },
              ]}
            />
          </section>

          <section className="space-y-2.5 border-t border-line pt-3">
            <p className="m-0 text-[12px] font-semibold text-muted">{nl ? 'Afdrukken' : 'Print'}</p>
            <Segmented
              value={mode}
              onChange={setMode}
              options={[
                { value: 'sheet', label: nl ? 'A4-vel' : 'A4 sheet' },
                { value: 'roll', label: nl ? 'Labelprinter' : 'Label printer' },
              ]}
            />
            <div className="flex items-center justify-between gap-2">
              <span id="label-copies" className="text-[13px] text-ink">
                {nl ? 'Aantal etiketten' : 'Number of labels'}
              </span>
              <div className="flex items-center gap-1" role="group" aria-labelledby="label-copies">
                <Button size="sm" variant="quiet" onClick={() => setCopies((c) => Math.max(1, c - 1))} disabled={copies <= 1} aria-label={nl ? 'Eén minder' : 'One less'}>
                  <Minus className="size-3.5" aria-hidden="true" />
                </Button>
                <Input
                  aria-label={nl ? 'Aantal etiketten' : 'Number of labels'}
                  inputMode="numeric"
                  value={String(copies)}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    setCopies(Number.isFinite(n) ? Math.min(MAX_COPIES, Math.max(1, n)) : 1);
                  }}
                  className="!h-7 !w-12 text-center tabular-nums"
                />
                <Button size="sm" variant="quiet" onClick={() => setCopies((c) => Math.min(MAX_COPIES, c + 1))} aria-label={nl ? 'Eén meer' : 'One more'}>
                  <Plus className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
            <p className="m-0 text-[12px] leading-snug text-muted">
              {mode === 'sheet'
                ? nl
                  ? `${sheet.total} passen er op een A4 (${sheet.cols} × ${sheet.rows}), met een stippellijn om te knippen. ${copies > sheet.total ? `Dat worden ${Math.ceil(copies / sheet.total)} vellen. ` : ''}Zet de schaal in het printvenster op 100%.`
                  : `${sheet.total} fit on an A4 (${sheet.cols} × ${sheet.rows}), with a dashed line to cut along. ${copies > sheet.total ? `That makes ${Math.ceil(copies / sheet.total)} sheets. ` : ''}Set the scale in the print dialog to 100%.`
                : nl
                  ? `Eén etiket per pagina van ${dimLabel}. Kies in het printvenster je labelprinter en dezelfde papiermaat.`
                  : `One label per page of ${dimLabel}. Pick your label printer and the same paper size in the print dialog.`}
            </p>
            <Button variant="primary" className="w-full justify-center" onClick={printLabels}>
              <Printer className="size-4" aria-hidden="true" />
              {copies === 1 ? (nl ? 'Etiket afdrukken' : 'Print label') : nl ? `${copies} etiketten afdrukken` : `Print ${copies} labels`}
            </Button>
            <div className="flex gap-1.5">
              <Button variant="outline" size="sm" className="flex-1 justify-center" onClick={downloadPng} aria-busy={downloading}>
                <Download className="size-3.5" aria-hidden="true" />
                PNG
              </Button>
              <Button variant="outline" size="sm" className="flex-1 justify-center" onClick={downloadSvg}>
                <Download className="size-3.5" aria-hidden="true" />
                SVG
              </Button>
            </div>
            <p className="m-0 text-[12px] text-muted">{nl ? 'Downloads hebben de echte maat (PNG op 300 dpi).' : 'Downloads keep the real size (PNG at 300 dpi).'}</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
