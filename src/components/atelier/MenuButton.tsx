'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { buttonClass, cx } from '@/components/ui';

export interface MenuEntry {
  key: string;
  label: ReactNode;
  icon?: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  /** Een streepje boven dit item. */
  separator?: boolean;
  title?: string;
  /** Rood: afkeuren of verwijderen. */
  danger?: boolean;
}

/**
 * Knop met een klein menu eronder (zwevende laag). Pijltjes bewegen, Escape sluit en zet de focus terug op de knop.
 */
export function MenuButton({
  label,
  icon,
  items,
  disabled,
  align = 'start',
  size = 'sm',
  iconOnly = false,
}: {
  label: ReactNode;
  icon?: ReactNode;
  items: MenuEntry[];
  disabled?: boolean;
  align?: 'start' | 'end';
  size?: 'sm' | 'md';
  /** Het icoon zegt genoeg: geen pijltje. */
  iconOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  /* Only called while the menu is open (the effect below and the menu's own key handler), so the menu is mounted. */
  const entries = () => [...menu.current!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])')];

  useEffect(() => {
    if (!open) return;
    entries()[0]?.focus();
    const onDown = (event: MouseEvent) => {
      if (!wrap.current!.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) trigger.current!.focus();
  };

  const onKey = (event: React.KeyboardEvent) => {
    const list = entries();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      list[(at + 1) % list.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      list[(at - 1 + list.length) % list.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      list[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      list[list.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      close(false);
    }
  };

  return (
    <div ref={wrap} className="relative inline-flex">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
        className={buttonClass('secondary', size)}
      >
        {icon}
        {label}
        {!iconOnly && <ChevronDown className="size-3.5" aria-hidden="true" />}
      </button>
      {open && (
        <div
          ref={menu}
          id={id}
          role="menu"
          onKeyDown={onKey}
          className={cx(
            'card popover absolute top-[calc(100%+6px)] z-40 grid min-w-[220px] max-h-[60dvh] max-w-[calc(100vw-24px)] gap-0.5 overflow-y-auto rounded-card p-1.5 shadow-lift',
            align === 'end' ? 'right-0' : 'left-0',
          )}
        >
          {items.map((item) => (
            <div key={item.key} className={cx(item.separator && 'mt-1 border-t border-line pt-1')}>
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                title={item.title}
                onClick={() => {
                  close();
                  item.onSelect();
                }}
                className={cx(
                  'flex min-h-9 w-full items-center gap-2 rounded-control px-2.5 text-left text-sm transition-colors hover:bg-fill focus-visible:bg-fill disabled:opacity-50',
                  item.danger ? 'text-danger' : 'text-ink',
                )}
              >
                {item.icon}
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
