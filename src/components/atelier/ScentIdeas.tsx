'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { saveScentIdeas } from '@/app/actions/formulas';
import { useInspirationContext } from '@/components/atelier/InspirationContext';
import { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { formatAiModelBadge } from '@/lib/ai/providers';
import { scentKey, scentLabel } from '@/lib/materials/families';
import { STARTER } from '@/lib/materials/starter';
import type { Locale } from '@/lib/utils/i18n/dict';
import { Button, Input, Select, cx } from '@/components/ui';

export type ScentTier = 'top' | 'heart' | 'base';
export interface ScentIdea {
  id: string;
  name: string;
  position: ScentTier;
  family?: string | null;
}
export interface ScentIdeaData {
  items: ScentIdea[];
}
export interface ScentMaterial {
  id?: string;
  name: string;
  position: string | null;
  family: string | null;
  isSolvent?: boolean;
  stock?: number | null;
  odorDesc?: string | null;
}

const POSITIONS: ScentTier[] = ['top', 'heart', 'base'];
const TIER_SHORT: Record<ScentTier, string> = { top: 'T', heart: 'H', base: 'B' };
const TIER_TONE: Record<ScentTier, string> = {
  top: 'text-tier-top',
  heart: 'text-tier-heart',
  base: 'text-tier-base',
};
const TIER_BAR: Record<ScentTier, string> = {
  top: 'bg-tier-top',
  heart: 'bg-tier-heart',
  base: 'bg-tier-base',
};
const TIER_BAR_WIDTH: Record<ScentTier, number> = { top: 42, heart: 68, base: 100 };
const norm = (value: string) => value.trim().toLowerCase();
const uid = () => (globalThis.crypto?.randomUUID?.() ?? `s${Date.now()}${Math.random().toString(16).slice(2)}`).slice(0, 40);
const tierOf = (value: string | null): ScentTier | null => (value === 'top' || value === 'heart' || value === 'base' ? value : null);

const CATALOGUE: { name: string; position: ScentTier | null; family: string }[] = STARTER.filter((entry) => !entry.solvent).map((entry) => ({
  name: entry.name,
  position: entry.pos ?? null,
  family: entry.family,
}));

interface LibraryEntry {
  key: string;
  name: string;
  position: ScentTier | null;
  family: string;
  owned: boolean;
  stock: number | null;
  odorDesc: string | null;
}

interface AiTreeSuggestion {
  material_id?: string;
  name: string;
  position: ScentTier;
  family: string | null;
  reason: string;
}

type Drag = { kind: 'library'; name: string; family: string } | { kind: 'item'; id: string };
type Level = 'all' | ScentTier;

function formatStock(stock: number | null | undefined): string | null {
  if (stock == null || !Number.isFinite(stock)) return null;
  const rounded = Math.round(stock * 10) / 10;
  return `${rounded}g`;
}

export default function ScentIdeas({
  formulaId,
  formulaName = '',
  initial,
  materials,
  L,
  locale,
  families,
  openLabHref,
  aiEnabled = true,
}: {
  formulaId: string;
  formulaName?: string;
  initial: ScentIdeaData;
  materials: ScentMaterial[];
  L: Record<string, string>;
  locale: Locale;
  families: { key: string; label: string }[];
  openLabHref?: string;
  aiEnabled?: boolean;
}) {
  // TEMP RESTORE STUB - full file push failed due to size; see artifacts/ScentIdeas.tsx for complete source
  return (
    <section className="rounded-card border border-line bg-solid p-4 shadow-soft">
      <p className="m-0 text-sm text-muted">
        {locale === 'nl'
          ? 'Geurenlijst tijdelijk hersteld. Volledige UI komt zo terug — herlaad over een moment.'
          : 'Scent list temporarily restored. Full UI returns shortly — refresh in a moment.'}
      </p>
    </section>
  );
}
