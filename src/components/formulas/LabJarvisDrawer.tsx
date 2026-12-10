'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Loader2,
  MessageSquare,
  PanelBottom,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { describeLabAction, type LabJarvisAction } from '@/lib/ai/labJarvis';
import { formatAiModelBadge } from '@/lib/ai/providers';
import AiModelPicker, { formatAiErrorMessage } from '@/components/ai/AiModelPicker';
import { cx } from '@/components/ui';

export interface JarvisUndoToken {
  label?: string;
  restore: () => Promise<void> | void;
}

interface ActionEntry {
  kind: LabJarvisAction['t'];
  text: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  contextUsed?: string[];
  model?: string;
  actionsList?: ActionEntry[];
  warnings?: string[];
  undo?: JarvisUndoToken;
  undone?: boolean;
  error?: boolean;
}

let msgSeq = 0;

// Bewaart gesprekshistorie per formuleversie zodat schakelen tussen Zwevend ↔ Vastzetten niets wist.
const sessionHistoryStore = new Map<string, ChatMessage[]>();

export function LumenEmblem({ active = false, size = 'md' }: { active?: boolean; size?: 'sm' | 'md' }) {
  return (
    <span
      className={cx(
        'relative grid shrink-0 place-items-center border border-[color-mix(in_srgb,var(--blue)_28%,var(--line))] bg-[radial-gradient(120%_120%_at_25%_20%,rgba(10,132,255,0.22),rgba(94,92,230,0.15)_55%,rgba(191,90,242,0.10)_100%)] text-accent-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]',
        size === 'sm' ? 'size-7 rounded-[9px]' : 'size-8 rounded-[10px]',
        active && 'ring-2 ring-accent/35',
      )}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className={size === 'sm' ? 'size-3.5' : 'size-4'} fill="none">
        <path
          d="M4 13h2.5l2-5.5L11.5 18l3-12 2.5 7H20"
          stroke="currentColor"
          strokeWidth="1.95"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={active ? 'animate-pulse' : undefined}
        />
      </svg>
    </span>
  );
}
