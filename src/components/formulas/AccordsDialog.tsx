'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { SavedAccord } from '@/lib/formulas/accords';
import { num } from '@/lib/materials';
import { Button, Dialog, Input } from '@/components/ui';

export default function AccordsDialog({
  open,
  onClose,
  accords,
  canSaveCurrent,
  currentAromaticCount,
  nameOf,
  onSaveCurrent,
  onInsertAccord,
  onDeleteAccord,
  busy,
  nl,
}: {
  open: boolean;
  onClose: () => void;
  accords: SavedAccord[];
  canSaveCurrent: boolean;
  currentAromaticCount: number;
  nameOf: (id: string) => string;
  onSaveCurrent: (name: string) => Promise<boolean>;
  onInsertAccord: (accord: SavedAccord, targetGrams: number) => void;
  onDeleteAccord: (id: string) => Promise<void>;
  busy: boolean;
  nl: boolean;
}) {
  const [name, setName] = useState('');
  const [insertG, setInsertG] = useState<Record<string, string>>({});

  const handleSave = async () => {
    const trimmed = name.trim();
    /* Knop en veld zijn uitgeschakeld zonder geurnoten of tijdens bewaren; alleen een lege naam kan via Enter. */
    if (!trimmed) return;
    const ok = await onSaveCurrent(trimmed);
    if (ok) setName('');
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={nl ? 'Opgeslagen akkoorden' : 'Saved accords'}
    >
      <div className="space-y-4">
        {/* Save current aromatic blend as reusable accord */}
        <div className="rounded-control border border-line bg-fill/25 p-3">
          <p className="m-0 text-xs font-medium text-ink">
            {nl ? 'Huidige geurnoten opslaan als akkoord' : 'Save current notes as accord'}
          </p>
          <p className="mt-0.5 mb-2 text-2xs text-muted">
            {canSaveCurrent
              ? nl
                ? `Bewaart de verhoudingen van ${currentAromaticCount} actieve ${currentAromaticCount === 1 ? 'grondstof' : 'grondstoffen'} (zonder oplosmiddel).`
                : `Saves the ratios of ${currentAromaticCount} active ${currentAromaticCount === 1 ? 'material' : 'materials'} (excluding solvent).`
              : nl
                ? 'Voeg eerst minstens één aromatische grondstof met gewicht toe.'
                : 'Add at least one weighted aromatic material first.'}
          </p>
          <div className="flex items-center gap-2">
            <Input
              type="text"
              value={name}
              maxLength={80}
              disabled={!canSaveCurrent || busy}
              placeholder={nl ? 'bv. Warme amberbasis' : 'e.g. Warm amber base'}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleSave();
                }
              }}
              className="!h-8 text-sm"
            />
            <Button
              size="sm"
              variant="primary"
              disabled={!canSaveCurrent || !name.trim() || busy}
              onClick={() => void handleSave()}
              className="!h-8 shrink-0"
            >
              {nl ? 'Bewaren' : 'Save'}
            </Button>
          </div>
        </div>

        {/* List of saved accords */}
        {accords.length > 0 ? (
          <ul className="m-0 max-h-[300px] list-none divide-y divide-line overflow-y-auto rounded-control border border-line bg-solid p-0">
            {accords.map((accord) => {
              const gVal = insertG[accord.id] ?? '2';
              const parsed = num(gVal);
              const valid = parsed != null && parsed > 0;
              const preview = accord.items
                .slice(0, 4)
                .map((i) => nameOf(i.material_id))
                .join(' · ');
              const extra = accord.items.length > 4 ? ` +${accord.items.length - 4}` : '';

              return (
                <li key={accord.id} className="px-3 py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink">
                        {accord.name}
                      </span>
                      <span className="block truncate text-2xs text-muted">
                        {preview}
                        {extra}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onDeleteAccord(accord.id)}
                      aria-label={nl ? `Verwijder ${accord.name}` : `Delete ${accord.name}`}
                      className="grid size-6 shrink-0 place-items-center rounded text-muted transition-colors hover:bg-danger/10 hover:text-danger"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-end gap-1.5">
                    <label className="inline-flex items-center gap-1 text-2xs text-muted">
                      <span>{nl ? 'Laad' : 'Add'}</span>
                      <Input
                        type="text"
                        inputMode="decimal"
                        value={gVal}
                        onChange={(e) =>
                          setInsertG((cur) => ({ ...cur, [accord.id]: e.target.value }))
                        }
                        className="!h-7 !w-14 !px-1.5 text-right font-mono text-xs tabular-nums"
                      />
                      <span>g</span>
                    </label>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!valid}
                      onClick={() => {
                        /* Uitgeschakeld zolang het gewicht ongeldig is. */
                        onInsertAccord(accord, parsed!);
                        onClose();
                      }}
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                      {nl ? 'Toevoegen' : 'Insert'}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="m-0 py-3 text-center text-xs text-muted">
            {nl
              ? 'Nog geen opgeslagen akkoorden. Bewaar een combinatie (bv. amber- of citrusbasis) om ze later als blok te laden.'
              : 'No saved accords yet. Save a blend (e.g. an amber or citrus base) to reuse it as a building block.'}
          </p>
        )}
      </div>
    </Dialog>
  );
}
