import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { IFRA_CATS } from '../src/lib/materials/csv';
import { ifraLimitsByCas, parseIfraOverview } from '../src/lib/ifra/table';
import type {
  IfraConstituent,
  IfraDataset,
  IfraExtractForm,
  NormalizedIfraSource,
  NormalizedIfraStandard,
} from '../src/lib/ifra/types';

const CAS_RE = /\b(\d{2,7}-\d{2}-\d)\b/g;

const decodeXml = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&amp;/g, '&');

function cleanText(raw?: string | null): string {
  return String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function roundClean(n: number, decimals = 6): number {
  const factor = 10 ** decimals;
  return Math.round(n * factor) / factor;
}

/** Conservatively rounds a derived IFRA limit so it never overstates a safe maximum. */
function roundLimitDown(n: number): number {
  if (n >= 100) return 100;
  if (n <= 0) return 0;
  if (n >= 10) return Math.floor(n * 100) / 100;
  if (n >= 1) return Math.floor(n * 100) / 100;
  if (n >= 0.1) return Math.floor(n * 1000) / 1000;
  return Math.floor(n * 10000) / 10000;
}

/** Cleans Excel concentration strings including IFRA source typos like "0..3" or European commas. */
function parsePct(raw?: string | null): number | null {
  const s = cleanText(raw)
    .replace(/\.{2,}/g, '.')
    .replace(/,(?=\d)/g, '.')
    .replace(/%/g, '')
    .trim();
  if (!s) return null;
  const match = s.match(/^-?\d+(?:\.\d+)?(?:e[-+]?\d+)?$/i);
  if (!match) return null;
  const n = Number(match[0]);
  if (!Number.isFinite(n) || n <= 0 || n > 100) return null;
  return roundClean(n, 6);
}

function extractCasList(...fields: (string | undefined | null)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const field of fields) {
    if (!field) continue;
    for (const m of field.matchAll(CAS_RE)) {
      const cas = m[1];
      if (!seen.has(cas)) {
        seen.add(cas);
        out.push(cas);
      }
    }
  }
  return out;
}

