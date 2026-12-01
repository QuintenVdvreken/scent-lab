'use client';

import { useState } from 'react';
import { saveScentIdeas } from '@/app/actions/atelier';
import { Button, Input, Select } from './ui';

export interface ScentIdea {
  id: string;
  name: string;
  position: 'top' | 'heart' | 'base';
}
export interface ScentIdeaData {
  items: ScentIdea[];
}

const POSITIONS = ['top', 'heart', 'base'] as const;
const uid = () => (globalThis.crypto?.randomUUID?.() ?? `s${Date.now()}${Math.random().toString(16).slice(2)}`).slice(0, 40);

/**
 * De geurenlijst bij een idee: nog geen recept met grammen, maar de richting.
 * Je typt een geur of een grondstof die je al hebt; de positie mag je zelf kiezen.
 */
export default function ScentIdeas({
  formulaId,
  initial,
  materials,
  L,
}: {
  formulaId: string;
  initial: ScentIdeaData;
  materials: { name: string; position: string | null }[];
  L: Record<string, string>;
}) {
  const [items, setItems] = useState<ScentIdea[]>(() => (Array.isArray(initial?.items) ? initial.items : []));
  const [name, setName] = useState('');
  const [position, setPosition] = useState<ScentIdea['position']>('heart');
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const apply = async (next: ScentIdea[]) => {
    setItems(next);
    setStatus('saving');
    const result = await saveScentIdeas(formulaId, { items: next });
    setStatus(result.ok ? 'saved' : 'error');
  };

  const add = () => {
    const value = name.trim();
    if (!value) return;
    void apply([...items, { id: uid(), name: value.slice(0, 80), position }]);
    setName('');
  };

  /* Ken je de grondstof al, dan weet je ook waar hij hoort. */
  const typeName = (value: string) => {
    setName(value);
    const hit = materials.find((material) => material.name.toLowerCase() === value.trim().toLowerCase());
    if (hit?.position && POSITIONS.includes(hit.position as ScentIdea['position'])) setPosition(hit.position as ScentIdea['position']);
  };

  const label = (key: (typeof POSITIONS)[number]) => (key === 'top' ? L.noteTop : key === 'heart' ? L.noteHeart : L.noteBase);
  const listId = `scent-ideas-${formulaId}`;

  return (
    <section className="mb-4 flex h-full flex-col rounded-card border border-line bg-surface p-5 shadow-soft backdrop-blur-xl" aria-labelledby="scent-ideas">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 id="scent-ideas">{L.scentIdeasTitle}</h2>
        <div className="flex items-center gap-2">
          <span aria-live="polite" className="text-[12px] text-muted">
            {status === 'saving' ? L.scentIdeasSaving : status === 'saved' ? L.scentIdeasSaved : status === 'error' ? L.scentIdeasError : ''}
          </span>
          <span className="rounded-full bg-fill px-2 py-0.5 text-[12px] font-semibold text-muted">{L.scentIdeasCount.replace('{n}', String(items.length))}</span>
        </div>
      </div>
      <p className="mt-1 mb-3 text-[12px] leading-snug text-muted">{L.scentIdeasHelp}</p>

      <form
        className="flex flex-wrap items-start gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <div className="min-w-[160px] flex-1">
          <label className="sr-only" htmlFor={`${listId}-input`}>
            {L.scentIdeasName}
          </label>
          <Input
            id={`${listId}-input`}
            list={listId}
            value={name}
            placeholder={L.scentIdeasNamePh}
            autoComplete="off"
            onChange={(event) => typeName(event.target.value)}
            className="w-full"
          />
          <datalist id={listId}>
            {materials.map((material) => (
              <option key={material.name} value={material.name} />
            ))}
          </datalist>
        </div>
        <div>
          <label className="sr-only" htmlFor={`${listId}-position`}>
            {L.mPos}
          </label>
          <Select
            id={`${listId}-position`}
            value={position}
            onChange={(event) => setPosition(event.target.value as ScentIdea['position'])}
            className="w-[118px]"
          >
            {POSITIONS.map((key) => (
              <option key={key} value={key}>
                {label(key)}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="primary" disabled={!name.trim()}>
          {L.scentIdeasAdd}
        </Button>
      </form>

      <div className="mt-4 grid flex-1 content-start gap-3">
        {POSITIONS.map((key) => {
          const group = items.filter((item) => item.position === key);
          return (
            <div key={key}>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[.14em] text-muted/80">{label(key)}</p>
              {group.length ? (
                <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                  {group.map((item) => (
                    <li key={item.id} className="flex items-center gap-1 rounded-full border border-line bg-solid py-0.5 pr-1 pl-3 text-[13px]">
                      <span>{item.name}</span>
                      <button
                        type="button"
                        onClick={() => void apply(items.filter((entry) => entry.id !== item.id))}
                        aria-label={`${L.scentIdeasRemove}: ${item.name}`}
                        className="grid size-4 place-items-center rounded-full text-muted transition-colors hover:bg-fill hover:text-ink"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="m-0 text-[12px] text-muted">{L.scentIdeasEmpty}</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
