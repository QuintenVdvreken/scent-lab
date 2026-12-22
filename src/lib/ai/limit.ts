import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Limieten voor AI-oproepen per gebruiker (migratie 0018_ai_usage.sql, RPC `ai_take`).
 * Server only: de RPC haalt de gebruiker uit de sessie (auth.uid()), dus geef altijd de Supabase-client
 * van de ingelogde gebruiker mee. Ontbreekt de RPC nog (migratie niet uitgevoerd), dan laten we de oproep door.
 */

export type AiRoute = 'atelier' | 'jarvis_lab' | 'jarvis' | 'lookup' | 'lumen_page';

/** [per minuut, per dag]. Daarbovenop geldt in de database 200 oproepen per dag over alle functies samen. */
export const AI_LIMITS: Record<AiRoute, readonly [perMin: number, perDay: number]> = {
  atelier: [6, 60],
  jarvis_lab: [10, 120],
  jarvis: [10, 100],
  lookup: [10, 50],
  lumen_page: [10, 120],
};

export type AiTake = { ok: true } | { ok: false; scope: 'minute' | 'day'; retryAfter: number };

interface RpcError { code?: string | null; message?: string | null }
interface RpcClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: RpcError | null }>;
}

/** Alleen "functie bestaat niet" laat de oproep door; elke andere fout blokkeert kort. */
export function isMissingFunction(error: RpcError | null | undefined): boolean {
  if (!error) return false;
  return error.code === '42883' || error.code === 'PGRST202';
}

/** Zet het antwoord van de RPC om. Pure functie, zodat we ze kunnen testen zonder database. */
export function interpretTake(data: unknown, error: RpcError | null | undefined): AiTake {
  if (error) {
    if (isMissingFunction(error)) return { ok: true };
    return { ok: false, scope: 'minute', retryAfter: 30 };
  }
  const d = (data ?? {}) as { ok?: unknown; scope?: unknown; retry_after?: unknown };
  if (d.ok === true) return { ok: true };
  const scope = d.scope === 'day' ? 'day' : 'minute';
  const raw = Number(d.retry_after);
  const retryAfter = Number.isFinite(raw) && raw > 0 ? Math.ceil(raw) : scope === 'day' ? 3600 : 30;
  return { ok: false, scope, retryAfter };
}

export async function takeAi(s: RpcClient, route: AiRoute, perMin = AI_LIMITS[route][0], perDay = AI_LIMITS[route][1]): Promise<AiTake> {
  try {
    const { data, error } = await s.rpc('ai_take', { p_route: route, p_per_min: perMin, p_per_day: perDay });
    return interpretTake(data, error);
  } catch {
    /* netwerkfout naar de database: kort blokkeren in plaats van ongeteld doorlaten */
    return { ok: false, scope: 'minute', retryAfter: 30 };
  }
}

/**
 * De JSON van een geweigerde oproep. `error` blijft voor de minuut 'local-rate-limit', zodat oudere schermen
 * (Mixlab) hun bestaande melding tonen. `retryAfterSec` is het veld dat formatAiErrorMessage al leest.
 */
export function limitBody(r: Extract<AiTake, { ok: false }>) {
  return {
    error: r.scope === 'minute' ? 'local-rate-limit' : 'daily-limit',
    scope: r.scope,
    retryAfter: r.retryAfter,
    retryAfterSec: r.retryAfter,
  };
}

/** HTTP 429 met scope en retryAfter, plus de standaard Retry-After-kop. */
export function limitResponse(r: Extract<AiTake, { ok: false }>): Response {
  return Response.json(limitBody(r), { status: 429, headers: { 'Retry-After': String(r.retryAfter) } });
}

/**
 * Voor server actions die optioneel AI gebruiken (grondstof opzoeken, PDF of omschrijving uitlezen):
 * mag deze oproep naar een AI-dienst? Nee als Lumen uit staat in Instellingen of als de limiet bereikt is.
 * Het niet-AI-deel van de actie (eigen databank, IFRA 51, PubChem, tekstparser) loopt altijd door.
 */
export async function aiAllowed(s: SupabaseClient, userId: string, route: AiRoute): Promise<AiTake | { ok: false; scope: 'off'; retryAfter: 0 }> {
  try {
    const { data } = await s.from('profiles').select('ai_enabled').eq('id', userId).maybeSingle<{ ai_enabled: boolean | null }>();
    if (data && data.ai_enabled === false) return { ok: false, scope: 'off', retryAfter: 0 };
  } catch {
    /* profiel onleesbaar: de limiet hieronder beslist */
  }
  return takeAi(s, route);
}
