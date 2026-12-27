'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  AlertTriangle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  ChevronLeft,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  ImageIcon,
  Minus,
  Plus,
  Printer,
  QrCode,
  Redo2,
  RotateCcw,
  Save,
  SeparatorHorizontal,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { Button, ButtonLink, Input, Segmented, Select, Textarea, cx } from '@/components/ui';
import { pushToast } from '@/components/ui/ToastProvider';
import { loadLabelStudio, saveBatchLabelDesign, saveLabelStudio } from '@/app/actions/labels';
import { LABEL_MM, LABEL_SIZES, QR_MIN_MM, clampMm, perA4, sizeForBottle } from '@/lib/batches/labelLayout';
import {
  TOKENS,
  TOKEN_NAMES,
  autoDesign,
  designIssues,
  elName,
  fromLocalTokens,
  labelPad,
  moveEl,
  parseDesign,
  rescaleDesign,
  snapDelta,
  templatize,
  toLocalTokens,
  type Box,
  type LabelDesign,
  type LabelEl,
  type LabelTheme,
  type TextEl,
  type TokenValues,
} from '@/lib/batches/labelDesign';
import LabelArt, { LABEL_FONTS, LABEL_PALETTE } from '@/components/batches/label/LabelArt';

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
  /** In een dialoog: sluit de editor. */
  onClose?: () => void;
  locale?: string;
  L: Record<string, string>;
}

const STORE_PREFS = 'scentlab:label';
const STORE_TEMPLATE = 'scentlab:label-template';
const STORE_LOGO = 'scentlab:label-logo';
const storeBatch = (id: string) => `scentlab:label:${id}`;
const BUILTIN = new Set(['conc', 'name', 'ml', 'batch', 'qr']);
const MAX_COPIES = 200;
const MAX_HISTORY = 60;
const PT = 72 / 25.4;

const read = (key: string) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
};
const write = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

/** Een logo inlezen en verkleinen tot hoogstens 800 px, zodat het in de browser bewaard kan worden. */
async function readLogo(file: File): Promise<{ src: string; aspect: number }> {
  if (file.size > 8 * 1024 * 1024) throw new Error('too-big');
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('read'));
    r.readAsDataURL(file);
  });
  const img = await loadImage(dataUrl);
  const aspect = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1;
  if (file.type === 'image/svg+xml' && dataUrl.length < 400_000) return { src: dataUrl, aspect };
  /* Kleiner tot het in je account past (±1,4 MB), maar scherp genoeg voor print. */
  const shrink = (max: number) => {
    const k = Math.min(1, max / Math.max(img.naturalWidth || max, img.naturalHeight || max));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((img.naturalWidth || max) * k));
    canvas.height = Math.max(1, Math.round((img.naturalHeight || max) * k));
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  };
  for (const max of [800, 600]) {
    const src = shrink(max);
    if (src.length < 1_400_000) return { src, aspect };
  }
  /* De kleinste maat nemen we altijd, ook als ze nog groot is. */
  return { src: shrink(420), aspect };
}
function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image'));
    img.src = src;
  });
}

/* ---------- Liniaal langs het etiket ---------- */

function Ruler({ length, scale, side, mark }: { length: number; scale: number; side: 'top' | 'left'; mark?: [number, number] | null }) {
  const px = length * scale;
  const ticks: React.ReactNode[] = [];
  const every = scale < 3 ? 2 : 1;
  for (let mm = 0; mm <= Math.floor(length); mm += every) {
    const big = mm % 10 === 0;
    const mid = mm % 5 === 0;
    const t = big ? 8 : mid ? 5 : 3;
    const pos = mm * scale;
    ticks.push(
      side === 'top' ? (
        <line key={mm} x1={pos} x2={pos} y1={16} y2={16 - t} stroke="currentColor" strokeWidth={1} />
      ) : (
        <line key={mm} y1={pos} y2={pos} x1={16} x2={16 - t} stroke="currentColor" strokeWidth={1} />
      ),
    );
    if (big && mm > 0)
      ticks.push(
        side === 'top' ? (
          <text key={`t${mm}`} x={pos + 2} y={7} fontSize={8} fill="currentColor">
            {mm}
          </text>
        ) : (
          <text key={`t${mm}`} x={7} y={pos - 2} fontSize={8} fill="currentColor" transform={`rotate(-90 7 ${pos - 2})`}>
            {mm}
          </text>
        ),
      );
  }
  return (
    <svg
      aria-hidden="true"
      className={cx('absolute text-muted/70', side === 'top' ? 'bottom-full left-0 mb-2' : 'top-0 right-full mr-2')}
      width={side === 'top' ? px : 16}
      height={side === 'top' ? 16 : px}
      overflow="visible"
    >
      {mark &&
        (side === 'top' ? (
          <rect x={mark[0] * scale} y={0} width={Math.max(1, (mark[1] - mark[0]) * scale)} height={16} className="fill-accent/15" />
        ) : (
          <rect y={mark[0] * scale} x={0} height={Math.max(1, (mark[1] - mark[0]) * scale)} width={16} className="fill-accent/15" />
        ))}
      {ticks}
    </svg>
  );
}

/* ---------- Kleine bouwstenen voor het paneel ---------- */

function Field({ label, htmlFor, children, hint }: { label: string; htmlFor?: string; children: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="block text-[12.5px] font-medium text-ink">
          {label}
        </label>
      ) : (
        <p className="m-0 text-[12.5px] font-medium text-ink">{label}</p>
      )}
      {children}
      {hint && <p className="m-0 text-[12px] leading-snug text-muted">{hint}</p>}
    </div>
  );
}

function Stepper({
  value,
  onChange,
  step,
  min,
  max,
  unit,
  label,
  digits = 1,
}: {
  value: number;
  onChange: (n: number) => void;
  step: number;
  min: number;
  max: number;
  unit: string;
  label: string;
  digits?: number;
}) {
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(false);
  const shown = String(Math.round(value * 10 ** digits) / 10 ** digits);
  const commit = (raw: string) => {
    setEditing(false);
    const n = Number(raw.replace(',', '.'));
    if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
  };
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <Button size="sm" variant="quiet" onClick={() => onChange(Math.max(min, value - step))} disabled={value <= min} aria-label={`${label}: −`}>
        <Minus className="size-3.5" aria-hidden="true" />
      </Button>
      <div className="relative">
        <Input
          aria-label={label}
          inputMode="decimal"
          value={editing ? text : shown}
          onFocus={() => {
            setText(shown);
            setEditing(true);
          }}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          className="!h-8 !w-[76px] !pr-7 text-right tabular-nums"
        />
        <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-[11.5px] text-muted">{unit}</span>
      </div>
      <Button size="sm" variant="quiet" onClick={() => onChange(Math.min(max, value + step))} disabled={value >= max} aria-label={`${label}: +`}>
        <Plus className="size-3.5" aria-hidden="true" />
      </Button>
    </div>
  );
}

function IconToggle({ pressed, onClick, label, children }: { pressed: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-8 place-items-center rounded-[7px] text-muted transition-colors hover:text-ink aria-pressed:bg-solid aria-pressed:text-ink aria-pressed:shadow-soft"
    >
      {children}
    </button>
  );
}

