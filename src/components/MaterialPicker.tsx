'use client';
import { useEffect, useMemo, useRef, useState } from 'react';

export interface PickerOption { id: string; name: string; dilutionPct: number }

export default function MaterialPicker({ id, value, options, onChange, placeholder, empty }: {
  id?: string; value: string; options: PickerOption[]; onChange: (id: string) => void; placeholder: string; empty: string;
}) {
  const sel = options.find((o) => o.id === value);
  const [open, setOpen] = useState(false); const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);
  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (term ? options.filter((o) => o.name.toLowerCase().includes(term)) : options).slice(0, 8);
  }, [options, q]);
  const choose = (o: PickerOption) => { onChange(o.id); setQ(''); setOpen(false); };
  return (
    <div className="picker" ref={box}>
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
      {open && (
        <ul className="picker-list" role="listbox">
          {list.length ? list.map((o) => (
            <li key={o.id} role="option" aria-selected={o.id === value}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => choose(o)}>
                {o.name}{o.dilutionPct < 100 ? <span className="slate"> · {o.dilutionPct}%</span> : null}
              </button>
            </li>
          )) : <li className="slate" style={{ padding: '6px 8px' }}>{empty}</li>}
        </ul>
      )}
    </div>
  );
}
