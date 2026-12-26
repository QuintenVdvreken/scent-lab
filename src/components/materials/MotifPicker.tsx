'use client';

import { useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import ScentTile from '@/components/materials/ScentTile';
import { ScentThumb } from '@/components/materials/ScentPhoto';
import { SCENT_GROUPS } from '@/lib/materials/gallery';
import { photoLabel, type MotifKey } from '@/lib/materials/photos';
import { fill, kText } from '@/lib/i18n/wp/k';
import { chipClass, cx } from '@/components/ui';

/** Geuren kiezen op foto, één groep tegelijk. Wat je koos blijft erboven staan, uit welke groep het ook komt. */
export default function MotifPicker({ value, onChange, nl }: { value: MotifKey[]; onChange: (next: MotifKey[]) => void; nl: boolean }) {
  const k = kText(nl);
  const id = useId();
  const [groupKey, setGroupKey] = useState(SCENT_GROUPS[0].key);
  const group = SCENT_GROUPS.find((entry) => entry.key === groupKey)!;
  const toggle = (motif: MotifKey) => onChange(value.includes(motif) ? value.filter((entry) => entry !== motif) : [...value, motif]);
  const root = useRef<HTMLDivElement>(null);

  /* De knop verdwijnt met de geur: de focus gaat naar de volgende, of naar de groepen als het de laatste was. */
  const removeChip = (motif: MotifKey) => {
    const next = value[value.indexOf(motif) + 1] ?? value[value.indexOf(motif) - 1];
    toggle(motif);
    root.current!.querySelector<HTMLElement>(next ? `[data-chip="${next}"]` : '[data-group]')!.focus();
  };

  return (
    <div ref={root} role="group" aria-labelledby={id} className="mb-4">
      <p id={id} className="m-0 text-sm font-medium">
        {k.kPickTitle}
      </p>
      <p className="m-0 mt-0.5 mb-2.5 text-xs text-muted">{k.kPickHelp}</p>

      {value.length > 0 && (
        <ul className="m-0 mb-3 flex list-none flex-wrap gap-1.5 p-0">
          {value.map((motif) => (
            <li key={motif}>
              <button
                type="button"
                data-chip={motif}
                onClick={() => removeChip(motif)}
                aria-label={fill(k.kPickRemove, { name: photoLabel(motif, nl) })}
                className="press inline-flex h-8 items-center gap-1.5 rounded-full bg-fill pr-2 pl-1 text-sm text-ink pointer-coarse:h-11"
              >
                <ScentThumb photo={motif} className="size-6! rounded-full!" />
                <span className="first-letter:uppercase">{photoLabel(motif, nl)}</span>
                <X className="size-3.5 text-muted" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div role="group" aria-label={k.kPickGroups} className="-mx-1 mb-2 flex gap-1.5 overflow-x-auto p-1 [scrollbar-width:none] sm:flex-wrap">
        {SCENT_GROUPS.map((entry) => (
          <button key={entry.key} type="button" data-group="" aria-pressed={entry.key === groupKey} onClick={() => setGroupKey(entry.key)} className={cx(chipClass(entry.key === groupKey), 'shrink-0 pointer-coarse:h-11')}>
            {nl ? entry.nl : entry.en}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {group.motifs.map((motif) => (
          <ScentTile key={motif} motif={motif} nl={nl} pressed={value.includes(motif)} onClick={() => toggle(motif)} />
        ))}
      </div>
    </div>
  );
}
