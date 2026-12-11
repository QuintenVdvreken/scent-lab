import type { SupabaseClient } from '@supabase/supabase-js';
import { SCENT_FAMILIES, scentKey } from '@/lib/materials/families';

/* Eigen tags per grondstof en eigen geurfamilies naast de ingebouwde. */

export const MAX_TAGS = 12;
export const MAX_FAMILIES = 24;

/** Nette tags: getrimd, kort, zonder dubbels (hoofdletters tellen niet). */
export function cleanTags(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const tag = item.trim().replace(/\s+/g, ' ').slice(0, 30);
    if (tag && !out.some((t) => t.toLowerCase() === tag.toLowerCase())) out.push(tag);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

/** Alle tags die je al gebruikt, met hoe vaak: voor suggesties en voor beheer in de instellingen. */
export function tagCounts(rows: { tags?: string[] | null }[]): { tag: string; count: number }[] {
  const map = new Map<string, { tag: string; count: number }>();
  for (const row of rows) {
    for (const tag of row.tags ?? []) {
      const key = tag.toLowerCase();
      const hit = map.get(key);
      if (hit) hit.count += 1;
      else map.set(key, { tag, count: 1 });
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

let tagsColumn: { ok: boolean; at: number } | null = null;

/** Bestaat de tags-kolom (migratie 0010)? Zo niet, dan verbergt de app tags. Een "nee" vragen we na 5 minuten opnieuw. */
export async function materialsHaveTags(s: SupabaseClient): Promise<boolean> {
  if (tagsColumn && (tagsColumn.ok || Date.now() - tagsColumn.at < 300_000)) return tagsColumn.ok;
  const { error } = await s.from('materials').select('tags').limit(1);
  tagsColumn = { ok: !error, at: Date.now() };
  return tagsColumn.ok;
}

/* ---------- Eigen geurfamilies ---------- */

export const FAMILY_COLORS = ['#e8a33d', '#d9665b', '#c95a8f', '#8f6bd6', '#4f8ad9', '#3fa7a3', '#5aa65a', '#9a7b4f', '#7a7a80'] as const;

export interface OwnFamily {
  /** Zelfde sleutel als scentKey(label), zodat bestaande grondstoffen met die familie meteen meetellen. */
  key: string;
  label: string;
  color: string;
}

export function parseFamilies(layout: unknown): OwnFamily[] {
  const raw = layout && typeof layout === 'object' ? (layout as Record<string, unknown>).families : null;
  const out: OwnFamily[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const label = typeof r.label === 'string' ? r.label.trim().slice(0, 30) : '';
    if (!label) continue;
    const key = scentKey(label);
    if (!key || out.some((f) => f.key === key) || SCENT_FAMILIES.some((f) => f.key === key)) continue;
    const color = typeof r.color === 'string' && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : FAMILY_COLORS[out.length % FAMILY_COLORS.length];
    out.push({ key, label, color });
    if (out.length >= MAX_FAMILIES) break;
  }
  return out;
}