/* ---------- De editor ---------- */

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
  onClose,
  locale = 'en',
  L,
}: BottleLabelStudioProps) {
  const nl = locale === 'nl';
  const fmtNum = useCallback((n: number) => (nl ? String(n).replace('.', ',') : String(n)), [nl]);

  const values: TokenValues = useMemo(() => {
    const ml = `${fmtNum(Number.isInteger(bottleMl) ? bottleMl : Math.round(bottleMl * 10) / 10)} ml`;
    const conc = concentrationLabel && concentratePct != null && concentratePct > 0 ? `${concentrationLabel} · ${Math.round(concentratePct)}%` : (concentrationLabel ?? '');
    const d = new Date();
    return {
      name: productName || number,
      conc,
      ml,
      batch: version ? `v${version} · ${number}` : number,
      code: number,
      date: `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`,
    };
  }, [bottleMl, concentratePct, concentrationLabel, fmtNum, number, productName, version]);

  const start = sizeForBottle(bottleMl);
  const [design, setDesign] = useState<LabelDesign>(() => autoDesign(start.w, start.h, values));
  const [history, setHistory] = useState<{
    past: LabelDesign[];
    future: LabelDesign[];
  }>({ past: [], future: [] });
  const lastCommit = useRef<{ key: string; t: number } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [boxes, setBoxes] = useState<Record<string, Box>>({});
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({
    x: null,
    y: null,
  });
  const [logo, setLogo] = useState<string | null>(null);
  const [mode, setMode] = useState<PrintMode>('sheet');
  const [copies, setCopies] = useState(() => Math.min(MAX_COPIES, Math.max(1, Math.round(bottles ?? 1))));
  const [zoom, setZoom] = useState<'fit' | 'real'>('fit');
  const [area, setArea] = useState({ w: 800, h: 520 });
  const [mounted, setMounted] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [wText, setWText] = useState(String(start.w));
  const [hText, setHText] = useState(String(start.h));
  const loaded = useRef(false);

  const canvasRef = useRef<SVGSVGElement>(null);
  const exportRef = useRef<SVGSVGElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const nodes = useRef<Record<string, SVGGElement | null>>({});
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pendingLogo = useRef(false);

  /*
   * Ontwerp van deze batch, anders je standaard, anders de automatische schikking.
   * Alles staat in je account; wat nog enkel in deze browser stond, nemen we één keer mee.
   */
  const synced = useRef(false);
  useEffect(() => {
    setMounted(true);
    let cancelled = false;
    const apply = (d: LabelDesign | null) => {
      if (!d) return;
      setDesign(d);
      setWText(String(d.w));
      setHText(String(d.h));
    };
    const localOwn = parseDesign(read(storeBatch(batchId)));
    const localTpl = parseDesign(read(STORE_TEMPLATE));
    const localPrefs = read(STORE_PREFS) as { mode?: unknown } | null;
    const localMode = localPrefs?.mode === 'sheet' || localPrefs?.mode === 'roll' ? localPrefs.mode : null;
    let localLogo: string | null = null;
    try {
      const l = localStorage.getItem(STORE_LOGO);
      if (l && l.startsWith('data:image/')) localLogo = l;
    } catch {
      /* geen opslag */
    }
    /* Meteen tonen wat deze browser kent; het account wint zodra het antwoordt. */
    apply(localOwn ?? localTpl);
    if (localMode) setMode(localMode);
    if (localLogo) setLogo(localLogo);

    loadLabelStudio(batchId)
      .then(async (remote) => {
        if (cancelled) return;
        synced.current = remote.synced;
        if (!remote.synced) return;
        if (remote.design ?? remote.template) apply(remote.design ?? remote.template);
        if (remote.mode) setMode(remote.mode);
        if (remote.logo) setLogo(remote.logo);
        /* Eenmalig meenemen wat nog alleen lokaal stond. */
        if (!remote.design && localOwn) await saveBatchLabelDesign(batchId, localOwn);
        const patch: Parameters<typeof saveLabelStudio>[0] = {};
        if (!remote.template && localTpl) patch.template = localTpl;
        if (!remote.logo && localLogo) patch.logo = localLogo;
        if (!remote.mode && localMode) patch.mode = localMode;
        if (Object.keys(patch).length) await saveLabelStudio(patch);
      })
      .catch(() => {
        /* offline: de browser blijft de bron */
      })
      .finally(() => {
        if (!cancelled) loaded.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, [batchId]);

  useEffect(() => {
    if (!loaded.current) return;
    const t = setTimeout(() => {
      write(storeBatch(batchId), design);
      if (synced.current) void saveBatchLabelDesign(batchId, design).catch(() => undefined);
    }, 700);
    return () => clearTimeout(t);
  }, [design, batchId]);
  useEffect(() => {
    if (!loaded.current) return;
    write(STORE_PREFS, { mode });
    if (synced.current) void saveLabelStudio({ mode }).catch(() => undefined);
  }, [mode]);

  /* Werkruimte meten, zodat het etiket altijd mooi in beeld past. */
  useEffect(() => {
    /* De werkruimte staat altijd in beeld zodra dit effect loopt. */
    const el = areaRef.current!;
    const ro = new ResizeObserver(([entry]) => setArea({ w: entry.contentRect.width, h: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* Waar elk onderdeel echt staat, gemeten in de tekening zelf (in mm). */
  useLayoutEffect(() => {
    const next: Record<string, Box> = {};
    for (const el of design.els) {
      if (el.hidden) continue;
      /* Elk zichtbaar onderdeel is getekend en heeft zijn knoop al voor dit effect loopt. */
      const n = nodes.current[el.id]!;
      try {
        const b = n.getBBox();
        next[el.id] = { x: b.x, y: b.y, w: b.width, h: b.height };
      } catch {
        /* nog niet getekend */
      }
    }
    setBoxes(next);
  }, [design, logo, values, area, zoom]);

  /* ---------- Wijzigen met ongedaan maken ---------- */

  const designRef = useRef(design);
  const historyRef = useRef(history);
  const setDesignNow = useCallback((value: LabelDesign) => {
    designRef.current = value;
    setDesign(value);
  }, []);
  const setHistoryNow = useCallback((value: { past: LabelDesign[]; future: LabelDesign[] }) => {
    historyRef.current = value;
    setHistory(value);
  }, []);
  useEffect(() => {
    designRef.current = design;
  }, [design]);

  const commit = useCallback(
    (next: LabelDesign | ((d: LabelDesign) => LabelDesign), key?: string) => {
      const cur = designRef.current;
      /* Elke wijziging maakt een nieuw ontwerp; gelijke maten houdt setSize zelf al tegen. */
      const value = typeof next === 'function' ? next(cur) : next;
      const now = Date.now();
      const merge = key && lastCommit.current?.key === key && now - lastCommit.current.t < 1200;
      lastCommit.current = key ? { key, t: now } : null;
      if (!merge)
        setHistoryNow({
          past: [...historyRef.current.past, cur].slice(-MAX_HISTORY),
          future: [],
        });
      setDesignNow(value);
    },
    [setDesignNow, setHistoryNow],
  );
  const updateEl = useCallback(
    (id: string, patch: Partial<LabelEl>, key?: string) =>
      commit(
        (d) => ({
          ...d,
          els: d.els.map((e) => (e.id === id ? ({ ...e, ...patch } as LabelEl) : e)),
        }),
        key,
      ),
    [commit],
  );
  const undo = useCallback(() => {
    const h = historyRef.current;
    if (!h.past.length) return;
    const prev = h.past[h.past.length - 1];
    setHistoryNow({
      past: h.past.slice(0, -1),
      future: [designRef.current, ...h.future],
    });
    setDesignNow(prev);
    lastCommit.current = null;
  }, [setDesignNow, setHistoryNow]);
  const redo = useCallback(() => {
    const h = historyRef.current;
    if (!h.future.length) return;
    const [next, ...rest] = h.future;
    setHistoryNow({ past: [...h.past, designRef.current], future: rest });
    setDesignNow(next);
    lastCommit.current = null;
  }, [setDesignNow, setHistoryNow]);

  useEffect(() => {
    setWText(String(design.w));
    setHText(String(design.h));
  }, [design.w, design.h]);

  /* ---------- Maat ---------- */

  const sizeId = LABEL_SIZES.find((s) => s.w === design.w && s.h === design.h)?.id ?? 'custom';
  const setSize = (w: number, h: number) => {
    if (w === design.w && h === design.h) return;
    commit((d) => rescaleDesign(d, w, h));
  };
  const commitDim = (which: 'w' | 'h', text: string) => {
    const n = Number(text.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) {
      setWText(String(design.w));
      setHText(String(design.h));
      return;
    }
    const v = clampMm(n);
    if (which === 'w') setSize(v, design.h);
    else setSize(design.w, v);
  };

  /* ---------- Onderdelen ---------- */

  const sel = design.els.find((e) => e.id === selected) ?? null;
  const pad = labelPad(design.w, design.h);

  const removeEl = useCallback(
    (id: string) => {
      if (BUILTIN.has(id)) updateEl(id, { hidden: true });
      else commit((d) => ({ ...d, els: d.els.filter((e) => e.id !== id) }));
      setSelected(null);
    },
    [commit, updateEl],
  );
  const duplicateEl = useCallback(
    (id: string) => {
      const el = design.els.find((e) => e.id === id);
      if (!el) return;
      const copy = {
        ...moveEl(el, 1.5, 1.5),
        id: `${el.kind}${Date.now().toString(36)}`,
        hidden: false,
      } as LabelEl;
      commit((d) => ({ ...d, els: [...d.els, copy] }));
      setSelected(copy.id);
    },
    [commit, design.els],
  );
  const addText = () => {
    const el: TextEl = {
      id: `text${Date.now().toString(36)}`,
      kind: 'text',
      x: design.w / 2,
      y: design.h / 2,
      text: nl ? 'Nieuwe tekst' : 'New text',
      size: Math.max(1.6, Math.min(design.w, design.h) * 0.09),
      weight: 400,
      font: 'sans',
      tone: 'ink',
      align: 'middle',
      caps: false,
      track: 0,
    };
    commit((d) => ({ ...d, els: [...d.els, el] }));
    setSelected(el.id);
    setTimeout(() => textRef.current?.select(), 50);
  };
  const addLine = () => {
    const el: LabelEl = {
      id: `line${Date.now().toString(36)}`,
      kind: 'line',
      x: pad,
      y: design.h / 2,
      w: design.w - 2 * pad,
    };
    commit((d) => ({ ...d, els: [...d.els, el] }));
    setSelected(el.id);
  };
  const placeLogo = async (src: string, aspect?: number) => {
    const a =
      aspect ??
      (await loadImage(src)
        .then((i) => (i.naturalWidth && i.naturalHeight ? i.naturalWidth / i.naturalHeight : 1))
        .catch(() => 1));
    const hh = Math.min(design.h * 0.3, (design.w * 0.35) / a);
    const existing = design.els.find((e) => e.kind === 'logo');
    if (existing) {
      updateEl(existing.id, {
        hidden: false,
        w: Math.round(hh * a * 100) / 100,
        h: Math.round(hh * 100) / 100,
      } as Partial<LabelEl>);
      setSelected(existing.id);
      return;
    }
    const el: LabelEl = {
      id: 'logo',
      kind: 'logo',
      x: pad,
      y: pad,
      w: Math.round(hh * a * 100) / 100,
      h: Math.round(hh * 100) / 100,
    };
    commit((d) => ({ ...d, els: [...d.els, el] }));
    setSelected(el.id);
  };
  const addLogo = () => {
    if (logo) void placeLogo(logo);
    else {
      pendingLogo.current = true;
      fileRef.current?.click();
    }
  };
  const onLogoFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const { src, aspect } = await readLogo(file);
      setLogo(src);
      const kept = write(STORE_LOGO, src);
      const stored = await saveLabelStudio({ logo: src }).catch(() => ({ ok: false }));
      if (!stored.ok && !kept)
        pushToast({
          message: nl ? 'Het logo is te groot om te onthouden; het blijft tot je dit venster sluit.' : 'The logo is too large to remember; it stays until you close this window.',
          tone: 'warn',
        });
      const existing = design.els.find((e) => e.kind === 'logo');
      if (pendingLogo.current || !existing) await placeLogo(src, aspect);
      else
        updateEl(existing.id, {
          h: Math.round((existing.w / aspect) * 100) / 100,
        } as Partial<LabelEl>);
    } catch {
      pushToast({
        message: nl
          ? 'Dit bestand kon niet als logo gelezen worden. Kies een PNG, JPG of SVG tot 8 MB.'
          : 'This file could not be read as a logo. Choose a PNG, JPG or SVG up to 8 MB.',
        tone: 'bad',
      });
    } finally {
      pendingLogo.current = false;
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const relayout = () => {
    const auto = autoDesign(design.w, design.h, values, design.theme);
    const custom = design.els.filter((e) => !BUILTIN.has(e.id));
    commit({ ...auto, frame: design.frame, els: [...auto.els, ...custom] });
    setSelected(null);
  };
  const saveTemplate = async () => {
    const template = templatize(design, values);
    const local = write(STORE_TEMPLATE, template);
    const remote = await saveLabelStudio({ template }).catch(() => ({ ok: false }));
    const ok = remote.ok || local;
    pushToast(
      ok
        ? {
            message: nl ? 'Bewaard als standaard voor nieuwe etiketten.' : 'Saved as the default for new labels.',
            tone: 'ok',
          }
        : {
            message: nl ? 'Bewaren lukte niet. Controleer je verbinding en probeer opnieuw.' : 'Saving failed. Check your connection and try again.',
            tone: 'bad',
          },
    );
  };

  /* ---------- Slepen, schalen en vastklikken ---------- */

  const scale = zoom === 'real' ? 96 / 25.4 : Math.max(2, Math.min(16, (area.w - 110) / design.w, (area.h - 110) / design.h));
  const drag = useRef<null | {
    id: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    el: LabelEl;
    box: Box;
    origin: LabelDesign;
    moved: boolean;
  }>(null);

  const toMm = (e: React.PointerEvent) => {
    /* Enkel aangeroepen vanuit het etiket zelf, dus de tekening bestaat. */
    const ctm = canvasRef.current!.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };
  const beginDrag = (e: React.PointerEvent, id: string, mode: 'move' | 'resize') => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    /* Enkel getekende onderdelen kun je vastpakken; zonder meting (nog niet getekend) wachten we. */
    const el = design.els.find((x) => x.id === id)!;
    const box = boxes[id];
    if (!box) return;
    setSelected(id);
    const p = toMm(e);
    canvasRef.current!.setPointerCapture(e.pointerId);
    drag.current = {
      id,
      mode,
      startX: p.x,
      startY: p.y,
      el,
      box,
      origin: design,
      moved: false,
    };
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = toMm(e);
    let dx = p.x - d.startX;
    let dy = p.y - d.startY;
    if (!d.moved && Math.hypot(dx, dy) * scale < 2) return;
    d.moved = true;
    if (d.mode === 'move') {
      if (!e.altKey) {
        const others = Object.entries(boxes)
          .filter(([id]) => id !== d.id)
          .map(([, b]) => b);
        const s = snapDelta(d.box, dx, dy, others, design.w, design.h, pad, 6 / scale);
        dx = s.dx;
        dy = s.dy;
        setGuides({ x: s.guideX, y: s.guideY });
      } else setGuides({ x: null, y: null });
      const moved = moveEl(d.el, dx, dy);
      const cur = designRef.current;
      setDesignNow({
        ...cur,
        els: cur.els.map((x) => (x.id === d.id ? moved : x)),
      });
      return;
    }
    const el = d.el;
    let next: LabelEl = el;
    if (el.kind === 'text') {
      const ratio = Math.max(0.15, (d.box.w + dx) / Math.max(0.5, d.box.w));
      const size = Math.min(60, Math.max(0.6, el.size * ratio));
      const k = size / el.size;
      next = {
        ...el,
        size: Math.round(size * 100) / 100,
        y: Math.round((d.box.y + (el.y - d.box.y) * k) * 100) / 100,
      };
    } else if (el.kind === 'qr')
      next = {
        ...el,
        size: Math.round(Math.max(3, el.size + Math.max(dx, dy)) * 100) / 100,
      };
    else if (el.kind === 'logo') {
      const a = el.w / el.h;
      const w = Math.max(2, el.w + dx);
      next = {
        ...el,
        w: Math.round(w * 100) / 100,
        h: Math.round((w / a) * 100) / 100,
      };
    } else next = { ...el, w: Math.round(Math.max(2, el.w + dx) * 100) / 100 };
    const cur = designRef.current;
    setDesignNow({
      ...cur,
      els: cur.els.map((x) => (x.id === d.id ? next : x)),
    });
  };
  const endDrag = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    setGuides({ x: null, y: null });
    /* Ook dit komt enkel van de tekening zelf. */
    if (canvasRef.current!.hasPointerCapture(e.pointerId)) canvasRef.current!.releasePointerCapture(e.pointerId);
    if (d?.moved) {
      setHistoryNow({
        past: [...historyRef.current.past, d.origin].slice(-MAX_HISTORY),
        future: [],
      });
      lastCommit.current = null;
    }
  };

  /* ---------- Toetsenbord ---------- */

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      /* Het doel van een toetsaanslag bestaat altijd (minstens het document). */
      const typing = (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === 'Escape') {
        if (typing) {
          t.blur();
          return;
        }
        if (selected) {
          setSelected(null);
          e.preventDefault();
        } else onClose?.();
        return;
      }
      if (typing) return;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (!selected) return;
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateEl(selected);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        removeEl(selected);
        return;
      }
      const step = e.shiftKey ? 2 : 0.5;
      const dir: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      const mv = dir[e.key];
      if (mv) {
        e.preventDefault();
        commit(
          (d) => ({
            ...d,
            els: d.els.map((x) => (x.id === selected ? moveEl(x, mv[0], mv[1]) : x)),
          }),
          `nudge:${selected}`,
        );
      }
    };
    /* In de capture-fase: het paneel eromheen mag Escape niet eerst opeten. */
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [selected, undo, redo, removeEl, duplicateEl, commit, onClose]);

  /* ---------- Afdrukken en downloaden ---------- */

  const issues = designIssues(design, boxes);
  const issueIds = new Set(issues.flatMap((i) => i.ids));
  const sheet = perA4(design.w, design.h);
  const dimLabel = `${fmtNum(design.w)} × ${fmtNum(design.h)} mm`;
  const fileBase = `etiket-${number}-${design.w}x${design.h}mm`;

  /* De verborgen exporttekening staat altijd in de pagina, dus er is altijd een SVG. */
  const serializeSvg = () => new XMLSerializer().serializeToString(exportRef.current!);
  const downloadSvg = () => {
    const xml = serializeSvg();
    const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileBase}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const downloadPng = async () => {
    const xml = serializeSvg();
    setDownloading(true);
    try {
      const blobUrl = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
      const img = await loadImage(blobUrl);
      const px = (mm: number) => Math.round((mm / 25.4) * 300);
      const canvas = document.createElement('canvas');
      canvas.width = px(design.w);
      canvas.height = px(design.h);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/png');
        a.download = `${fileBase}.png`;
        a.click();
      }
      URL.revokeObjectURL(blobUrl);
    } catch {
      pushToast({
        message: nl ? 'De PNG kon niet gemaakt worden. Probeer de SVG.' : 'The PNG could not be made. Try the SVG.',
        tone: 'bad',
      });
    } finally {
      setDownloading(false);
    }
  };
  const printLabels = () => {
    setSelected(null);
    document.body.dataset.printingLabel = '1';
    const cleanup = () => {
      delete document.body.dataset.printingLabel;
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 1500);
    }, 30);
  };

  const art = (style?: React.CSSProperties) => <LabelArt design={design} values={values} qrPath={qrPath} qrSize={qrSize} logo={logo} style={style} />;

  const printSheet = mounted
    ? createPortal(
        <div data-label-print="1" aria-hidden="true">
          <style>{mode === 'roll' ? `@page { size: ${design.w}mm ${design.h}mm; margin: 0; }` : '@page { size: A4; margin: 10mm; }'}</style>
          {mode === 'roll' ? (
            Array.from({ length: copies }, (_, i) => (
              <div
                key={i}
                style={{
                  width: `${design.w}mm`,
                  height: `${design.h}mm`,
                  breakAfter: i < copies - 1 ? 'page' : 'auto',
                  overflow: 'hidden',
                }}
              >
                {art({ display: 'block' })}
              </div>
            ))
          ) : (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '3mm',
                alignContent: 'flex-start',
                padding: '0.5mm',
              }}
            >
              {Array.from({ length: copies }, (_, i) => (
                <div
                  key={i}
                  style={{
                    width: `${design.w}mm`,
                    height: `${design.h}mm`,
                    outline: '0.1mm dashed #bbb',
                    breakInside: 'avoid',
                  }}
                >
                  {art({ display: 'block' })}
                </div>
              ))}
            </div>
          )}
        </div>,
        document.body,
      )
    : null;

  /* ---------- Selectie en hulplijnen bovenop het etiket ---------- */

  const px = (n: number) => n / scale;
  const selBox = sel && !sel.hidden ? boxes[sel.id] : null;
  const overlay = (
    <g pointerEvents="none">
      {Object.entries(boxes).map(([id, b]) =>
        issueIds.has(id) && id !== selected ? (
          <rect
            key={`i${id}`}
            x={b.x - px(3)}
            y={b.y - px(3)}
            width={b.w + px(6)}
            height={b.h + px(6)}
            fill="none"
            style={{ stroke: 'var(--color-danger)' }}
            strokeWidth={px(1)}
            strokeDasharray={`${px(4)} ${px(3)}`}
          />
        ) : null,
      )}
      {hovered && hovered !== selected && boxes[hovered] && (
        <rect
          x={boxes[hovered].x - px(3)}
          y={boxes[hovered].y - px(3)}
          width={boxes[hovered].w + px(6)}
          height={boxes[hovered].h + px(6)}
          fill="none"
          style={{ stroke: 'var(--color-accent)' }}
          strokeOpacity={0.5}
          strokeWidth={px(1)}
        />
      )}
      {guides.x != null && <line x1={guides.x} x2={guides.x} y1={-px(14)} y2={design.h + px(14)} stroke="#d1338a" strokeWidth={px(1)} />}
      {guides.y != null && <line y1={guides.y} y2={guides.y} x1={-px(14)} x2={design.w + px(14)} stroke="#d1338a" strokeWidth={px(1)} />}
      {selBox && (
        <>
          <rect
            x={selBox.x - px(3)}
            y={selBox.y - px(3)}
            width={selBox.w + px(6)}
            height={selBox.h + px(6)}
            fill="none"
            style={{ stroke: 'var(--color-accent)' }}
            strokeWidth={px(1.5)}
          />
          <rect
            x={selBox.x + selBox.w + px(3) - px(5)}
            y={selBox.y + selBox.h + px(3) - px(5)}
            width={px(10)}
            height={px(10)}
            rx={px(2)}
            fill="#fff"
            style={{ stroke: 'var(--color-accent)', cursor: 'nwse-resize' }}
            strokeWidth={px(1.5)}
            pointerEvents="all"
            onPointerDown={(e) => beginDrag(e, sel!.id, 'resize')}
          />
        </>
      )}
    </g>
  );

  const bind = (el: LabelEl) => ({
    ref: (node: SVGGElement | null) => {
      nodes.current[el.id] = node;
    },
    style: { cursor: 'move' } as React.CSSProperties,
    onPointerDown: (e: React.PointerEvent<SVGGElement>) => beginDrag(e, el.id, 'move'),
    onPointerEnter: () => setHovered(el.id),
    onPointerLeave: () => setHovered((h) => (h === el.id ? null : h)),
    onDoubleClick: () => {
      if (el.kind === 'text') setTimeout(() => textRef.current?.focus(), 0);
      if (el.kind === 'logo') fileRef.current?.click();
    },
  });

  /* ---------- Paneel ---------- */

  /* De veldknoppen staan alleen in het tekstpaneel, dus het gekozen onderdeel is altijd een tekst. */
  const insertToken = (sel: TextEl, token: string) => {
    const ta = textRef.current;
    const local = toLocalTokens(sel.text, nl);
    const ins = `{${nl ? TOKEN_NAMES[token as keyof typeof TOKEN_NAMES].nl : token}}`;
    const at = ta && document.activeElement === ta ? ta.selectionStart : local.length;
    const end = ta && document.activeElement === ta ? ta.selectionEnd : local.length;
    const next = local.slice(0, at) + ins + local.slice(end);
    updateEl(sel.id, { text: fromLocalTokens(next) });
    setTimeout(() => {
      ta?.focus();
      ta?.setSelectionRange(at + ins.length, at + ins.length);
    }, 0);
  };

  const elIcon = (el: LabelEl) =>
    el.kind === 'qr' ? (
      <QrCode className="size-3.5" aria-hidden="true" />
    ) : el.kind === 'logo' ? (
      <ImageIcon className="size-3.5" aria-hidden="true" />
    ) : el.kind === 'line' ? (
      <SeparatorHorizontal className="size-3.5" aria-hidden="true" />
    ) : (
      <Type className="size-3.5" aria-hidden="true" />
    );

  const themeName: Record<LabelTheme, string> = {
    paper: nl ? 'Papier' : 'Paper',
    kraft: 'Kraft',
    dark: nl ? 'Atelier' : 'Atelier',
  };

  const labelPanel = (
    <div className="space-y-5">
      <Field label={nl ? 'Maat' : 'Size'} htmlFor="label-size">
        <Select
          id="label-size"
          value={sizeId}
          onChange={(e) => {
            const s = LABEL_SIZES.find((x) => x.id === e.target.value);
            if (s) setSize(s.w, s.h);
          }}
        >
          {LABEL_SIZES.map((s) => (
            <option key={s.id} value={s.id}>
              {nl ? s.nl : s.en} ({s.w} × {s.h} mm)
            </option>
          ))}
          <option value="custom">{nl ? 'Eigen maat' : 'Custom size'}</option>
        </Select>
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Input
              aria-label={nl ? 'Breedte in mm' : 'Width in mm'}
              inputMode="decimal"
              value={wText}
              onChange={(e) => setWText(e.target.value)}
              onBlur={(e) => commitDim('w', e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              className="!h-8 !pl-7 text-right tabular-nums"
            />
            <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-[11.5px] text-muted">{nl ? 'B' : 'W'}</span>
          </div>
          <button
            type="button"
            onClick={() => setSize(design.h, design.w)}
            title={nl ? 'Liggend of staand' : 'Landscape or portrait'}
            aria-label={nl ? 'Breedte en hoogte omwisselen' : 'Swap width and height'}
            className="grid size-8 shrink-0 place-items-center rounded-control text-[13px] text-muted transition-colors hover:bg-fill hover:text-ink"
          >
            ×
          </button>
          <div className="relative flex-1">
            <Input
              aria-label={nl ? 'Hoogte in mm' : 'Height in mm'}
              inputMode="decimal"
              value={hText}
              onChange={(e) => setHText(e.target.value)}
              onBlur={(e) => commitDim('h', e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              className="!h-8 !pl-7 text-right tabular-nums"
            />
            <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-[11.5px] text-muted">H</span>
          </div>
          <span className="text-[12px] text-muted">mm</span>
        </div>
        <p className="m-0 text-[12px] leading-snug text-muted">
          {sizeId === start.id ? (
            nl ? (
              `Past bij dit flesje van ${values.ml}.`
            ) : (
              `Fits this ${values.ml} bottle.`
            )
          ) : (
            <>
              {sizeId === 'custom' && (nl ? `Tussen ${LABEL_MM.min} en ${LABEL_MM.max} mm. ` : `Between ${LABEL_MM.min} and ${LABEL_MM.max} mm. `)}
              {nl ? `Voor ${values.ml} past ${start.nl.toLowerCase()}. ` : `For ${values.ml}, ${start.en.toLowerCase()} fits. `}
              <button type="button" onClick={() => setSize(start.w, start.h)} className="font-medium text-accent-ink hover:underline">
                {nl ? 'Gebruiken' : 'Use it'}
              </button>
            </>
          )}
        </p>
      </Field>

      <Field label={nl ? 'Achtergrond' : 'Background'}>
        <div className="flex gap-1.5" role="radiogroup" aria-label={nl ? 'Achtergrond' : 'Background'}>
          {(['paper', 'kraft', 'dark'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={design.theme === t}
              onClick={() => commit((d) => ({ ...d, theme: t }))}
              className={cx(
                'flex flex-1 items-center gap-2 rounded-control border px-2.5 py-1.5 text-[12.5px] transition-colors',
                design.theme === t ? 'border-accent bg-tint font-medium text-accent-ink' : 'border-line text-muted hover:text-ink',
              )}
            >
              <span className="size-3.5 shrink-0 rounded-full ring-1 ring-black/15" style={{ background: LABEL_PALETTE[t].bg }} />
              {themeName[t]}
            </button>
          ))}
        </div>
        <label className="flex cursor-pointer items-center gap-2 pt-1 text-[13px] text-ink">
          <input type="checkbox" checked={design.frame} onChange={(e) => commit((d) => ({ ...d, frame: e.target.checked }))} className="size-4 accent-[var(--blue)]" />
          {nl ? 'Dunne kaderlijn' : 'Thin frame line'}
        </label>
      </Field>

      <Field label={nl ? 'Op het etiket' : 'On the label'}>
        <ul className="m-0 list-none space-y-0.5 p-0">
          {design.els.map((el) => (
            <li key={el.id} className="group flex items-center gap-1 rounded-control pr-1 hover:bg-fill">
              <button
                type="button"
                onClick={() => !el.hidden && setSelected(el.id)}
                onPointerEnter={() => setHovered(el.id)}
                onPointerLeave={() => setHovered(null)}
                className={cx('flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-[13px]', el.hidden ? 'text-muted line-through decoration-muted/50' : 'text-ink')}
              >
                <span className="text-muted">{elIcon(el)}</span>
                <span className="truncate">{elName(el, nl)}</span>
              </button>
              <button
                type="button"
                onClick={() => updateEl(el.id, { hidden: !el.hidden })}
                aria-label={el.hidden ? (nl ? `${elName(el, nl)} tonen` : `Show ${elName(el, nl)}`) : nl ? `${elName(el, nl)} verbergen` : `Hide ${elName(el, nl)}`}
                className="grid size-7 place-items-center rounded-[6px] text-muted hover:bg-solid hover:text-ink"
              >
                {el.hidden ? <EyeOff className="size-3.5" aria-hidden="true" /> : <Eye className="size-3.5" aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-3 gap-1.5 pt-1">
          <Button size="sm" variant="secondary" onClick={addText} className="justify-center">
            <Type className="size-3.5" aria-hidden="true" />
            {nl ? 'Tekst' : 'Text'}
          </Button>
          <Button size="sm" variant="secondary" onClick={addLogo} className="justify-center">
            <ImageIcon className="size-3.5" aria-hidden="true" />
            Logo
          </Button>
          <Button size="sm" variant="secondary" onClick={addLine} className="justify-center">
            <SeparatorHorizontal className="size-3.5" aria-hidden="true" />
            {nl ? 'Lijn' : 'Line'}
          </Button>
        </div>
      </Field>

      <div className="flex flex-wrap gap-1.5 border-t border-line pt-4">
        <Button size="sm" variant="quiet" onClick={relayout}>
          <RotateCcw className="size-3.5" aria-hidden="true" />
          {nl ? 'Opnieuw schikken' : 'Rearrange'}
        </Button>
        <Button size="sm" variant="quiet" onClick={saveTemplate} title={nl ? 'Nieuwe etiketten starten met dit ontwerp' : 'New labels start from this design'}>
          <Save className="size-3.5" aria-hidden="true" />
          {nl ? 'Als standaard bewaren' : 'Save as default'}
        </Button>
      </div>
    </div>
  );

  const posFields = (el: LabelEl) => (
    <div className="grid grid-cols-2 gap-2">
      {(['x', 'y'] as const).map((k) => (
        <div key={k} className="relative">
          <Input
            aria-label={k === 'x' ? (nl ? 'Afstand van links in mm' : 'Distance from left in mm') : nl ? 'Afstand van boven in mm' : 'Distance from top in mm'}
            inputMode="decimal"
            key={`${el.id}${k}${el[k]}`}
            defaultValue={fmtNum(Math.round(el[k] * 10) / 10)}
            onBlur={(e) => {
              const n = Number(e.target.value.replace(',', '.'));
              if (Number.isFinite(n)) updateEl(el.id, { [k]: n } as Partial<LabelEl>);
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className="!h-8 !pl-7 text-right tabular-nums"
          />
          <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-[11.5px] text-muted">{k.toUpperCase()}</span>
        </div>
      ))}
    </div>
  );

  const elPanel = sel && (
    <div className="space-y-5">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="inline-flex items-center gap-1 rounded-control py-1 pr-2 text-[12.5px] font-medium text-muted hover:text-ink"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {nl ? 'Etiket' : 'Label'}
        </button>
        <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink">{elName(sel, nl)}</span>
        {sel.kind !== 'qr' && (
          <Button
            size="sm"
            variant="quiet"
            onClick={() => duplicateEl(sel.id)}
            aria-label={nl ? 'Dupliceren' : 'Duplicate'}
            title={nl ? 'Dupliceren (Ctrl+D)' : 'Duplicate (Ctrl+D)'}
          >
            <Copy className="size-3.5" aria-hidden="true" />
          </Button>
        )}
        <Button
          size="sm"
          variant="quiet"
          onClick={() => removeEl(sel.id)}
          aria-label={BUILTIN.has(sel.id) ? (nl ? 'Verbergen' : 'Hide') : nl ? 'Verwijderen' : 'Delete'}
          title={BUILTIN.has(sel.id) ? (nl ? 'Verbergen' : 'Hide') : nl ? 'Verwijderen' : 'Delete'}
        >
          {BUILTIN.has(sel.id) ? <EyeOff className="size-3.5" aria-hidden="true" /> : <Trash2 className="size-3.5" aria-hidden="true" />}
        </Button>
      </div>

      {sel.kind === 'text' && (
        <>
          <Field label={nl ? 'Tekst' : 'Text'} htmlFor="label-text" hint={nl ? 'Velden tussen accolades vullen we per batch in.' : 'Fields in braces are filled in per batch.'}>
            <Textarea
              id="label-text"
              ref={textRef}
              rows={2}
              value={toLocalTokens(sel.text, nl)}
              onChange={(e) => updateEl(sel.id, { text: fromLocalTokens(e.target.value) }, `text:${sel.id}`)}
              className="min-h-0 resize-y text-[13.5px]"
            />
            <div className="flex flex-wrap gap-1">
              {TOKENS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insertToken(sel, t)}
                  className="rounded-full border border-line px-2 py-0.5 text-[11.5px] text-muted transition-colors hover:border-accent/40 hover:text-accent-ink"
                >
                  + {nl ? TOKEN_NAMES[t].nl : TOKEN_NAMES[t].en}
                </button>
              ))}
            </div>
          </Field>
          <Field label={nl ? 'Lettertype' : 'Typeface'}>
            <div className="grid grid-cols-3 gap-1 rounded-[9px] bg-fill p-0.5" role="group" aria-label={nl ? 'Lettertype' : 'Typeface'}>
              {(['sans', 'serif', 'mono'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={sel.font === f}
                  onClick={() => updateEl(sel.id, { font: f })}
                  style={{ fontFamily: LABEL_FONTS[f] }}
                  className="h-8 rounded-[7px] text-[14px] text-muted transition-colors aria-pressed:bg-solid aria-pressed:text-ink aria-pressed:shadow-soft"
                >
                  {f === 'sans' ? 'Sans' : f === 'serif' ? 'Serif' : 'Mono'}
                </button>
              ))}
            </div>
            <Segmented
              value={String(sel.weight) as '400' | '600' | '700'}
              onChange={(v) => updateEl(sel.id, { weight: Number(v) as 400 | 600 | 700 })}
              label={nl ? 'Dikte' : 'Weight'}
              options={[
                { value: '400', label: nl ? 'Normaal' : 'Regular' },
                { value: '600', label: nl ? 'Half vet' : 'Semibold' },
                { value: '700', label: nl ? 'Vet' : 'Bold' },
              ]}
            />
          </Field>
          <Field
            label={nl ? 'Grootte' : 'Size'}
            hint={sel.size < 1.05 ? (nl ? 'Kleiner dan 3 pt is op papier moeilijk te lezen.' : 'Smaller than 3 pt is hard to read on paper.') : undefined}
          >
            <Stepper
              value={sel.size * PT}
              onChange={(pt) => updateEl(sel.id, { size: Math.round((pt / PT) * 100) / 100 }, `size:${sel.id}`)}
              step={0.5}
              min={2}
              max={170}
              unit="pt"
              label={nl ? 'Lettergrootte' : 'Font size'}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={nl ? 'Uitlijning' : 'Alignment'}>
              <div className="inline-flex rounded-[9px] bg-fill p-0.5" role="group" aria-label={nl ? 'Uitlijning' : 'Alignment'}>
                <IconToggle pressed={sel.align === 'start'} onClick={() => updateEl(sel.id, { align: 'start' })} label={nl ? 'Links' : 'Left'}>
                  <AlignLeft className="size-4" aria-hidden="true" />
                </IconToggle>
                <IconToggle pressed={sel.align === 'middle'} onClick={() => updateEl(sel.id, { align: 'middle' })} label={nl ? 'Midden' : 'Center'}>
                  <AlignCenter className="size-4" aria-hidden="true" />
                </IconToggle>
                <IconToggle pressed={sel.align === 'end'} onClick={() => updateEl(sel.id, { align: 'end' })} label={nl ? 'Rechts' : 'Right'}>
                  <AlignRight className="size-4" aria-hidden="true" />
                </IconToggle>
              </div>
            </Field>
            <Field label={nl ? 'Kleur' : 'Colour'}>
              <Segmented
                value={sel.tone}
                onChange={(v) => updateEl(sel.id, { tone: v })}
                label={nl ? 'Kleur' : 'Colour'}
                options={[
                  { value: 'ink', label: nl ? 'Inkt' : 'Ink' },
                  { value: 'muted', label: nl ? 'Grijs' : 'Grey' },
                ]}
              />
            </Field>
          </div>
          <Field label={nl ? 'Letterafstand' : 'Letter spacing'} htmlFor="label-track">
            <div className="flex items-center gap-3">
              <input
                id="label-track"
                type="range"
                min={-0.05}
                max={0.4}
                step={0.01}
                value={sel.track}
                onChange={(e) => updateEl(sel.id, { track: Number(e.target.value) }, `track:${sel.id}`)}
                className="flex-1 accent-[var(--blue)]"
              />
              <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[13px] text-ink">
                <input type="checkbox" checked={sel.caps} onChange={(e) => updateEl(sel.id, { caps: e.target.checked })} className="size-4 accent-[var(--blue)]" />
                {nl ? 'Hoofdletters' : 'Capitals'}
              </label>
            </div>
          </Field>
        </>
      )}

      {sel.kind === 'qr' && (
        <Field
          label={nl ? 'Grootte' : 'Size'}
          hint={
            sel.size < QR_MIN_MM
              ? nl
                ? 'Onder 1 cm scant een telefoon de code slecht.'
                : 'Below 1 cm a phone struggles to scan it.'
              : nl
                ? 'Leidt naar de pagina met geurnoten en ingrediënten.'
                : 'Links to the page with notes and ingredients.'
          }
        >
          <Stepper
            value={sel.size}
            onChange={(n) => updateEl(sel.id, { size: n }, `size:${sel.id}`)}
            step={0.5}
            min={3}
            max={Math.min(design.w, design.h)}
            unit="mm"
            label={nl ? 'QR-grootte' : 'QR size'}
          />
        </Field>
      )}

      {sel.kind === 'logo' && (
        <>
          <div className="grid place-items-center rounded-control border border-line p-3" style={{ background: LABEL_PALETTE[design.theme].bg }}>
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" className="max-h-16 max-w-full object-contain" />
            ) : (
              <span className="text-[12.5px] text-muted">{nl ? 'Nog geen logo gekozen' : 'No logo chosen yet'}</span>
            )}
          </div>
          <Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()} className="w-full justify-center">
            <ImageIcon className="size-3.5" aria-hidden="true" />
            {logo ? (nl ? 'Ander logo kiezen' : 'Choose another logo') : nl ? 'Logo kiezen' : 'Choose logo'}
          </Button>
          <Field
            label={nl ? 'Breedte' : 'Width'}
            hint={nl ? 'De hoogte schaalt mee. Je logo wordt in deze browser onthouden.' : 'The height follows. Your logo is remembered in this browser.'}
          >
            <Stepper
              value={sel.w}
              onChange={(n) =>
                updateEl(
                  sel.id,
                  {
                    w: n,
                    h: Math.round((n / (sel.w / sel.h)) * 100) / 100,
                  } as Partial<LabelEl>,
                  `size:${sel.id}`,
                )
              }
              step={0.5}
              min={2}
              max={design.w}
              unit="mm"
              label={nl ? 'Logobreedte' : 'Logo width'}
            />
          </Field>
        </>
      )}

      {sel.kind === 'line' && (
        <Field label={nl ? 'Lengte' : 'Length'}>
          <Stepper
            value={sel.w}
            onChange={(n) => updateEl(sel.id, { w: n } as Partial<LabelEl>, `size:${sel.id}`)}
            step={1}
            min={2}
            max={design.w}
            unit="mm"
            label={nl ? 'Lijnlengte' : 'Line length'}
          />
        </Field>
      )}

      <Field
        label={nl ? 'Plaats in mm' : 'Position in mm'}
        hint={nl ? 'Of sleep op het etiket. Pijltjestoetsen schuiven 0,5 mm, met Shift 2 mm.' : 'Or drag on the label. Arrow keys nudge 0.5 mm, with Shift 2 mm.'}
      >
        {posFields(sel)}
      </Field>
    </div>
  );

  const issueText = (kind: string) =>
    kind === 'qr-small'
      ? nl
        ? 'De QR-code is kleiner dan 1 cm en scant dan slecht.'
        : 'The QR code is smaller than 1 cm and scans poorly.'
      : kind === 'text-small'
        ? nl
          ? 'Er staat tekst kleiner dan 3 pt; die is moeilijk leesbaar.'
          : 'Some text is smaller than 3 pt and hard to read.'
        : nl
          ? 'Iets valt (deels) buiten het etiket en wordt afgesneden.'
          : 'Something falls (partly) outside the label and gets cut off.';

  const headTitle = productName || number;

  return (
    <div className={cx('flex min-h-0 flex-col bg-solid', embedded ? 'h-full' : 'h-[calc(100dvh-170px)] min-h-[620px] overflow-hidden rounded-card border border-line')}>
      {printSheet}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          width: 0,
          height: 0,
          overflow: 'hidden',
        }}
      >
        <LabelArt ref={exportRef} design={design} values={values} qrPath={qrPath} qrSize={qrSize} logo={logo} />
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="sr-only"
        tabIndex={-1}
        aria-label={L.bLogoUpload ?? (nl ? 'Logo uploaden' : 'Upload logo')}
        onChange={(e) => void onLogoFile(e.target.files?.[0])}
      />

      {/* Kopbalk */}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-2.5">
        {!embedded && (
          <Link href={`/app/batches/${batchId}`} className="grid size-8 place-items-center rounded-control text-muted hover:bg-fill hover:text-ink" aria-label={L.pubBackToBatch}>
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Link>
        )}
        <div className="min-w-0 flex-1">
          {/* Op de eigen etiketpagina is dit de paginatitel (h1); in het venster een kop van het venster. */}
          {embedded ? (
            <h2 id="label-dialog-title" className="m-0 truncate text-[15px] font-semibold text-ink">
              {nl ? `Etiket voor ${headTitle}` : `Label for ${headTitle}`}
            </h2>
          ) : (
            <h1 id="label-dialog-title" className="m-0 truncate text-[15px] font-semibold text-ink">
              {nl ? `Etiket voor ${headTitle}` : `Label for ${headTitle}`}
            </h1>
          )}
          <p className="m-0 truncate text-[12px] text-muted tabular-nums">{number}</p>
        </div>
        <div className="flex items-center gap-0.5">
          <Button
            size="sm"
            variant="quiet"
            onClick={undo}
            disabled={!history.past.length}
            aria-label={nl ? 'Ongedaan maken' : 'Undo'}
            title={nl ? 'Ongedaan maken (Ctrl+Z)' : 'Undo (Ctrl+Z)'}
          >
            <Undo2 className="size-4" aria-hidden="true" />
          </Button>
          <Button
            size="sm"
            variant="quiet"
            onClick={redo}
            disabled={!history.future.length}
            aria-label={nl ? 'Opnieuw' : 'Redo'}
            title={nl ? 'Opnieuw (Ctrl+Shift+Z)' : 'Redo (Ctrl+Shift+Z)'}
          >
            <Redo2 className="size-4" aria-hidden="true" />
          </Button>
        </div>
        <div className="max-sm:hidden">
          <Segmented
            value={zoom}
            onChange={setZoom}
            label={nl ? 'Zoom' : 'Zoom'}
            options={[
              { value: 'fit', label: nl ? 'Passend' : 'Fit' },
              { value: 'real', label: nl ? 'Ware grootte' : 'Actual size' },
            ]}
          />
        </div>
        <ButtonLink href={publicUrl} target="_blank" variant="quiet" size="sm" className="max-sm:hidden">
          {L.lblViewQr}
          <ExternalLink className="size-3.5" aria-hidden="true" />
        </ButtonLink>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-full text-muted transition-colors hover:bg-fill hover:text-ink"
            aria-label={nl ? 'Sluiten' : 'Close'}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </header>

      <div className="grid min-h-0 flex-1 grid-rows-[minmax(300px,55dvh)_auto] max-lg:overflow-y-auto lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-1">
        {/* Werkruimte */}
        <div
          ref={areaRef}
          className="relative min-h-0 overflow-auto bg-fill/50 select-none [background-image:radial-gradient(color-mix(in_oklab,var(--color-muted)_22%,transparent)_1px,transparent_1px)] [background-size:16px_16px]"
          onPointerDown={() => setSelected(null)}
        >
          <div
            className="flex min-h-full min-w-full items-center justify-center p-14"
            style={{
              width: zoom === 'real' ? design.w * scale + 112 : undefined,
            }}
          >
            <div className="relative" style={{ width: design.w * scale, height: design.h * scale }}>
              <Ruler length={design.w} scale={scale} side="top" mark={selBox ? [selBox.x, selBox.x + selBox.w] : null} />
              <Ruler length={design.h} scale={scale} side="left" mark={selBox ? [selBox.y, selBox.y + selBox.h] : null} />
              <LabelArt
                ref={canvasRef}
                design={design}
                values={values}
                qrPath={qrPath}
                qrSize={qrSize}
                logo={logo}
                title={`${headTitle}, ${dimLabel}`}
                className="touch-none shadow-[0_1px_2px_rgba(0,0,0,.08),0_8px_28px_-6px_rgba(0,0,0,.22)] select-none"
                style={{
                  width: design.w * scale,
                  height: design.h * scale,
                  display: 'block',
                }}
                bind={bind}
                overlay={overlay}
                svgProps={{
                  onPointerMove: onMove,
                  onPointerUp: endDrag,
                  onPointerCancel: endDrag,
                }}
              />
              <div className="absolute top-full right-0 left-0 mt-2.5 text-center text-[12px] text-muted tabular-nums">{dimLabel}</div>
            </div>
          </div>

          {issues.length > 0 && (
            <div className="pointer-events-none absolute top-3 left-3 max-w-[min(420px,calc(100%-24px))] space-y-1.5">
              {issues.map((i) => (
                <p key={i.kind} className="m-0 flex items-start gap-2 rounded-control border border-warn/30 bg-solid/95 px-3 py-2 text-[12.5px] text-ink shadow-soft">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warn-ink" aria-hidden="true" />
                  {issueText(i.kind)}
                </p>
              ))}
            </div>
          )}
          {!selected && (
            <p className="pointer-events-none absolute right-0 bottom-3 left-0 m-0 px-4 text-center text-[12px] text-muted max-lg:hidden">
              {nl ? 'Klik een onderdeel aan om het te wijzigen, of sleep het naar een andere plek.' : 'Click a part to change it, or drag it somewhere else.'}
            </p>
          )}
        </div>

        {/* Paneel */}
        <aside className="flex min-h-0 flex-col border-line max-lg:border-t lg:border-l">
          <div className="min-h-0 flex-1 p-4 lg:overflow-y-auto">{elPanel || labelPanel}</div>

          <div className="space-y-2.5 border-t border-line bg-solid p-4 max-lg:sticky max-lg:bottom-0 lg:bg-fill/30">
            <div className="flex items-center justify-between gap-2">
              <Segmented
                value={mode}
                onChange={setMode}
                label={nl ? 'Afdrukken op' : 'Print on'}
                options={[
                  { value: 'sheet', label: nl ? 'A4-vel' : 'A4 sheet' },
                  {
                    value: 'roll',
                    label: nl ? 'Labelprinter' : 'Label printer',
                  },
                ]}
              />
              <div className="flex items-center" role="group" aria-label={nl ? 'Aantal etiketten' : 'Number of labels'}>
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
                  className="!h-7 !w-11 !px-1 text-center tabular-nums"
                />
                <Button size="sm" variant="quiet" onClick={() => setCopies((c) => Math.min(MAX_COPIES, c + 1))} aria-label={nl ? 'Eén meer' : 'One more'}>
                  <Plus className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
            <p className="m-0 text-[12px] leading-snug text-muted">
              {mode === 'sheet'
                ? nl
                  ? `${sheet.total} per A4 met kniplijnen${copies > sheet.total ? `, ${Math.ceil(copies / sheet.total)} vellen` : ''}. Druk af op schaal 100%.`
                  : `${sheet.total} per A4 with cut lines${copies > sheet.total ? `, ${Math.ceil(copies / sheet.total)} sheets` : ''}. Print at 100% scale.`
                : nl
                  ? `Eén per pagina van ${dimLabel}. Kies die papiermaat bij je labelprinter.`
                  : `One per ${dimLabel} page. Choose that paper size for your label printer.`}
            </p>
            <div className="flex gap-1.5">
              <Button variant="primary" className="flex-1 justify-center" onClick={printLabels}>
                <Printer className="size-4" aria-hidden="true" />
                {copies === 1 ? (nl ? 'Afdrukken' : 'Print') : nl ? `${copies} afdrukken` : `Print ${copies}`}
              </Button>
              <Button variant="secondary" onClick={downloadPng} aria-busy={downloading} title={nl ? 'PNG op 300 dpi, echte maat' : 'PNG at 300 dpi, actual size'}>
                <Download className="size-3.5" aria-hidden="true" />
                PNG
              </Button>
              <Button variant="secondary" onClick={downloadSvg} title={nl ? 'SVG in echte maat, om verder te bewerken' : 'SVG at actual size, for further editing'}>
                SVG
              </Button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
