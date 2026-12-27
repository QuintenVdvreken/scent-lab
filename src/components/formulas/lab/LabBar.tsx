'use client';

import { useState } from 'react';
import { Popover } from '@base-ui/react/popover';
import { ChevronDown, Ellipsis, GitCompare, Layers, Plus, Redo2, RotateCcw, Sparkles, Undo2 } from 'lucide-react';
import { MenuButton, type MenuEntry } from '@/components/atelier/MenuButton';
import { Button, Input, chipClass, cx } from '@/components/ui';
import { Spinner } from '@/components/ui/Spinner';
import { fill, type LText } from '@/lib/i18n/wp/m';
import { num } from '@/lib/materials';
import type { Fmt } from '@/lib/utils/format';

/** Schaal je formule naar een proefje of een grotere voorraad. */
const TOTALS = [2, 5, 10, 20] as const;

export interface LabBarProps {
  total: number;
  pure: number;
  /** Geuren in de formule, zonder oplosmiddel. */
  count: number;
  /** Hoeveel daarvan nog geen gewicht hebben. */
  without: number;
  muted: number;
  locked: boolean;
  busy: boolean;
  version: number;
  versions: number[];
  canUndo: boolean;
  canRedo: boolean;
  canSaveAccord: boolean;
  onTotal: (grams: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onPutBack: () => void;
  onVersion: (version: number) => void;
  onNewVersion: () => void;
  onCompare: (version: number) => void;
  onSaveAccord: () => void;
  /** Ontbreken zonder Lumen. */
  onAsk?: () => void;
  onStartOver?: () => void;
  onAdd: () => void;
  l: LText;
  F: Fmt;
}

function Total({ total, pure, locked, onTotal, l, F }: Pick<LabBarProps, 'total' | 'pure' | 'locked' | 'onTotal' | 'l' | 'F'>) {
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState('');
  const grams = num(own);
  const pick = (value: number) => {
    setOpen(false);
    setOwn('');
    onTotal(value);
  };
  const text = `${F.num(total, 2)} g`;
  if (locked || !total) return <span className="text-xl font-semibold text-ink tabular-nums">{text}</span>;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger aria-label={`${text}. ${l.lTotal}`} className="press -mx-2 inline-flex h-9 items-center gap-1 rounded-control px-2 text-xl font-semibold text-ink tabular-nums hover:bg-fill pointer-coarse:h-11">
        {text}
        <ChevronDown className="size-4 text-muted" aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" sideOffset={6} className="z-[70]">
          <Popover.Popup className="card popover w-72 rounded-card p-4 shadow-lift outline-none">
            <Popover.Title className="m-0 text-sm font-semibold text-ink">{l.lMakeTotal}</Popover.Title>
            <div className="mt-2.5 flex gap-1.5">
              {TOTALS.map((value) => (
                <button key={value} type="button" onClick={() => pick(value)} className={cx(chipClass(false), 'flex-1 px-0 text-center pointer-coarse:h-11')}>
                  {value} g
                </button>
              ))}
            </div>
            <form
              className="mt-2.5 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (grams && grams > 0) pick(grams);
              }}
            >
              <Input type="text" inputMode="decimal" value={own} aria-label={l.lOtherTotal} placeholder={l.lOtherPh} onChange={(event) => setOwn(event.target.value)} className="pointer-coarse:h-11!" />
              <Button type="submit" disabled={!grams || grams <= 0} className="pointer-coarse:h-11">
                {l.lChange}
              </Button>
            </form>
            <Popover.Description className="m-0 mt-2.5 text-xs text-muted">
              {l.lScaleHelp} {fill(l.lPure, { g: F.num(pure, 2) })}.
            </Popover.Description>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** De kop van je formule: hoeveel, welke versie, terug, en geuren toevoegen. */
