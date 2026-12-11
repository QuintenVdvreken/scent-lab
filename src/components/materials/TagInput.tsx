'use client';

import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { cx } from '@/components/ui';
import { MAX_TAGS, cleanTags } from '@/lib/materials/tags';

/**
 * Tags als chips: typ en druk op Enter of komma. Bekende tags staan klaar als suggestie.
 * Het formulier krijgt ze als één verborgen veld `name`, gescheiden door komma's.
 */
export default function TagInput({
  id,
  name = 'tags',
  value,
  onChange,
  suggestions = [],
  nl,
}: {
  id: string;
  name?: string;
  value: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
  nl: boolean;
}) {
  const [draft, setDraft] = useState('');
  const full = value.length >= MAX_TAGS;

  const add = (raw: string) => {
    const next = cleanTags([...value, ...raw.split(',')]);
    if (next.length !== value.length) onChange(next);
    setDraft('');
  };
  const remove = (tag: string) => onChange(value.filter((t) => t !== tag));

  const term = draft.trim().toLowerCase();
  const open = suggestions
    .filter((s) => !value.some((v) => v.toLowerCase() === s.toLowerCase()))
    .filter((s) => !term || s.toLowerCase().includes(term))
    .slice(0, 8);

  return (
    <div>
      <input type="hidden" name={name} value={value.join(',')} />
      <div
        className={cx(
          'flex min-h-[34px] flex-wrap items-center gap-1.5 rounded-control border border-transparent bg-fill px-2 py-1',
          'focus-within:border-accent focus-within:bg-solid focus-within:ring-3 focus-within:ring-accent/25',
        )}
      >
        {value.map((tag) => (
          <span key={tag} className="inline-flex animate-pop-in items-center gap-1 rounded-full bg-solid py-0.5 pr-1 pl-2.5 text-[12.5px] text-ink shadow-soft">
            {tag}
            <button
              type="button"
              onClick={() => remove(tag)}
              aria-label={nl ? `Tag ${tag} verwijderen` : `Remove tag ${tag}`}
              className="grid size-4 place-items-center rounded-full text-muted hover:bg-fill hover:text-ink"
            >
              <X className="size-3" aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          value={draft}
          disabled={full}
          maxLength={30}
          autoComplete="off"
          placeholder={value.length ? '' : nl ? 'bv. favoriet, zomer, bijbestellen' : 'e.g. favourite, summer, reorder'}
          onChange={(event) => {
            const v = event.target.value;
            if (v.includes(',')) add(v);
            else setDraft(v);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && draft.trim()) {
              event.preventDefault();
              add(draft);
            } else if (event.key === 'Backspace' && !draft && value.length) {
              remove(value[value.length - 1]);
            }
          }}
          onBlur={() => draft.trim() && add(draft)}
          className="h-7 min-w-[8ch] flex-1 bg-transparent px-1 text-[14px] text-ink placeholder:text-muted/70 focus:outline-none"
        />
      </div>
      {open.length > 0 && !full && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {open.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => add(tag)}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-line px-2 py-0.5 text-[12px] text-muted transition-colors hover:border-solid hover:bg-fill hover:text-ink"
            >
              <Plus className="size-3" aria-hidden="true" />
              {tag}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
