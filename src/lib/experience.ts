import type { Key } from '@/lib/i18n/dict';

/* Eén lijst voor accountniveau en doel, zodat aanmelden, instellingen en dashboard hetzelfde zeggen. */
export const LEVELS = ['starter', 'hobby', 'advanced', 'pro'] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABEL: Record<Level, Key> = {
  starter: 'lvlStarter',
  hobby: 'lvlHobby',
  advanced: 'lvlAdvanced',
  pro: 'lvlPro',
};
export const LEVEL_DESC: Record<Level, Key> = {
  starter: 'lvlStarterD',
  hobby: 'lvlHobbyD',
  advanced: 'lvlAdvancedD',
  pro: 'lvlProD',
};

export const INTENTS = ['fun', 'brand', 'learn', 'gift'] as const;
export type Intent = (typeof INTENTS)[number];
export const INTENT_LABEL: Record<Intent, Key> = {
  fun: 'intentFun',
  brand: 'intentBrand',
  learn: 'intentLearn',
  gift: 'intentGift',
};

export const isLevel = (v: unknown): v is Level => typeof v === 'string' && (LEVELS as readonly string[]).includes(v);
export const isIntent = (v: unknown): v is Intent => typeof v === 'string' && (INTENTS as readonly string[]).includes(v);