export function LabBar(props: LabBarProps) {
  const { count, without, muted, locked, busy, version, versions, canUndo, canRedo, canSaveAccord, l } = props;
  const others = versions.filter((item) => item !== version).sort((a, b) => b - a);
  const before = others.find((item) => item < version) ?? others[0];
  const versionItems: MenuEntry[] = [
    ...[...versions].sort((a, b) => b - a).map((item) => ({ key: `v${item}`, label: `${fill(l.lVersion, { n: item })}${item === version ? ` (${l.lThisOne})` : ''}`, onSelect: () => props.onVersion(item), disabled: item === version })),
    { key: 'new', label: l.lNewVersion, icon: <Plus className="size-4 text-muted" aria-hidden="true" />, onSelect: props.onNewVersion, separator: true },
    ...(before ? [{ key: 'compare', label: fill(l.lCompare, { n: before }), icon: <GitCompare className="size-4 text-muted" aria-hidden="true" />, onSelect: () => props.onCompare(before) }] : []),
  ];
  const more: MenuEntry[] = [
    { key: 'accord', label: l.lAccSave, icon: <Layers className="size-4 text-muted" aria-hidden="true" />, onSelect: props.onSaveAccord, disabled: !canSaveAccord },
    ...(props.onStartOver && !locked ? [{ key: 'over', label: l.lStartOver, icon: <RotateCcw className="size-4 text-muted" aria-hidden="true" />, onSelect: props.onStartOver }] : []),
  ];
  /* Smal is er één rij: versies, opnieuw en de rest zitten dan samen achter één knop. */
  const narrow: MenuEntry[] = [
    ...(locked ? [] : [{ key: 'redo', label: l.lRedo, icon: <Redo2 className="size-4 text-muted" aria-hidden="true" />, onSelect: props.onRedo, disabled: !canRedo }]),
    ...more,
    ...versionItems.map((item, index) => (index ? item : { ...item, separator: true })),
  ];
  const square = 'w-9 px-0! pointer-coarse:size-11';
  return (
    <header className="@container">
      <div className="flex items-center gap-x-1 px-4 pt-2.5 pb-2 @xl:gap-x-1.5 @xl:px-5 @xl:pt-3.5">
      <div className="min-w-0 flex-1">
        <h2 className="sr-only">{l.lFormula}</h2>
        <Total {...props} />
        <p className="m-0 text-xs text-muted">
          <span className={cx(muted > 0 && '@max-xl:hidden')}>
            {count === 1 ? l.lCount1 : fill(l.lCount, { n: count })}
            {without > 0 && <span className="@max-2xl:hidden">, {fill(l.lWithout, { n: without })}</span>}
          </span>
          {muted > 0 && (
            <button type="button" onClick={props.onPutBack} className="font-medium text-accent-ink @xl:ml-2 hover:underline pointer-coarse:py-3">
              {fill(l.lPutBack, { n: muted })}
            </button>
          )}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1 @xl:gap-1.5 [&_button]:pointer-coarse:h-11">
        {busy && <Spinner size={16} className="mr-1 text-muted" />}
        {!locked && (
          <>
            <Button variant="quiet" className={square} disabled={!canUndo} onClick={props.onUndo} aria-label={l.lUndo} title={l.lUndo}>
              <Undo2 className="size-4" aria-hidden="true" />
            </Button>
            <Button variant="quiet" className={cx(square, '@max-xl:hidden')} disabled={!canRedo} onClick={props.onRedo} aria-label={l.lRedo} title={l.lRedo}>
              <Redo2 className="size-4" aria-hidden="true" />
            </Button>
          </>
        )}
        <span className="contents @max-xl:hidden">
          <MenuButton label={fill(l.lVersion, { n: version })} items={versionItems} size="md" align="end" />
        <MenuButton label={<span className="sr-only">{l.lMore}</span>} icon={<Ellipsis className="size-4" aria-hidden="true" />} iconOnly items={more} size="md" align="end" />
        </span>
        <span className="contents @xl:hidden">
          <MenuButton label={<span className="sr-only">{l.lMoreAll}</span>} icon={<Ellipsis className="size-4" aria-hidden="true" />} iconOnly items={narrow} size="md" align="end" />
        </span>
        {props.onAsk && (
          <Button data-ask-lumen="" onClick={props.onAsk} className="@max-2xl:w-9 @max-2xl:px-0! @max-2xl:pointer-coarse:w-11" aria-label={l.lAskLumen} title={l.lAskLumen}>
            <Sparkles className="size-4 text-accent-ink" aria-hidden="true" />
            <span className="hidden @2xl:inline">{l.lAskLumen}</span>
          </Button>
        )}
      </div>
      {!locked && (
        <Button variant="primary" onClick={props.onAdd} aria-label={l.lAdd} title={l.lAdd} className="shrink-0 @max-xl:w-9 @max-xl:px-0! pointer-coarse:h-11 @max-xl:pointer-coarse:w-11">
          <Plus className="size-4" aria-hidden="true" />
          <span className="@max-xl:hidden">{l.lAdd}</span>
        </Button>
      )}
      </div>
    </header>
  );
}
