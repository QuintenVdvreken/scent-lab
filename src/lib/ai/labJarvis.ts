import { IFRA_CATS } from '@/lib/materials';
import { round, scaleFormula } from '@/lib/formulas/calc';
import { maxSafeGrams } from '@/lib/formulas/knowledge';
import { SCENT_FAMILIES, scentKey } from '@/lib/materials/families';
import type { Mat, Tier } from '@/lib/types/materials';

export interface LabMaterialPatch {
  note_position?: Tier;
  family?: string;
  odor_desc?: string;
  strength?: number;
  tenacity_hours?: number;
}

export type LabJarvisAction =
  | { t: 'set_formula'; items: { material_id: string; grams: number }[]; target_g?: number }
  | { t: 'upsert_line'; material_id: string; grams: number }
  | { t: 'adjust_line'; material_id: string; factor?: number; delta_g?: number }
  | { t: 'remove_line'; material_id: string }
  | { t: 'replace_line'; from_id: string; to_id: string; grams?: number }
  | { t: 'scale_target'; target_g: number }
  | { t: 'set_concentrate'; concentrate_pct: number; target_g?: number }
  | { t: 'fill_solvent'; target_g?: number; solvent_id?: string }
  | { t: 'clamp_ifra' }
  | { t: 'set_category'; category: string }
  | { t: 'set_flag'; material_id: string; flag: 'strong' | 'weak' | null }
  | { t: 'clear' }
  | { t: 'update_material'; material_id: string; patch: LabMaterialPatch };

const VALID_CATS = new Set<string>(IFRA_CATS);
const VALID_TIERS = new Set<Tier>(['top', 'heart', 'base']);
const VALID_FAMILIES = new Set<string>(SCENT_FAMILIES.map((f) => f.key));

const posNum = (v: unknown, max = 100_000): number | null => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > max) return null;
  return n;
};

function resolveMaterialId(
  candidate: unknown,
  validIds: ReadonlySet<string>,
  idByName?: ReadonlyMap<string, string>,
): string {
  const raw = typeof candidate === 'string' ? candidate.trim() : '';
  if (!raw) return '';
  if (validIds.has(raw)) return raw;
  if (idByName) {
    const found = idByName.get(raw.toLowerCase());
    if (found && validIds.has(found)) return found;
  }
  return '';
}

/**
 * Valideert en schoont elke AI-actie streng op tegen de echte grondstoffen-ID's van de gebruiker.
 * Onbekende ID's, extreme getallen en ongeldige enums worden genegeerd.
 */
