'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Input, cx } from '@/components/ui';

export interface PickerOption {
  id: string;
  name: string;
  dilutionPct: number;
  odor?: string | null;
  family?: string | null;
}

interface MaterialPickerProps {
  id?: string;
  value: string;
  options: PickerOption[];
  onChange: (id: string) => void;
  placeholder: string;
  empty: string;
  nameLabel?: string;
  scentLabel?: string;
}

export default function MaterialPicker({
  id,
  value,
  options,
  onChange,
  placeholder,
  empty,
  nameLabel,
  scentLabel,
}: MaterialPickerProps) {
  const selected = options.find((option) => option.id === value);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'name' | 'scent'>('name');
  const [box, setBox] = useState<{ left: number; top: number; width: number } | null>(null);
  const field = useRef<HTMLDivElement>(null);
  const popover = useRef<HTMLDivElement>(null);

  /* Het menu hangt aan body met vaste coördinaten: geen clipping door tabellen en geen strijd om z-index. */
  const place = () => {
    const rect = field.current?.getBoundingClientRect();
    if (!rect) return;
    const below = rect.bottom + 4;
    const top = below + 250 > window.innerHeight ? Math.max(8, rect.top - 254) : below;
    setBox({ left: rect.left, top, width: Math.max(rect.width, 240) });
  };

  useEffect(() => {
    if (!open) return;
    place();
    const away = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!field.current?.contains(target) && !popover.current?.contains(target)) {
        setOpen(false);
        setQuery('');
      }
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

  const scentable = Boolean(scentLabel) && options.some((option) => option.odor || option.family);
  const list = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return options.slice(0, 8);
    const nameHit = (option: PickerOption) => option.name.toLowerCase().includes(term);
    if (mode === 'name' || !scentable) return options.filter(nameHit).slice(0, 8);
    /* Op geur zoeken: naam blijft eerst, daarna wat naar die geur ruikt. Zo vind je ook stoffen die anders heten. */
    return [
      ...options.filter(nameHit),
      ...options.filter((option) => !nameHit(option) && `${option.odor ?? ''} ${option.family ?? ''}`.toLowerCase().includes(term)),
    ].slice(0, 8);
  }, [options, query, mode, scentable]);

  const choose = (option: PickerOption) => {
    onChange(option.id);
    setQuery('');
    setOpen(false);
  };

  return (
    <div className="relative" ref={field}>
      <Input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder={placeholder}
        value={open ? query : (selected?.name ?? '')}
        onFocus={() => {
          setOpen(true);
          setQuery('');
        }}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setOpen(false);
            setQuery('');
          }
          if (event.key === 'Enter' && open && list[0]) {
            event.preventDefault();
            choose(list[0]);
          }
        }}
      />
      {open &&
        box &&
        createPortal(
          <div
            ref={popover}
            className="overflow-hidden rounded-card border border-line bg-solid shadow-lift"
            style={{ position: 'fixed', left: box.left, top: box.top, minWidth: box.width, maxWidth: 360 }}
          >
            {scentable && (
              <div className="flex gap-1 border-b border-line p-1.5" role="group" aria-label={scentLabel}>
                {(['name', 'scent'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={mode === option}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => setMode(option)}
                    className="rounded-full border border-line px-2.5 py-0.5 text-[12px] text-muted aria-pressed:border-transparent aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-white"
                  >
                    {option === 'name' ? nameLabel : scentLabel}
                  </button>
                ))}
              </div>
            )}
            <ul role="listbox" className="m-0 max-h-[220px] list-none overflow-auto p-1">
              {list.length ? (
                list.map((option) => (
                  <li key={option.id} role="option" aria-selected={option.id === value}>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => choose(option)}
                      className="block w-full rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-fill focus-visible:bg-fill"
                    >
                      {option.name}
                      {option.dilutionPct < 100 ? <span className="text-muted"> · {option.dilutionPct}%</span> : null}
                      {(option.odor || option.family) && (
                        <small className={cx('block text-[12px] leading-snug', mode === 'scent' ? 'text-muted' : 'hidden')}>
                          {option.odor || option.family}
                        </small>
                      )}
                    </button>
                  </li>
                ))
              ) : (
                <li className="px-2 py-1.5 text-muted">{empty}</li>
              )}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  );
}
