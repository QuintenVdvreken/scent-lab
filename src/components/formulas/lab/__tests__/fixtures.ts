import { vi } from 'vitest';
import { dict } from '@/lib/i18n/dict';
import { lText } from '@/lib/i18n/wp/m';
import { makeFormat } from '@/lib/utils/format';
import type { ChosenScent, WallScent } from '@/lib/formulas/scentChoice';
import type { RowActions, RowView } from '@/components/formulas/lab/LabRow';

export const L = dict.en as Record<string, string>;
export const l = lText(false);
export const F = makeFormat('en');

export const view = (over: Partial<RowView> = {}): RowView => ({
  key: 'r1', name: 'Bergamot', photo: 'bergamot', odor: 'fresh', tier: 'top', ownTier: 'top', solvent: false, dilution: 100, text: '2', grams: 2, share: 40, shareText: '40', pure: 2,
  off: false, flag: null, stock: 10, ifra: null, maxGrams: null, typical: null, strength: null, dropG: 0.04, href: '/m/berg', limitHref: '/m/berg#limit', canDilute: true, error: null, pctError: null, ...over,
});

export const rowActions = () =>
  ({ onType: vi.fn(), onStart: vi.fn(), onSlide: vi.fn(), onSlideEnd: vi.fn(), onBlur: vi.fn(), onPct: vi.fn(), onPctDone: vi.fn(), onNudge: vi.fn(), onLayer: vi.fn(), onFlag: vi.fn(), onLower: vi.fn(), onSwap: vi.fn(), onOff: vi.fn(), onDilute: vi.fn(), onRemove: vi.fn(), onOpen: vi.fn() }) satisfies RowActions;

export const scent = (over: Partial<ChosenScent> = {}): ChosenScent => ({ key: 'r1', scent: 'm:berg', name: 'Bergamot', tier: 'top', photo: 'bergamot', owned: true, solvent: false, ...over });

export const wallScent = (over: Partial<WallScent> = {}): WallScent => ({ key: 'm:berg', id: 'berg', name: 'Bergamot', tier: 'top', photo: 'bergamot', group: 'citrus', odor: 'fresh', family: 'citrus', solvent: false, dilution: 100, stock: 5, strength: 2, ...over });