function readXlsxSheets(bytes: Uint8Array): Record<string, Record<string, string>[]> {
  const files = unzipSync(bytes);
  const shared = files['xl/sharedStrings.xml']
    ? [...strFromU8(files['xl/sharedStrings.xml']).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
        decodeXml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')),
      )
    : [];

  const wbXml = files['xl/workbook.xml'] ? strFromU8(files['xl/workbook.xml']) : '';
  const relsXml = files['xl/_rels/workbook.xml.rels'] ? strFromU8(files['xl/_rels/workbook.xml.rels']) : '';
  const relTarget = new Map<string, string>();
  for (const m of relsXml.matchAll(/<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) {
    const target = m[2].startsWith('/') ? m[2].slice(1) : `xl/${m[2].replace(/^xl\//, '')}`;
    relTarget.set(m[1], target);
  }

  const out: Record<string, Record<string, string>[]> = {};
  for (const m of wbXml.matchAll(/<sheet[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)) {
    const name = decodeXml(m[1]);
    const path = relTarget.get(m[2]);
    if (!path || !files[path]) continue;
    const xml = strFromU8(files[path]);
    const rows: Record<string, string>[] = [];
    for (const row of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells: Record<string, string> = {};
      for (const c of row[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const col = c[1];
        const attrs = c[2] ?? '';
        const body = c[3] ?? '';
        if (/t="inlineStr"/.test(attrs)) {
          cells[col] = decodeXml([...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(''));
          continue;
        }
        const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        if (v == null) continue;
        cells[col] = /t="s"/.test(attrs) ? (shared[Number(v)] ?? '') : decodeXml(v);
      }
      rows.push(cells);
    }
    out[name] = rows;
  }
  return out;
}

function classifyExtractForm(name: string, isoCode: string): IfraExtractForm {
  const low = name.toLowerCase();
  if (/\bterpene(?:s|less)?\b/.test(low)) return 'terpenes';
  if (/\babsolute\b/.test(low) || /\.1$/.test(isoCode)) return 'absolute';
  if (/\bconcrete\b/.test(low) || /\.7$/.test(isoCode)) return 'concrete';
  if (/\bresinoid\b|\boleoresin\b|\bgum\b|\bbalsam\b/.test(low) || /\.(?:14|16|17)$/.test(isoCode)) return 'resinoid';
  if (/\btincture\b/.test(low)) return 'tincture';
  if (/\bco2\b|\bsupercritical\b/.test(low)) return 'co2';
  if (/\boil\b|\bessence\b/.test(low) || /\.(?:5|12|13|15|18|19)$/.test(isoCode)) return 'oil';
  return 'extract';
}

function extractSchiffAliases(rawName: string): string[] {
  const aliases = new Set<string>();
  const cleaned = cleanText(rawName);
  aliases.add(cleaned);
  for (const part of cleaned.split(';')) {
    const p = part.replace(/\([^)]*\)/g, '').trim();
    if (p.length >= 3) aliases.add(p);
  }
  for (const m of cleaned.matchAll(/\((?:or\s+)?([^)]+)\)/gi)) {
    for (const item of m[1].split(/[,;]/)) {
      const trimmed = item.replace(/\b50%\b/gi, '').trim();
      if (trimmed.length >= 3) aliases.add(trimmed);
    }
  }
  return [...aliases];
}

function computeDerivedLimits(
  constituents: IfraConstituent[],
  stdByCas: Map<string, { name?: string; limits: Record<string, number> }>,
): {
  derivedLimits: Record<string, number>;
  limitingCat4: NormalizedIfraSource['limitingCat4'];
} {
  const derivedLimits: Record<string, number> = {};
  let limitingCat4: NormalizedIfraSource['limitingCat4'] = null;

  for (const cat of IFRA_CATS) {
    // Group constituents that fall under the same IFRA standard (e.g. alpha+beta-Cedrene, Geranial+Neral -> Citral)
    const byStandard = new Map<
      string,
      { cas: string; name: string; pct: number; stdLimit: number }
    >();

    for (const c of constituents) {
      if (c.pct <= 0) continue;
      const ref = stdByCas.get(c.cas);
      const stdLimit = ref?.limits[cat];
      if (stdLimit == null) continue;
      const groupKey = (ref?.name ?? c.cas).trim().toLowerCase();
      const prev = byStandard.get(groupKey);
      if (prev) {
        prev.pct = roundClean(prev.pct + c.pct, 6);
        prev.stdLimit = Math.min(prev.stdLimit, stdLimit);
      } else {
        byStandard.set(groupKey, {
          cas: c.cas,
          name: ref?.name ?? c.name,
          pct: c.pct,
          stdLimit,
        });
      }
    }

    let minLimit: number | null = null;
    for (const g of byStandard.values()) {
      const maxSource = g.stdLimit === 0 ? 0 : Math.min(100, g.stdLimit / (g.pct / 100));
      if (minLimit == null || maxSource < minLimit) {
        minLimit = maxSource;
        if (cat === '4' && maxSource < 100) {
          limitingCat4 = {
            cas: g.cas,
            name: g.name,
            pct: g.pct,
            stdLimitPct: g.stdLimit,
            derivedLimitPct: roundLimitDown(maxSource),
          };
        }
      }
    }
    if (minLimit != null && minLimit < 100) {
      derivedLimits[cat] = roundLimitDown(minLimit);
    } else if (minLimit === 100) {
      derivedLimits[cat] = 100;
    }
  }

  return { derivedLimits, limitingCat4 };
}

function main() {
  const root = process.cwd();
  const overviewPath = join(root, 'IFRA/ifra-51st-amendment-ifra-standards-overview.xlsx');
  const annexPath = join(root, 'IFRA/ifra-51st-amendment-annex-on-contributions-from-other-sources.xlsx');
  const outPath = join(root, 'src/lib/ifra/data.json');

  const rawStandards = parseIfraOverview(new Uint8Array(readFileSync(overviewPath)));
  const standards: NormalizedIfraStandard[] = rawStandards.map((s) => ({
    key: cleanText(s.key),
    name: cleanText(s.name),
    amendment: cleanText(s.amendment) || '51',
    type: cleanText(s.type),
    cas: [...new Set(s.cas.map((c) => c.trim()))],
    synonyms: [...new Set(s.synonyms.map(cleanText).filter(Boolean))],
    limits: Object.fromEntries(
      Object.entries(s.limits).map(([k, v]) => [k, roundClean(v, 6)]),
    ),
    unsure: s.unsure,
  }));

  const { rows: stdRows } = ifraLimitsByCas(standards);
  const stdByCas = new Map(stdRows.map((r) => [r.cas, r]));

  const annexSheets = readXlsxSheets(new Uint8Array(readFileSync(annexPath)));
  const naturalRows = annexSheets['Natural contributions'] ?? [];
  const schiffRows = annexSheets['Schiff bases'] ?? [];

  const naturalHeaderIdx = naturalRows.findIndex((r) =>
    Object.values(r).some((v) => /ncs name/i.test(v)) &&
    Object.values(r).some((v) => /constituent name/i.test(v)),
  );
  if (naturalHeaderIdx < 0) throw new Error('Natural contributions header not found');

  const groupedNaturals = new Map<
    string,
    {
      id: string;
      name: string;
      botanicalName: string | null;
      iso9235: string | null;
      amendment: string;
      principalCas: string | null;
      casSet: Set<string>;
      constituents: Map<string, IfraConstituent>;
    }
  >();

  let cleanedConstituentRows = 0;
  for (const r of naturalRows.slice(naturalHeaderIdx + 1)) {
    const name = cleanText(r.F);
    if (!name) continue;
    const amendment = cleanText(r.A) || '51';
    const iso = cleanText(r.B) || null;
    const rifmId = cleanText(r.C);
    const principalCasList = extractCasList(r.D);
    const allCas = extractCasList(r.D, r.E);
    const botanical = cleanText(r.G) || null;
    const cCasList = extractCasList(r.H);
    const cName = cleanText(r.I);
    const pct = parsePct(r.J);

    const principalCas = principalCasList[0] ?? allCas[0] ?? '';
    const groupKey = `${principalCas}|${iso || ''}|${name.toLowerCase()}`;
    let entry = groupedNaturals.get(groupKey);
    if (!entry) {
      entry = {
        id: rifmId && iso ? `NCS-${rifmId}-${iso}` : `NCS-${groupedNaturals.size + 1}`,
        name,
        botanicalName: botanical,
        iso9235: iso,
        amendment,
        principalCas: principalCasList[0] ?? allCas[0] ?? null,
        casSet: new Set(allCas),
        constituents: new Map(),
      };
      groupedNaturals.set(groupKey, entry);
    } else {
      for (const cas of allCas) entry.casSet.add(cas);
    }

    if (cCasList.length && pct != null) {
      cleanedConstituentRows += 1;
      for (const cCas of cCasList) {
        const prev = entry.constituents.get(cCas);
        if (!prev || pct > prev.pct) {
          entry.constituents.set(cCas, {
            cas: cCas,
            name: cName || cCas,
            pct,
          });
        }
      }
    }
  }

  const contributions: NormalizedIfraSource[] = [];
  for (const entry of groupedNaturals.values()) {
    const constituents = [...entry.constituents.values()].sort((a, b) => b.pct - a.pct);
    const { derivedLimits, limitingCat4 } = computeDerivedLimits(constituents, stdByCas);
    contributions.push({
      id: entry.id,
      kind: 'natural',
      name: entry.name,
      botanicalName: entry.botanicalName,
      iso9235: entry.iso9235,
      extractForm: classifyExtractForm(entry.name, entry.iso9235 ?? ''),
      amendment: entry.amendment,
      principalCas: entry.principalCas,
      cas: [...entry.casSet],
      aliases: [],
      constituents,
      derivedLimits,
      limitingCat4,
    });
  }

  const schiffHeaderIdx = schiffRows.findIndex((r) =>
    Object.values(r).some((v) => /schiff base/i.test(v)) &&
    Object.values(r).some((v) => /level of restricted/i.test(v)),
  );
  if (schiffHeaderIdx < 0) throw new Error('Schiff bases header not found');

  let schiffCount = 0;
  for (const r of schiffRows.slice(schiffHeaderIdx + 1)) {
    const schiffName = cleanText(r.C);
    const aldName = cleanText(r.A);
    const aldCasList = extractCasList(r.B);
    const schiffCasList = extractCasList(r.D);
    const pct = parsePct(r.E);
    if (!schiffName || !schiffCasList.length || !aldCasList.length || pct == null) continue;
    schiffCount += 1;
    const constituents: IfraConstituent[] = aldCasList.map((cas) => ({
      cas,
      name: aldName || cas,
      pct,
    }));
    const { derivedLimits, limitingCat4 } = computeDerivedLimits(constituents, stdByCas);
    const aliases = extractSchiffAliases(schiffName);
    const displayName = aliases.find((a) => a.length <= 42 && !a.includes('[')) ?? schiffName;
    contributions.push({
      id: `SCHIFF-${schiffCasList[0]}`,
      kind: 'schiff',
      name: displayName,
      botanicalName: null,
      iso9235: null,
      extractForm: 'schiff',
      amendment: '51',
      principalCas: schiffCasList[0],
      cas: schiffCasList,
      aliases,
      constituents,
      derivedLimits,
      limitingCat4,
    });
  }

  const dataset: IfraDataset = {
    meta: {
      amendment: '51',
      sources: [
        'ifra-51st-amendment-ifra-standards-overview.xlsx',
        'ifra-51st-amendment-annex-on-contributions-from-other-sources.xlsx',
      ],
      counts: {
        standards: standards.length,
        naturals: groupedNaturals.size,
        schiffBases: schiffCount,
        constituentLinks: cleanedConstituentRows + schiffCount,
      },
    },
    standards,
    contributions,
  };

  writeFileSync(outPath, JSON.stringify(dataset) + '\n', 'utf8');
  console.log('Built normalized IFRA dataset:', outPath, dataset.meta.counts);
}

main();
