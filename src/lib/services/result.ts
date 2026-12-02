/** Uniform result-type voor alle Server Actions. Voorkomt dat elke action een eigen fout-schijntype bedenkt. */
export type ActionResult<T = null> =
  | { ok: true; data: T }
  | { ok: false; error: string; field?: string };

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function fail(error: string, field?: string): ActionResult<null> {
  return { ok: false, error, field };
}