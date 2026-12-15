// Ratel voor de UI-regels (DESIGN.md): telt patronen die de uniformiteit breken.
// Het aantal mag niet stijgen. `node scripts/ui-audit.mjs` toont de stand, `--update` legt een nieuwe basis vast.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'src';
/* Printschermen (etiketstudio) en de productbeelden op de landingspagina tekenen op vaste maten. */
const EXEMPT = [/BottleLabelStudio/, /batches\/label\//, /landing\/Shots/, /\/label\/page\.tsx$/];
const RULES = {
  'losse tekstmaat text-[..px]': /text-\[\d+(\.\d+)?px\]/g,
  'losse hoek rounded-[..]': /rounded-\[[^\]]+\]/g,
  'losse spinner (Loader2 / animate-spin)': /Loader2|animate-spin/g,
  'window.confirm': /window\.confirm/g,
  'kaart met rand in plaats van .card': /rounded-(card|shell) border border-line bg-(solid|surface)\b|border border-line bg-(solid|surface) [^"'`]*rounded-(card|shell)\b/g,
};

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(tsx|ts)$/.test(name)) out.push(path);
  }
  return out;
}

const counts = Object.fromEntries(Object.keys(RULES).map((key) => [key, 0]));
for (const file of walk(ROOT)) {
  if (EXEMPT.some((re) => re.test(file))) continue;
  const text = readFileSync(file, 'utf8');
  for (const [key, re] of Object.entries(RULES)) counts[key] += (text.match(re) ?? []).length;
}

const routes = walk(join(ROOT, 'app', 'app')).filter((f) => f.endsWith('page.tsx'));
const withoutLoading = routes.filter((page) => {
  let dir = page.replace(/\/page\.tsx$/, '');
  while (dir.startsWith(join(ROOT, 'app', 'app'))) {
    if (existsSync(join(dir, 'loading.tsx')) && dir !== join(ROOT, 'app', 'app')) return false;
    dir = dir.replace(/\/[^/]+$/, '');
  }
  return !page.endsWith(join('app', 'app', 'page.tsx'));
});
counts['scherm zonder eigen loading.tsx'] = withoutLoading.length;

const BASE = 'scripts/ui-audit.baseline.json';
if (process.argv.includes('--update') || !existsSync(BASE)) {
  writeFileSync(BASE, JSON.stringify(counts, null, 2) + '\n');
  console.log('Basis vastgelegd:', counts);
  process.exit(0);
}
const base = JSON.parse(readFileSync(BASE, 'utf8'));
let failed = false;
for (const [key, value] of Object.entries(counts)) {
  const was = base[key] ?? 0;
  const mark = value > was ? '✗' : value < was ? '↓' : '✓';
  if (value > was) failed = true;
  console.log(`${mark} ${key}: ${value} (basis ${was})`);
}
if (failed) {
  console.error('\nEr kwamen afwijkingen bij. Gebruik de bouwstenen uit src/components/ui.');
  process.exit(1);
}
