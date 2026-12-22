/*
 * Lokale preview: een demogebruiker met de startbibliotheek, één idee (Fig Leaf v3, 7 regels, EdP 18 %) en een batch
 * in elke fase, zodat je de batchpagina per fase kunt bekijken. Alleen voor een lokale Supabase (supabase start).
 *
 *   set -a; . ./.env.local; set +a; npx tsx scripts/preview-seed.ts
 *
 * Login: demo@scentlab.local / demo-pass-1234. Opnieuw draaien wist de batches (met hun evaluaties), formules en grondstoffen van de demo
 * en zet ze opnieuw. De snapshot wordt gebouwd met dezelfde bouwstenen als createBatch (src/lib/batches/snapshotServer).
 */
import { createClient } from '@supabase/supabase-js';
import { starterRows } from '@/lib/materials/starter';
import { finishSnapshot, loadMaterialContext, refsFor, snapItem } from '@/lib/batches/snapshotServer';
import { concentrateFor } from '@/lib/formulas/product';

const EMAIL = 'demo@scentlab.local';
const PASSWORD = 'demo-pass-1234';
/* CAS en gram per regel (samen 10 g concentraat). */
const RECIPE: [string, number][] = [
  ['24851-98-7', 3.2], // Hedione
  ['54464-57-2', 2.4], // Iso E Super
  ['78-70-6', 1.1], // Linalool
  ['138-86-3', 0.9], // Limonene
  ['60-12-8', 1.2], // Phenylethyl alcohol
  ['33704-61-9', 0.4], // Cashmeran
  ['121-33-5', 0.8], // Vanillin
];

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (days: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d;
};

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !service || !anon) throw new Error('NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY en SUPABASE_SERVICE_ROLE_KEY zijn nodig (.env.local).');
  if (!/127\.0\.0\.1|localhost/.test(url)) throw new Error('Alleen voor een lokale Supabase.');
  const admin = createClient(url, service, { auth: { persistSession: false } });

  /* De gebruiker (bestaat hij al, dan opnieuw gebruiken). */
  const { data: list } = await admin.auth.admin.listUsers();
  let userId = list.users.find((u) => u.email === EMAIL)?.id;
  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true });
    if (error) throw error;
    userId = data.user.id;
  }
  const s = createClient(url, anon, { auth: { persistSession: false } });
  const { error: loginError } = await s.auth.signInWithPassword({ email: EMAIL, password: PASSWORD });
  if (loginError) throw loginError;

  /* Leeg beginnen. */
  await s.from('batches').delete().eq('user_id', userId);
  /* Evaluaties houden hun rij als de batch weg is (batch_id wordt null) en verschenen dan als losse "Dag 7"-regels op het
     dashboard. Wis alles wat nu bij geen batch en geen parfum meer hoort, ook wat eerdere runs achterlieten. */
  const { error: evWipeError } = await s.from('evaluations').delete().eq('user_id', userId).is('batch_id', null).is('perfume_id', null);
  if (evWipeError) throw evWipeError;
  await s.from('formulas').delete().eq('user_id', userId);
  await s.from('materials').delete().eq('user_id', userId);
  await admin.from('profiles').update({ display_name: 'Demo', locale: 'en' }).eq('id', userId);

  const { data: mats, error: matError } = await s.from('materials').insert(starterRows('en')).select('id,cas,name,is_solvent');
  if (matError || !mats) throw matError;
  const byCas = new Map(mats.map((m) => [String(m.cas), m]));
  const ethanol = byCas.get('64-17-5')!;

  const { data: formula, error: fError } = await s.from('formulas').insert({ code: 'FIG', name: 'Fig Leaf', status: 'testing' }).select('id').single();
  if (fError || !formula) throw fError;
  const { data: version, error: vError } = await s
    .from('formula_versions')
    .insert({ formula_id: formula.id, version: 3, ifra_category: '4', product_kind: 'spray', target_concentrate_pct: 18, solvent: ethanol.id, notes: 'Greener opening, less vanilla.' })
    .select('id,version,ifra_category,notes')
    .single();
  if (vError || !version) throw vError;
  const recipe = RECIPE.map(([cas, grams], position) => ({ material_id: String(byCas.get(cas)!.id), grams, position }));
  const { error: iError } = await s.from('formula_items').insert(recipe.map((r) => ({ ...r, version_id: version.id })));
  if (iError) throw iError;

  /* Zoals createBatch: concentraat op 18 %, de drager (ethanol) als laatste regel. */
  const total = recipe.reduce((sum, r) => sum + r.grams, 0);
  const ctx = await loadMaterialContext(s as never, [...recipe.map((r) => r.material_id), String(ethanol.id)]);
  function plan(targetG: number) {
    const concentrateG = concentrateFor(targetG, 18);
    const fac = concentrateG / total;
    const lines = [
      ...recipe.map((r) => ({ material_id: r.material_id, grams: r.grams, planned_g: round3(r.grams * fac), carrier: false, position: r.position })),
      { material_id: String(ethanol.id), grams: 0, planned_g: round3(targetG - concentrateG), carrier: true, position: recipe.length },
    ];
    const items = lines.map((l) => snapItem(ctx, l, '4'));
    const snapshot = finishSnapshot(
      {
        formula_code: 'FIG', formula_name: 'Fig Leaf', version: version!.version, ifra_category: '4', notes: version!.notes, factor: fac,
        product: { kind: 'spray', pct: 18, carrier_id: String(ethanol.id), carrier_inci: (ethanol as { inci?: string }).inci ?? 'Alcohol Denat.' },
        items, refs: refsFor(items, ctx.refs), purpose: 'me', ifra_worst: 'ok',
        preflight: { purpose: 'me', open: [], checks: [], overridden: false, specConfirmed: [], at: new Date().toISOString() },
      } as never,
      { createdOn: iso(new Date()) },
    );
    return { lines, snapshot };
  }

  /* Een gewogen waarde met een kleine afwijking (de 2e regel duidelijk buiten de tolerantie, voor de weegpagina's). */
  const actual = (planned: number, i: number) => round3(planned * (i === 1 ? 1.06 : 1 + ((i % 3) - 1) * 0.004));

  type Spec = { number: string; status: string; weighed: number; label?: Record<string, unknown>; maturation?: { days: number; dayN: number }; bottles?: [number, number]; evals?: number };
  const specs: Spec[] = [
    { number: 'FIG-261218-01', status: 'planned', weighed: 0 },
    { number: 'FIG-261218-02', status: 'planned', weighed: 3 },
    { number: 'FIG-261218-03', status: 'weighed', weighed: 8 },
    { number: 'FIG-261218-04', status: 'bottled', weighed: 8, bottles: [2, 30] },
    { number: 'FIG-261218-05', status: 'maturing', weighed: 8, bottles: [2, 30], maturation: { days: 28, dayN: 7 } },
    { number: 'FIG-261218-06', status: 'released', weighed: 8, bottles: [2, 30], maturation: { days: 28, dayN: 30 }, evals: 2 },
    { number: 'FIG-261218-07', status: 'released', weighed: 8, bottles: [2, 30], maturation: { days: 28, dayN: 35 }, evals: 2, label: { finished_at: new Date().toISOString(), review: { verdict: 'adjust', summary: 'Opening a touch sharp; more fig leaf.', items: {} } } },
  ];
  const ids: Record<string, string> = {};
  for (const spec of specs) {
    const { lines, snapshot } = plan(50);
    const maturation = spec.maturation
      ? { maturation_days: spec.maturation.days, maturation_until: iso(addDays(spec.maturation.days - spec.maturation.dayN)) }
      : {};
    const { data: b, error } = await s
      .from('batches')
      .insert({
        number: spec.number, formula_version_id: version.id, product_name: 'Fig Leaf', ifra_category: '4', snapshot, target_g: 50, status: 'planned',
        ...(spec.bottles ? { bottles: spec.bottles[0], bottle_ml: spec.bottles[1] } : {}),
      })
      .select('id')
      .single();
    if (error || !b) throw error;
    ids[spec.number] = b.id;
    const { data: rows, error: rowError } = await s
      .from('batch_items')
      .insert(lines.map((l, i) => ({ batch_id: b.id, material_id: l.material_id, planned_g: l.planned_g, position: l.position, actual_g: i < spec.weighed ? actual(l.planned_g, i) : null })))
      .select('id,position');
    if (rowError || !rows) throw rowError;
    const events = rows
      .filter((r) => (r.position as number) < spec.weighed)
      .map((r, n) => ({ type: 'confirm', id: r.id, at: new Date(Date.now() - (spec.weighed - n) * 90_000).toISOString() }));
    const label = { ...(spec.label ?? {}), ...(spec.weighed ? { weigh: { tare: 'line', rescales: [], skips: {}, tol: {}, topups: [], events } } : {}) };
    const { error: upError } = await s.from('batches').update({ status: spec.status, label, ...maturation }).eq('id', b.id);
    if (upError) throw upError;
    for (let n = 0; n < (spec.evals ?? 0); n++) {
      const day = n === 0 ? 7 : 28;
      const drydown = { day, medium: 'blotter', opening: ['green', 'citrus'], heart: ['floral'], drydown: ['woody', 'musky'], longevityH: 6 + n, projection: 3, rating: (3 + n) as 3 | 4, items: {}, offNotes: n ? '' : 'Slightly sharp top', verdict: null };
      const row = { batch_id: b.id, formula_version_id: version.id, timepoint_min: day * 1440, intensity: 3, notes: drydown.offNotes, created_at: addDays(-(spec.maturation!.dayN - day)).toISOString() };
      let { error: evError } = await s.from('evaluations').insert({ ...row, drydown });
      if (evError?.code === 'PGRST204') ({ error: evError } = await s.from('evaluations').insert(row)); // database zonder migratie 0020
      if (evError) throw evError;
    }
  }
  console.log(JSON.stringify({ email: EMAIL, password: PASSWORD, formula: formula.id, batches: ids }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
