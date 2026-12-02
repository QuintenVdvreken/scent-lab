'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Download, ExternalLink, Printer } from 'lucide-react';
import { Button, ButtonLink, Segmented, cx } from '@/components/ui';

type LabelFormat = 'bottle' | 'mini';
type LabelTheme = 'light' | 'dark';

export interface BottleLabelStudioProps {
  batchId: string;
  number: string;
  productName: string;
  version?: number | null;
  bottleMl: number;
  concentratePct?: number | null;
  concentrationLabel?: string | null;
  publicUrl: string;
  qrSize: number;
  qrPath: string;
  embedded?: boolean;
  L: Record<string, string>;
}

export default function BottleLabelStudio({
  batchId,
  number,
  productName,
  version,
  bottleMl,
  concentratePct,
  concentrationLabel,
  publicUrl,
  qrSize,
  qrPath,
  embedded = false,
  L,
}: BottleLabelStudioProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [format, setFormat] = useState<LabelFormat>(() => (bottleMl <= 15 ? 'mini' : 'bottle'));
  const [theme, setTheme] = useState<LabelTheme>('light');
  const [showConc, setShowConc] = useState(true);
  const [showBatch, setShowBatch] = useState(true);
  const [downloading, setDownloading] = useState(false);

  const mlStr = `${Number.isInteger(bottleMl) ? bottleMl : bottleMl.toFixed(1)} ml`;
  const concLine =
    concentrationLabel && concentratePct != null && concentratePct > 0
      ? `${concentrationLabel.toUpperCase()} · ${Math.round(concentratePct)}%`
      : concentrationLabel
        ? concentrationLabel.toUpperCase()
        : '';
  const batchLine = version ? `v${version} · ${number}` : number;

  const palette =
    theme === 'light'
      ? { bg: '#FAF8F4', ink: '#161411', muted: '#6D675E', border: '#DDD7CC', qrBg: '#FFFFFF' }
      : { bg: '#161618', ink: '#F5F2EB', muted: '#A39D92', border: '#2E2E32', qrBg: '#FFFFFF' };

  const dims = format === 'mini' ? { w: 280, h: 360 } : { w: 480, h: 280 };

  const serializeSvg = () => {
    if (!svgRef.current) return '';
    return new XMLSerializer().serializeToString(svgRef.current);
  };

  const downloadSvg = () => {
    const xml = serializeSvg();
    if (!xml) return;
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `label-${number}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadPng = async () => {
    const xml = serializeSvg();
    if (!xml) return;
    setDownloading(true);
    try {
      const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
      const blobUrl = URL.createObjectURL(svgBlob);
      const img = new window.Image();
      const scale = 3; // 3x crisp resolution for label printing

      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('SVG load error'));
        img.src = blobUrl;
      });

      const canvas = document.createElement('canvas');
      canvas.width = dims.w * scale;
      canvas.height = dims.h * scale;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, dims.w, dims.h);
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `label-${number}.png`;
        a.click();
      }
      URL.revokeObjectURL(blobUrl);
    } finally {
      setDownloading(false);
    }
  };

  const printLabel = () => {
    if (embedded) {
      document.body.dataset.printingLabel = '1';
      const cleanup = () => {
        delete document.body.dataset.printingLabel;
        window.removeEventListener('afterprint', cleanup);
      };
      window.addEventListener('afterprint', cleanup);
      window.print();
      setTimeout(cleanup, 1500);
    } else {
      window.print();
    }
  };

  const qrBox = 148;
  const qrScale = (qrBox - 16) / qrSize;

  return (
    <div className={embedded ? 'space-y-4' : 'space-y-6'}>
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        {embedded ? (
          <div className="text-[12px] font-mono text-muted">{batchLine}</div>
        ) : (
          <Link
            href={`/app/batches/${batchId}`}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted transition-colors hover:text-ink"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {L.pubBackToBatch}
          </Link>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" size="sm" onClick={downloadPng} aria-busy={downloading}>
            <Download className="size-3.5" aria-hidden="true" />
            {L.lblDownloadPng}
          </Button>
          <Button variant="outline" size="sm" onClick={downloadSvg}>
            <Download className="size-3.5" aria-hidden="true" />
            {L.lblDownloadSvg}
          </Button>
          <Button variant="outline" size="sm" onClick={printLabel}>
            <Printer className="size-3.5" aria-hidden="true" />
            {L.labelPrint}
          </Button>
          <ButtonLink href={publicUrl} target="_blank" variant="quiet" size="sm">
            {L.lblViewQr}
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </ButtonLink>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_250px] print:block">
        {/* Live Vector SVG Label Preview */}
        <div
          className={cx(
            'flex items-center justify-center rounded-card border border-line bg-fill/40 print:min-h-0 print:border-0 print:bg-transparent print:p-0',
            embedded ? 'min-h-[320px] p-5 sm:p-8' : 'min-h-[380px] p-6 sm:p-10',
          )}
        >
          <div
            className={cx(
              'overflow-hidden rounded-[16px] shadow-lift transition-all print:shadow-none',
              format === 'mini' ? 'w-[280px]' : 'w-full max-w-[480px]',
            )}
          >
            {format === 'mini' ? (
              <svg
                ref={svgRef}
                xmlns="http://www.w3.org/2000/svg"
                width={280}
                height={360}
                viewBox="0 0 280 360"
                className="block h-auto w-full"
              >
                <rect width={280} height={360} rx={16} fill={palette.bg} />
                <rect x={10} y={10} width={260} height={340} rx={12} fill="none" stroke={palette.border} strokeWidth={1.25} />
                {showConc && concLine && (
                  <text
                    x={140}
                    y={40}
                    textAnchor="middle"
                    fontFamily="'Plus Jakarta Sans', system-ui, -apple-system, sans-serif"
                    fontSize={9.5}
                    fontWeight={600}
                    letterSpacing={2.2}
                    fill={palette.muted}
                  >
                    {concLine}
                  </text>
                )}
                <text
                  x={140}
                  y={showConc && concLine ? 70 : 62}
                  textAnchor="middle"
                  fontFamily="'Plus Jakarta Sans', system-ui, -apple-system, sans-serif"
                  fontSize={productName.length > 24 ? 15 : productName.length > 18 ? 17 : productName.length > 12 ? 20 : 24}
                  fontWeight={700}
                  letterSpacing={-0.4}
                  fill={palette.ink}
                >
                  {productName || number}
                </text>
                <rect x={66} y={104} width={qrBox} height={qrBox} rx={10} fill={palette.qrBg} />
                <g transform={`translate(74, 112) scale(${qrScale})`}>
                  <path d={qrPath} fill="#141416" />
                </g>
                <line x1={36} y1={280} x2={244} y2={280} stroke={palette.border} strokeWidth={1} />
                <text
                  x={140}
                  y={308}
                  textAnchor="middle"
                  fontFamily="'JetBrains Mono', ui-monospace, monospace"
                  fontSize={18}
                  fontWeight={600}
                  fill={palette.ink}
                >
                  {mlStr}
                </text>
                {showBatch && (
                  <text
                    x={140}
                    y={332}
                    textAnchor="middle"
                    fontFamily="'JetBrains Mono', ui-monospace, monospace"
                    fontSize={9.5}
                    fill={palette.muted}
                  >
                    {batchLine}
                  </text>
                )}
              </svg>
            ) : (
              <svg
                ref={svgRef}
                xmlns="http://www.w3.org/2000/svg"
                width={480}
                height={280}
                viewBox="0 0 480 280"
                className="block h-auto w-full"
              >
                <rect width={480} height={280} rx={16} fill={palette.bg} />
                <rect x={12} y={12} width={456} height={256} rx={11} fill="none" stroke={palette.border} strokeWidth={1.25} />
                {showConc && concLine && (
                  <text
                    x={36}
                    y={56}
                    fontFamily="'Plus Jakarta Sans', system-ui, -apple-system, sans-serif"
                    fontSize={10.5}
                    fontWeight={600}
                    letterSpacing={2.4}
                    fill={palette.muted}
                  >
                    {concLine}
                  </text>
                )}
                <text
                  x={36}
                  y={showConc && concLine ? 96 : 86}
                  fontFamily="'Plus Jakarta Sans', system-ui, -apple-system, sans-serif"
                  fontSize={productName.length > 26 ? 16 : productName.length > 20 ? 19 : productName.length > 14 ? 23 : 28}
                  fontWeight={700}
                  letterSpacing={-0.6}
                  fill={palette.ink}
                >
                  {productName || number}
                </text>
                <line x1={36} y1={202} x2={274} y2={202} stroke={palette.border} strokeWidth={1} />
                <text
                  x={36}
                  y={232}
                  fontFamily="'JetBrains Mono', ui-monospace, monospace"
                  fontSize={20}
                  fontWeight={600}
                  fill={palette.ink}
                >
                  {mlStr}
                </text>
                {showBatch && (
                  <text
                    x={36}
                    y={252}
                    fontFamily="'JetBrains Mono', ui-monospace, monospace"
                    fontSize={10.5}
                    fill={palette.muted}
                  >
                    {batchLine}
                  </text>
                )}
                <rect x={298} y={66} width={qrBox} height={qrBox} rx={10} fill={palette.qrBg} />
                <g transform={`translate(306, 74) scale(${qrScale})`}>
                  <path d={qrPath} fill="#141416" />
                </g>
              </svg>
            )}
          </div>
        </div>

        {/* Studio Options */}
        <aside className="space-y-4 rounded-card border border-line bg-surface p-4 backdrop-blur-xl print:hidden">
          <div>
            <p className="m-0 mb-2 text-[12px] font-semibold text-muted">
              {L.lblFormatBottle} / {L.lblFormatMini}
            </p>
            <Segmented
              value={format}
              onChange={setFormat}
              options={[
                { value: 'bottle', label: L.lblFormatBottle },
                { value: 'mini', label: L.lblFormatMini },
              ]}
            />
          </div>

          <div>
            <p className="m-0 mb-2 text-[12px] font-semibold text-muted">{L.sTheme}</p>
            <Segmented
              value={theme}
              onChange={setTheme}
              options={[
                { value: 'light', label: L.lblThemeLight },
                { value: 'dark', label: L.lblThemeDark },
              ]}
            />
          </div>

          <div className="space-y-2 border-t border-line pt-3">
            {Boolean(concLine) && (
              <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-ink">
                <input
                  type="checkbox"
                  checked={showConc}
                  onChange={(e) => setShowConc(e.target.checked)}
                  className="size-4 accent-[var(--blue)]"
                />
                <span>{L.lblShowConc}</span>
              </label>
            )}
            <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-ink">
              <input
                type="checkbox"
                checked={showBatch}
                onChange={(e) => setShowBatch(e.target.checked)}
                className="size-4 accent-[var(--blue)]"
              />
              <span>{L.lblShowBatch}</span>
            </label>
          </div>
        </aside>
      </div>
    </div>
  );
}
