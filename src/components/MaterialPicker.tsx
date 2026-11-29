'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface PickerOption { id: string; name: string; dilutionPct: number }

export default function MaterialPicker({ id, value, options, onChange, placeholder, empty }: {
  id?: string; value: string; options: PickerOption[]; onChange: (id: string) => void; placeholder: string; empty: string;
}) {
  const sel = options.find((o) => o.id === value);
  const [open, setOpen] = useState(false); const [q, setQ] = useState('');
  const [box, setBox] = useState<{ left: number; top: number; width: number } | null>(null);
  const field = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  /* Het menu hangt aan body met vaste coördinaten: geen clipping door tabellen en geen strijd om z-index. */
  const place = () => {
    const r = field.current?.getBoundingClientRect();
    if (!r) return;
    const below = r.bottom + 4;
    const top = below + 240 > window.innerHeight ? Math.max(8, r.top - 244) : below;
    setBox({ left: r.left, top, width: Math.max(r.width, 240) });
  };

  useEffect(() => {
    if (!open) return;
    place();
    const away = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!field.current?.contains(t) && !listRef.current?.contains(t)) { setOpen(false); setQ(''); }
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

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (term ? options.filter((o) => o.name.toLowerCase().includes(term)) : options).slice(0, 8);
  }, [options, q]);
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
        <ul ref={listRef} className="picker-list" role="listbox" style={{ position: 'fixed', left: box.left, top: box.top, minWidth: box.width, zIndex: 1000 }}>
          {list.length ? list.map((o) => (
            <li key={o.id} role="option" aria-selected={o.id === value}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => choose(o)}>
                {o.name}{o.dilutionPct < 100 ? <span className="slate"> · {o.dilutionPct}%</span> : null}
              </button>
            </li>
          )) : <li className="slate" style={{ padding: '6px 8px' }}>{empty}</li>}
        </ul>,
        document.body,
      )}
    </div>
  );
}