export function sanitizeLabActions(
  raw: unknown,
  validIds: ReadonlySet<string>,
  solventIds: ReadonlySet<string>,
  idByName?: ReadonlyMap<string, string>,
): LabJarvisAction[] {
  if (!Array.isArray(raw)) return [];
  const out: LabJarvisAction[] = [];

  for (const entry of raw.slice(0, 20)) {
    if (!entry || typeof entry !== 'object') continue;
    const x = entry as Record<string, unknown>;
    const rawType = typeof x.t === 'string' ? x.t : typeof x.type === 'string' ? x.type : typeof x.action === 'string' ? x.action : '';
    const t = rawType.trim().toLowerCase();

    const matCandidate = x.material_id ?? x.id ?? x.materialId ?? x.material ?? x.name;

    if (t === 'set_formula' && Array.isArray(x.items)) {
      const seen = new Map<string, number>();
      for (const item of x.items.slice(0, 60)) {
        if (!item || typeof item !== 'object') continue;
        const r = item as Record<string, unknown>;
        const id = resolveMaterialId(r.material_id ?? r.id ?? r.materialId ?? r.material ?? r.name, validIds, idByName);
        const g = posNum(r.grams ?? r.g);
        if (id && g != null) {
          seen.set(id, (seen.get(id) ?? 0) + g);
        }
      }
      if (seen.size > 0) {
        const tg = posNum(x.target_g);
        out.push({
          t: 'set_formula',
          items: [...seen.entries()].map(([material_id, grams]) => ({ material_id, grams: round(grams, 4) })),
          ...(tg != null && tg > 0 ? { target_g: round(tg, 3) } : {}),
        });
      }
    } else if (t === 'upsert_line') {
      const id = resolveMaterialId(matCandidate, validIds, idByName);
      const g = posNum(x.grams ?? x.g);
      if (id && g != null) {
        out.push({ t: 'upsert_line', material_id: id, grams: round(g, 4) });
      }
    } else if (t === 'adjust_line') {
      const id = resolveMaterialId(matCandidate, validIds, idByName);
      if (!id) continue;
      const factor = Number(x.factor);
      const delta = Number(x.delta_g);
      if (Number.isFinite(factor) && factor > 0 && factor <= 20) {
        out.push({ t: 'adjust_line', material_id: id, factor: round(factor, 4) });
      } else if (Number.isFinite(delta) && Math.abs(delta) <= 10_000 && delta !== 0) {
        out.push({ t: 'adjust_line', material_id: id, delta_g: round(delta, 4) });
      }
    } else if (t === 'remove_line' || t === 'delete_line' || t === 'remove') {
      const id = resolveMaterialId(matCandidate, validIds, idByName);
      if (id) out.push({ t: 'remove_line', material_id: id });
    } else if (t === 'replace_line') {
      const fromId = resolveMaterialId(x.from_id ?? x.fromId ?? x.from, validIds, idByName);
      const toId = resolveMaterialId(x.to_id ?? x.toId ?? x.to, validIds, idByName);
      const g = x.grams != null ? posNum(x.grams) : null;
      if (fromId && toId && fromId !== toId) {
        out.push({ t: 'replace_line', from_id: fromId, to_id: toId, ...(g != null ? { grams: round(g, 4) } : {}) });
      }
    } else if (t === 'scale_target') {
      const tg = posNum(x.target_g);
      if (tg != null && tg > 0) out.push({ t: 'scale_target', target_g: round(tg, 3) });
    } else if (t === 'set_concentrate') {
      const pct = posNum(x.concentrate_pct, 100);
      const tg = x.target_g != null ? posNum(x.target_g) : null;
      if (pct != null && pct > 0 && pct <= 100) {
        out.push({
          t: 'set_concentrate',
          concentrate_pct: round(pct, 2),
          ...(tg != null && tg > 0 ? { target_g: round(tg, 3) } : {}),
        });
      }
    } else if (t === 'fill_solvent') {
      const tg = x.target_g != null ? posNum(x.target_g) : null;
      const sid = resolveMaterialId(x.solvent_id ?? x.solventId, solventIds, idByName) || undefined;
      out.push({
        t: 'fill_solvent',
        ...(tg != null && tg > 0 ? { target_g: round(tg, 3) } : {}),
        ...(sid ? { solvent_id: sid } : {}),
      });
    } else if (t === 'clamp_ifra') {
      out.push({ t: 'clamp_ifra' });
    } else if (t === 'set_category') {
      const cat = typeof x.category === 'string' ? x.category.trim() : '';
      if (VALID_CATS.has(cat)) out.push({ t: 'set_category', category: cat });
    } else if (t === 'set_flag') {
      const id = resolveMaterialId(matCandidate, validIds, idByName);
      const f = x.flag === 'strong' || x.flag === 'weak' || x.flag === null ? x.flag : undefined;
      if (id && f !== undefined) out.push({ t: 'set_flag', material_id: id, flag: f });
    } else if (t === 'clear') {
      out.push({ t: 'clear' });
    } else if (t === 'update_material') {
      const id = resolveMaterialId(matCandidate, validIds, idByName);
      const p = x.patch && typeof x.patch === 'object' ? (x.patch as Record<string, unknown>) : null;
      if (!id || !p) continue;
      const patch: LabMaterialPatch = {};
      if (typeof p.note_position === 'string' && VALID_TIERS.has(p.note_position as Tier)) {
        patch.note_position = p.note_position as Tier;
      }
      if (typeof p.family === 'string' && p.family.trim()) {
        const key = scentKey(p.family);
        if (VALID_FAMILIES.has(key)) patch.family = key;
      }
      if (typeof p.odor_desc === 'string' && p.odor_desc.trim()) {
        patch.odor_desc = p.odor_desc.trim().slice(0, 180);
      }
      if (p.strength != null) {
        const s = Math.round(Number(p.strength));
        if (Number.isFinite(s) && s >= 1 && s <= 4) patch.strength = s;
      }
      if (p.tenacity_hours != null) {
        const th = Number(p.tenacity_hours);
        if (Number.isFinite(th) && th > 0 && th <= 1000) patch.tenacity_hours = round(th, 1);
      }
      if (Object.keys(patch).length > 0) {
        out.push({ t: 'update_material', material_id: id, patch });
      }
    }
  }

  return out;
}

export interface SimpleLabLine {
  material_id: string;
  grams: number;
  flag: 'strong' | 'weak' | null;
}

export interface SimpleLabState {
  lines: SimpleLabLine[];
  category: string;
  targetGrams: number | null;
}

/**
 * Pure reducer die JARVIS-acties deterministisch toepast.
 * Wordt zowel op de server (voor directe IFRA-verificatie) als in de browser gebruikt.
 */
