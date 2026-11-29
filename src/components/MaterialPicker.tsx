'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface PickerOption { id: string; name: string; dilutionPct: number; odor?: string | null; family?: string | null }

export default function MaterialPicker({ id, value, options, onChange, placeholder, empty, nameLabel, scentLabel }: {
  id?: string; value: string; options: PickerOption[]; onChange: (id: string) => void; placeholder: string; empty: string; nameLabel?: string; scentLabel?: string;
}) {
  const sel = options.find((o) => o.id === value);
  const [open, setOpen] = useState(false); const [q, setQ] = useState('');
  const [mode, setMode] = useState<'name' | 'scent'>('name');
  const [box, setBox] = useState<{ left: number; top: number; width: number } | null>(null);
  const field = useRef<HTMLDivElement>(null); const popRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  /* Het menu hangt aan body met vaste coördinaten: geen clipping door tabellen en geen strijd om z-index. */
  const place = () => {
    const r = field.current?.getBoundingClientRect();
    if (!r) return;
    const below = r.bottom + 4;
    const top = below + 250 > window.innerHeight ? Math.max(8, r.top - 254) : below;
    setBox({ left: r.left, top, width: Math.max(r.width, 240) });
  };

  useEffect(() => {
    if (!open) return;
    place();
    const away = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!field.current?.contains(t) && !popRef.current?.contains(t)) { setOpen(false); setQ(''); }
    };
    document.addEventListener('mousedown', away);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('mousedown', away);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open]);

  const scentable = !!scentLabel && options.some((o) => o.odor || o.family);
  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return options.slice(0, 8);
    const nameHit = (o: PickerOption) => o.name.toLowerCase().includes(term);
    if (mode === 'name' || !scentable) return options.filter(nameHit).slice(0, 8);
    /* Op geur zoeken: naam blijft eerst, daarna wat naar die geur ruikt. Zo vind je ook stoffen die anders heten. */
    return [
      ...options.filter(nameHit),
      ...options.filter((o) => !nameHit(o) && `${o.odor ?? ''} ${o.family ?? ''}`.toLowerCase().includes(term)),
    ].slice(0, 8);
  }, [options, q, mode, scentable]);
  const choose = (o: PickerOption) => { onChange(o.id); setQ(''); setOpen(false); };

  return (
    <div className="picker" ref={field}>
      <input
        id={id} type="text" role="combobox" aria-expanded={open} aria-autocomplete="list" autoComplete="off"
        placeholder={placeholder} value={open ? q : (sel?.name ?? '')}
        onFocus={() => { setOpen(true); setQ(''); }}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { setOpen(false); setQ(''); }
          if (e.key === 'Enter' && open && list[0]) { e.preventDefault(); choose(list[0]); }
        }}
      />
      {open && box && createPortal(
        <div ref={popRef} className="picker-pop" style={{ position: 'fixed', left: box.left, top: box.top, minWidth: box.width, maxWidth: 360 }}>
          {scentable && (
            <div className="picker-modes" role="group" aria-label={scentLabel}>
              <button type="button" aria-pressed={mode === 'name'} onMouseDown={(e) => e.preventDefault()} onClick={() => setMode('name')}>{nameLabel}</button>
              <button type="button" aria-pressed={mode === 'scent'} onMouseDown={(e) => e.preventDefault()} onClick={() => setMode('scent')}>{scentLabel}</button>
            </div>
          )}
          <ul ref={listRef} className="picker-list" role="listbox">
            {list.length ? list.map((o) => (
              <li key={o.id} role="option" aria-selected={o.id === value}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => choose(o)}>
                  {o.name}{o.dilutionPct < 100 ? <span className="slate"> · {o.dilutionPct}%</span> : null}
                  {mode === 'scent' && (o.odor || o.family) ? <small className="picker-odor">{o.odor || o.family}</small> : null}
                </button>
              </li>
            )) : <li className="slate" style={{ padding: '6px 8px' }}>{empty}</li>}
          </ul>
        </div>,
        document.body,
      )}
    </div>
  );
}