export function applyLabActions(
  initial: SimpleLabState,
  actions: LabJarvisAction[],
  byId: ReadonlyMap<string, Mat>,
  defaultSolventId: string | null,
  decimals = 3,
): { state: SimpleLabState; clampedNames: string[] } {
  let lines: SimpleLabLine[] = initial.lines.map((l) => ({ ...l }));
  let category = initial.category;
  let targetGrams = initial.targetGrams;
  const clampedNames: string[] = [];

  const sumAll = () => lines.reduce((s, l) => s + Math.max(0, l.grams), 0);

  for (const act of actions) {
    switch (act.t) {
      case 'clear':
        lines = [];
        break;

      case 'set_category':
        category = act.category;
        break;

      case 'set_formula':
        lines = act.items
          .filter((i) => byId.has(i.material_id) && i.grams > 0)
          .map((i) => ({ material_id: i.material_id, grams: round(Math.max(0, i.grams), decimals), flag: null }));
        if (act.target_g != null && act.target_g > 0) targetGrams = act.target_g;
        break;

      case 'upsert_line': {
        if (!byId.has(act.material_id)) break;
        const idx = lines.findIndex((l) => l.material_id === act.material_id);
        const g = round(Math.max(0, act.grams), decimals);
        if (g <= 0) {
          if (idx >= 0) lines.splice(idx, 1);
          break;
        }
        if (idx >= 0) lines[idx] = { ...lines[idx], grams: g };
        else lines.push({ material_id: act.material_id, grams: g, flag: null });
        break;
      }

      case 'adjust_line': {
        const idx = lines.findIndex((l) => l.material_id === act.material_id);
        if (idx < 0) break;
        const cur = lines[idx].grams;
        const next = act.factor != null ? cur * act.factor : cur + (act.delta_g ?? 0);
        lines[idx] = { ...lines[idx], grams: round(Math.max(0, next), decimals) };
        break;
      }

      case 'remove_line':
        lines = lines.filter((l) => l.material_id !== act.material_id);
        break;

      case 'replace_line': {
        if (!byId.has(act.to_id)) break;
        const idx = lines.findIndex((l) => l.material_id === act.from_id);
        if (idx < 0) break;
        const keepGrams = act.grams != null ? round(Math.max(0, act.grams), decimals) : lines[idx].grams;
        const existingTarget = lines.findIndex((l) => l.material_id === act.to_id);
        if (existingTarget >= 0) {
          lines[existingTarget] = { ...lines[existingTarget], grams: round(lines[existingTarget].grams + keepGrams, decimals) };
          lines.splice(idx, 1);
        } else {
          lines[idx] = { material_id: act.to_id, grams: keepGrams, flag: null };
        }
        break;
      }

      case 'scale_target': {
        const active = lines
          .map((l, i) => ({ id: String(i), l, m: byId.get(l.material_id) }))
          .filter((x) => x.m && x.l.grams > 0);
        targetGrams = act.target_g;
        if (!active.length) break;
        const scaled = scaleFormula(
          active.map((x) => ({
            id: x.id,
            grams: x.l.grams,
            dilutionPct: x.m!.dilutionPct,
            isSolvent: x.m!.isSolvent,
          })),
          { totalGrams: act.target_g },
          decimals,
        );
        const byIdx = new Map(scaled.map((s) => [Number(s.id), s.grams]));
        lines = lines.map((l, i) => (byIdx.has(i) ? { ...l, grams: byIdx.get(i)! } : l));
        break;
      }

      case 'set_concentrate': {
        const dest = act.target_g ?? targetGrams ?? (sumAll() > 0 ? sumAll() : 10);
        targetGrams = round(dest, decimals);
        // Bereken huidige pure aromagrammen van niet-oplosmiddelen
        const aromaIndices: number[] = [];
        let pureSum = 0;
        lines.forEach((l, i) => {
          const m = byId.get(l.material_id);
          if (!m || m.isSolvent || l.grams <= 0) return;
          aromaIndices.push(i);
          pureSum += l.grams * (m.dilutionPct / 100);
        });
        if (pureSum <= 0) break;

        const desiredPure = (dest * act.concentrate_pct) / 100;
        const ratio = desiredPure / pureSum;
        let scaledBottleSum = 0;
        const nextLines = lines.map((l, i) => {
          if (!aromaIndices.includes(i)) return l;
          const ng = round(l.grams * ratio, decimals);
          scaledBottleSum += ng;
          return { ...l, grams: ng };
        });

        // Oplosmiddel bijsturen naar de rest van het doelgewicht
        const sid =
          nextLines.find((l) => byId.get(l.material_id)?.isSolvent)?.material_id ?? defaultSolventId;
        const nonSolventLines = nextLines.filter((l) => !byId.get(l.material_id)?.isSolvent);
        const solventNeeded = round(Math.max(0, dest - scaledBottleSum), decimals);
        if (sid && solventNeeded > 0) {
          nonSolventLines.push({ material_id: sid, grams: solventNeeded, flag: null });
        }
        lines = nonSolventLines;
        break;
      }

      case 'fill_solvent': {
        const sid = act.solvent_id ?? defaultSolventId;
        if (!sid || !byId.has(sid)) break;
        const currentTotal = sumAll();
        const dest = act.target_g ?? targetGrams ?? Math.max(10, Math.ceil(currentTotal / 10) * 10);
        targetGrams = dest;
        const needed = round(dest - currentTotal, decimals);
        if (needed <= 0) break;
        const idx = lines.findIndex((l) => l.material_id === sid);
        if (idx >= 0) lines[idx] = { ...lines[idx], grams: round(lines[idx].grams + needed, decimals) };
        else lines.push({ material_id: sid, grams: needed, flag: null });
        break;
      }

      case 'clamp_ifra': {
        const currentTotal = sumAll();
        const fixedTotal = targetGrams != null && targetGrams >= currentTotal ? targetGrams : currentTotal > 0 ? currentTotal : null;
        if (!fixedTotal) break;
        lines = lines.map((l) => {
          const m = byId.get(l.material_id);
          if (!m || m.isSolvent || l.grams <= 0) return l;
          const info = maxSafeGrams(m, category, Math.max(0, currentTotal - l.grams), fixedTotal, decimals);
          if (info && l.grams > info.maxGrams) {
            clampedNames.push(m.name);
            return { ...l, grams: info.maxGrams };
          }
          return l;
        });
        break;
      }

      case 'set_flag': {
        const idx = lines.findIndex((l) => l.material_id === act.material_id);
        if (idx >= 0) lines[idx] = { ...lines[idx], flag: act.flag };
        break;
      }

      case 'update_material':
        // Wordt apart via Supabase server action uitgevoerd
        break;
    }
  }

  return { state: { lines, category, targetGrams }, clampedNames };
}

/** Korte leesbare samenvatting per actie voor in de chatbel van JARVIS. */
export function describeLabAction(
  act: LabJarvisAction,
  nameOf: (id: string) => string,
  fmt: (v: number, d?: number) => string,
  decimals: number,
  nl: boolean,
): string {
  switch (act.t) {
    case 'set_formula':
      return nl
        ? `Formule ingesteld (${act.items.length} stoffen)`
        : `Formula set (${act.items.length} materials)`;
    case 'upsert_line':
      return `${nameOf(act.material_id)} → ${fmt(act.grams, decimals)}g`;
    case 'adjust_line':
      if (act.factor != null) {
        const pct = Math.round((act.factor - 1) * 100);
        return `${nameOf(act.material_id)} ${pct >= 0 ? '+' : ''}${pct}%`;
      }
      return `${nameOf(act.material_id)} ${(act.delta_g ?? 0) >= 0 ? '+' : ''}${fmt(act.delta_g ?? 0, decimals)}g`;
    case 'remove_line':
      return nl ? `Verwijderd: ${nameOf(act.material_id)}` : `Removed: ${nameOf(act.material_id)}`;
    case 'replace_line':
      return `${nameOf(act.from_id)} → ${nameOf(act.to_id)}`;
    case 'scale_target':
      return nl ? `Geschaald naar ${fmt(act.target_g, 1)}g` : `Scaled to ${fmt(act.target_g, 1)}g`;
    case 'set_concentrate':
      return nl
        ? `Concentraat → ${fmt(act.concentrate_pct, 1)}%`
        : `Concentrate → ${fmt(act.concentrate_pct, 1)}%`;
    case 'fill_solvent':
      return nl ? 'Aangevuld met oplosmiddel' : 'Topped up with solvent';
    case 'clamp_ifra':
      return nl ? 'IFRA-limieten begrensd' : 'Clamped to IFRA limits';
    case 'set_category':
      return `IFRA cat. ${act.category}`;
    case 'set_flag':
      return act.flag
        ? `${nameOf(act.material_id)}: ${act.flag === 'strong' ? (nl ? 'te sterk' : 'too strong') : nl ? 'te zwak' : 'too weak'}`
        : `${nameOf(act.material_id)}: ${nl ? 'markering gewist' : 'flag cleared'}`;
    case 'clear':
      return nl ? 'Weegschaal leeggemaakt' : 'Scale cleared';
    case 'update_material':
      return nl
        ? `Profiel aangevuld: ${nameOf(act.material_id)}`
        : `Profile updated: ${nameOf(act.material_id)}`;
  }
}
