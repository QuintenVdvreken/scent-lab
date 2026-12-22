'use client';
import * as D from '@/lib/i18n/wp/d';
import { makeFormat } from '@/lib/utils/format';
import { Spinner } from '@/components/ui/Spinner';

import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  FileText,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { saveMaterial, type MatState } from '@/app/actions/formulas';
import {
  analyzeMaterialDescription,
  lookupMaterial,
  parseMaterialPdfs,
  type MaterialLookupHit,
} from '@/app/actions/lookup';
import { FULL_CATALOG, EU_ALLERGENS } from '@/lib/materials/catalog';
import { ifraPct } from '@/lib/ifra/effectiveTypes';
import { isValidCas } from '@/lib/materials/starter';
import { SCENT_FAMILIES, scentLabel } from '@/lib/materials/families';
import type { OwnFamily } from '@/lib/materials/tags';
import FormGroup from '@/components/materials/FormGroup';
import { fill, kText } from '@/lib/i18n/wp/k';
import TagInput from '@/components/materials/TagInput';
import type { MaterialKind } from '@/lib/materials/pdfParse';
import type { Locale } from '@/lib/utils/i18n/dict';
import { IFRA_CATS, allergensToText, ifraToText, num, parseAllergens, parseIfra } from '@/lib/materials';
import type { MaterialRow, Tier } from '@/lib/types/materials';
import { useUnsavedChanges } from '@/lib/utils/hooks';
import { pushToast } from '@/components/ui/ToastProvider';
import {
  Button,
  ButtonLink,
  Drawer,
  ErrorSummary,
  Field,
  Input,
  Select,
  cx,
  describedBy,
  Notice,
} from '@/components/ui';
import { requestAiNotice } from '@/components/ai/AiNotice'; // WP-E

type GroupName = 'safety' | 'cost' | 'tech';
/** Een fout in een dichte groep klapt ze open: je ziet altijd waar het misgaat. */
const GROUP_FIELDS: Record<GroupName, string[]> = {
  safety: ['ifra', 'allergens'],
  cost: ['dilution_pct', 'price', 'pack_g', 'low_stock_g'],
  tech: ['cas', 'density', 'tenacity_hours'],
};

type AllergenItem = { name: string; cas: string; pct: number };

const KIND_OPTIONS: { value: MaterialKind; nl: string; en: string; descNl: string; descEn: string }[] = [
  { value: 'aroma', nl: 'Aromachemical', en: 'Aroma chemical', descNl: 'Enkelvoudige stof met CAS', descEn: 'Single molecule with CAS' },
  { value: 'essential', nl: 'Etherische olie', en: 'Essential oil', descNl: 'Natuurlijke olie / absolue', descEn: 'Natural oil / absolute' },
  { value: 'fragrance_oil', nl: 'Parfumolie', en: 'Fragrance oil', descNl: 'Kant-en-klaar mengsel (PDF)', descEn: 'Ready blend (IFRA/SDS PDF)' },
  { value: 'solvent', nl: 'Oplosmiddel', en: 'Solvent', descNl: 'Drager zoals ethanol / DPG', descEn: 'Carrier like ethanol / DPG' },
];

const DILUTION_CHIPS = [100, 50, 20, 10, 1];

export default function MaterialForm({
  L,
  initial,
  parents,
  locale,
  prefill,
  returnTo,
  knownIfra = null,
  tags: initialTags,
  tagSuggestions = [],
  ownFamilies = [],
}: {
  L: Record<string, string>;
  initial: MaterialRow | null;
  /** Tags van deze grondstof; `undefined` als de database nog geen tags kent (dan geen veld). */
  tags?: string[];
  tagSuggestions?: string[];
  ownFamilies?: OwnFamily[];
  parents: { id: string; name: string }[];
  locale: Locale;
  prefill?: { name?: string; pos?: Tier; family?: string; kind?: MaterialKind; autoLookup?: boolean };
  returnTo?: string;
  /** Wat IFRA 51 al over deze grondstof zegt als je zelf niets invulde; null = nog niets bekend. */
  knownIfra?: { cat4: number | null } | null;
}) {
  const [state, action, pending] = useActionState<MatState, FormData>(saveMaterial, {});
  const text = (v: unknown) => (v == null ? '' : String(v));
  const nl = locale === 'nl';
  const k = kText(nl);
  const cancelHref = returnTo || '/app/materials';

  const guessInitialKind = (): MaterialKind => {
    if (prefill?.kind) return prefill.kind;
    if (initial?.is_solvent) return 'solvent';
    if (initial?.inci?.toUpperCase() === 'PARFUM' || (!initial?.cas && (initial?.ifra || initial?.allergens))) return 'fragrance_oil';
    if (initial?.cas && /^(?:8\d{3}|9\d{4})-\d{2}-\d$/.test(initial.cas)) return 'essential';
    return 'aroma';
  };

  const [kind, setKind] = useState<MaterialKind>(guessInitialKind);
  const [tags, setTags] = useState<string[]>(initialTags ?? []);
  const [name, setName] = useState(text(initial?.name ?? prefill?.name));
  const [inci, setInci] = useState(text(initial?.inci));
  const [cas, setCas] = useState(text(initial?.cas));
  const [supplier, setSupplier] = useState(text(initial?.supplier_name));
  const [price, setPrice] = useState(text(initial?.price));
  const [packG, setPackG] = useState(text(initial?.pack_g));
  const [density, setDensity] = useState(text(initial?.density));
  const [family, setFamily] = useState(
    initial?.family
      ? scentLabel(initial.family, locale)
      : prefill?.family
        ? scentLabel(prefill.family, locale)
        : '',
  );
  const [notePos, setNotePos] = useState<Tier | ''>((initial?.note_position as Tier | null) ?? prefill?.pos ?? '');
  const [strength, setStrength] = useState<string>(text(initial?.strength));
  const [tenacity, setTenacity] = useState(text(initial?.tenacity_hours));
  const [odorDesc, setOdorDesc] = useState(text(initial?.odor_desc));
  const [dilutionPct, setDilutionPct] = useState(text(initial?.dilution_pct ?? 100));
  const [parentId, setParentId] = useState(text(initial?.parent_id));
  const [solvent, setSolvent] = useState(text(initial?.solvent));
  const [lowStockG, setLowStockG] = useState(text(initial?.low_stock_g));
  const [ifraMap, setIfraMap] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(initial?.ifra ?? {})) out[k] = String(v);
    return out;
  });
  const [ifraAmendment, setIfraAmendment] = useState(text(initial?.ifra_amendment));
  const [allergens, setAllergens] = useState<AllergenItem[]>(() => initial?.allergens ?? []);

  const [showAllCats, setShowAllCats] = useState(false);
  const [open, setOpen] = useState<Partial<Record<GroupName, boolean>>>({});
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [newAllergenName, setNewAllergenName] = useState('');
  const [newAllergenCas, setNewAllergenCas] = useState('');
  const [newAllergenPct, setNewAllergenPct] = useState('');

  const [lookup, setLookup] = useState(prefill?.name ?? '');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [lastSources, setLastSources] = useState<string[]>([]);
  const [lastHit, setLastHit] = useState<MaterialLookupHit | null>(null);
  const [descOpen, setDescOpen] = useState(false);
  const [descText, setDescText] = useState('');
  const [descBusy, setDescBusy] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  /* Vaste id per nieuwe grondstof: dubbele klik of herhaalde verzending schrijft nooit twee rijen. */
  const [newId, setNewId] = useState('');
  useEffect(() => {
    if (!initial) setNewId(crypto.randomUUID());
  }, [initial]);
  const [leaving, setLeaving] = useState(false);
  const summary = useRef<HTMLDivElement>(null);
  const dupRef = useRef<HTMLDivElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);

  const allErrors = { ...errors, ...state.errors };
  useUnsavedChanges(dirty);

  const autoLookedRef = useRef(false);
  useEffect(() => {
    if (prefill?.autoLookup && prefill.name && !autoLookedRef.current) {
      autoLookedRef.current = true;
      void runLookup(prefill.name);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (state.errors || state.error) summary.current?.focus();
    if (state.duplicate) {
      setDirty(true);
      /* The duplicate notice renders together with state.duplicate. */
      dupRef.current!.scrollIntoView({ behavior: 'smooth', block: 'center' });
      dupRef.current!.focus();
    }
  }, [state]);

  /* Serialiseer IFRA & allergenen naar het exacte formaat dat saveMaterial verwacht */
  const serializedIfra = useMemo(() => {
    const clean = Object.entries(ifraMap)
      .map(([k, v]) => `${k}=${v.trim().replace(',', '.')}`)
      .filter((entry) => parseIfra(entry) != null)
      .join(', ');
    return clean;
  }, [ifraMap]);

  const serializedAllergens = useMemo(
    () => allergensToText(allergens.length ? allergens : null),
    [allergens],
  );

  /* Live suggesties uit ingebouwde parfum-databank tijdens het typen */
  const suggestions = useMemo(() => {
    const q = lookup.trim().toLowerCase();
    if (q.length < 2) return [];
    return FULL_CATALOG.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.cas.includes(q) ||
        (c.inci && c.inci.toLowerCase().includes(q)) ||
        c.aliases?.some((a) => a.toLowerCase().includes(q)),
    ).slice(0, 5);
  }, [lookup]);

  const pricePerG = useMemo(() => {
    const p = num(price);
    const g = num(packG);
    if (p != null && g != null && g > 0) return p / g;
    return null;
  }, [price, packG]);

  /* Een link naar een veld (#m-ifra, #m-allergens, #m-inci…) klapt zijn groep open en scrolt ernaartoe. */
  useEffect(() => {
    const show = () => {
      const target = document.getElementById(window.location.hash.slice(1));
      const name = target?.closest<HTMLElement>('[data-group]')?.dataset.group as GroupName | undefined;
      if (!name) return;
      setOpen((current) => ({ ...current, [name]: true }));
      requestAnimationFrame(() => target!.scrollIntoView({ block: 'start' }));
    };
    show();
    window.addEventListener('hashchange', show);
    return () => window.removeEventListener('hashchange', show);
  }, []);

  const applyHit = (
    hit: MaterialLookupHit,
    overwriteExisting: boolean,
    options?: { overwriteSafety?: boolean },
  ) => {
    const overwriteSafety = overwriteExisting || Boolean(options?.overwriteSafety);
    const filled: string[] = [];
    if (hit.kind && (overwriteExisting || !initial)) setKind(hit.kind);
    if (hit.name && (overwriteExisting || !name.trim())) {
      setName(hit.name);
      filled.push(L.mName);
    }
    if (hit.inci && (overwriteExisting || !inci.trim())) {
      setInci(hit.inci);
      filled.push('INCI');
    }
    if (hit.cas && (overwriteExisting || !cas.trim())) {
      setCas(hit.cas);
      filled.push('CAS');
    } else if (overwriteExisting && !hit.cas) {
      setCas('');
    }
    if (hit.supplier && (overwriteExisting || !supplier.trim())) {
      setSupplier(hit.supplier);
      filled.push(L.mSupplier);
    }
    if (hit.density != null && (overwriteExisting || !density.trim())) {
      setDensity(String(hit.density));
      filled.push(L.mDensity);
    }
    if (hit.dilution_pct != null && (overwriteExisting || Number(dilutionPct) === 100)) {
      setDilutionPct(String(hit.dilution_pct));
      filled.push(L.mDilution);
    }
    if (hit.solvent && (overwriteExisting || !solvent.trim())) {
      setSolvent(hit.solvent);
    }
    if (hit.family && (overwriteExisting || !family.trim())) {
      setFamily(hit.family);
      filled.push(L.mFamily);
    } else if (overwriteExisting && !hit.family) {
      setFamily('');
    }
    if (hit.note_position && (overwriteExisting || !notePos)) {
      setNotePos(hit.note_position);
      filled.push(L.mPos);
    } else if (overwriteExisting && !hit.note_position) {
      setNotePos('');
    }
    if (hit.strength != null && (overwriteExisting || !strength)) {
      setStrength(String(hit.strength));
      filled.push(L.mStrength);
    } else if (overwriteExisting && hit.strength == null) {
      setStrength('');
    }
    if (hit.tenacity_hours != null && (overwriteExisting || !tenacity.trim())) {
      setTenacity(String(hit.tenacity_hours));
      filled.push(L.mTenacity);
    }
    if (hit.odor_desc && (overwriteExisting || !odorDesc.trim())) {
      setOdorDesc(hit.odor_desc);
      filled.push(L.mOdor);
    } else if (overwriteExisting && !hit.odor_desc) {
      setOdorDesc('');
    }
    if (hit.ifra && Object.keys(hit.ifra).length) {
      const next: Record<string, string> = overwriteExisting ? {} : { ...ifraMap };
      for (const [k, v] of Object.entries(hit.ifra)) {
        if (overwriteSafety || !next[k]) next[k] = String(v);
      }
      setIfraMap(next);
      if (hit.ifra_amendment && (overwriteSafety || !ifraAmendment || ifraAmendment === 'none' || ifraAmendment === '51-annex')) {
        setIfraAmendment(hit.ifra_amendment);
      }
      filled.push(`IFRA (${Object.keys(hit.ifra).length})`);
    } else if (overwriteExisting) {
      setIfraMap({});
      setIfraAmendment(hit.ifra_amendment ?? '');
    } else if (hit.ifra_amendment === 'none' && !Object.values(ifraMap).some((v) => v.trim() !== '')) {
      setIfraAmendment('none');
    }
    if (hit.allergens && hit.allergens.length) {
      setAllergens((cur) => {
        if (overwriteExisting || !cur.length) return hit.allergens!;
        const map = new Map(cur.map((a) => [a.cas, a]));
        for (const a of hit.allergens!) {
          if (overwriteSafety || !map.has(a.cas)) map.set(a.cas, a);
        }
        return [...map.values()];
      });
      filled.push(`${L.allergens} (${hit.allergens.length})`);
    } else if (overwriteExisting) {
      setAllergens([]);
    }
    setLastSources(hit.sources);
    setLastHit(hit);
    setDirty(true);
    setErrors((e) => {
      const next = { ...e };
      delete next.name;
      delete next.cas;
      return next;
    });
    return filled;
  };

  const runLookup = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? lookup).trim();
    if (!q) return;
    if (overrideQuery) setLookup(overrideQuery);
    setLookupBusy(true);
    try {
      const res = await lookupMaterial(q);
      if (!res.ok) {
        pushToast({ message: L.lookupNone, tone: 'warn' });
        return;
      }
      const filled = applyHit(res.hit, !initial);
      pushToast({
        message: filled.length
          ? L.lookupDone.replace('{what}', filled.join(', '))
          : L.lookupNothing,
        tone: 'ok',
      });
    } catch {
      pushToast({ message: L.lookupNone, tone: 'bad' });
    } finally {
      setLookupBusy(false);
    }
  };

  const handlePdfUpload = async (fileList: FileList | File[]) => {
    const files = [...fileList].filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    if (!files.length) {
      pushToast({
        message: nl ? 'Kies een geldig PDF-bestand (IFRA-certificaat of SDS).' : 'Please select a valid PDF file (IFRA certificate or SDS).',
        tone: 'warn',
      });
      return;
    }
    await requestAiNotice(); // WP-E: zonder AI leest de eigen parser verder
    setPdfBusy(true);
    try {
      const fd = new FormData();
      for (const file of files.slice(0, 3)) fd.append('files', file);
      const res = await parseMaterialPdfs(fd);

      if (!res.ok) {
        pushToast({
          message:
            res.reason === 'size'
              ? nl ? 'PDF is groter dan 8 MB.' : 'PDF exceeds 8 MB limit.'
              : nl ? 'Kon geen IFRA- of SDS-gegevens uit deze PDF lezen.' : 'Could not extract IFRA or SDS data from this PDF.',
          tone: 'bad',
        });
        return;
      }

      /* Bij bewerken blijven je eigen naam, familie, piramide en notities intact; IFRA & allergenen uit de PDF worden wél bijgewerkt. */
      const filled = applyHit(res.hit, !initial, { overwriteSafety: true });
      const docLabel =
        res.hit.docType === 'combined'
          ? 'IFRA + SDS'
          : res.hit.docType === 'ifra'
            ? 'IFRA'
            : res.hit.docType === 'sds'
              ? 'SDS'
              : 'PDF';
      pushToast({
        message: nl
          ? `${docLabel} uitgelezen: ${filled.join(', ') || 'basisgegevens ingevuld'}.`
          : `Parsed ${docLabel}: ${filled.join(', ') || 'basic info filled'}.`,
        tone: 'ok',
      });
    } catch {
      pushToast({
        message: nl ? 'Fout bij het uitlezen van het PDF-bestand.' : 'Failed to parse PDF file.',
        tone: 'bad',
      });
    } finally {
      setPdfBusy(false);
    }
  };

  /* The extract button is disabled until there are at least four characters. */
  const runDescriptionExtract = async () => {
    const txt = descText.trim();
    await requestAiNotice(); // WP-E: zonder AI leest de eigen parser verder
    setDescBusy(true);
    try {
      const res = await analyzeMaterialDescription(txt, name.trim() || null);
      if (!res.ok) {
        pushToast({
          message: nl ? 'Kon geen eigenschappen uit deze tekst halen.' : 'Could not extract properties from this text.',
          tone: 'warn',
        });
        return;
      }
      const filled = applyHit(res.hit, false);
      pushToast({
        message: filled.length
          ? L.lookupDone.replace('{what}', filled.join(', '))
          : L.lookupNothing,
        tone: filled.length ? 'ok' : 'warn',
      });
    } catch {
      pushToast({
        message: nl ? 'Fout bij het analyseren van de tekst.' : 'Failed to analyze description text.',
        tone: 'bad',
      });
    } finally {
      setDescBusy(false);
    }
  };

  const addAllergenRow = () => {
    const n = newAllergenName.trim();
    const c = newAllergenCas.trim();
    const p = num(newAllergenPct);
    if (!n || !c || !isValidCas(c) || p == null || p <= 0 || p > 100) {
      pushToast({
        message: nl ? 'Vul een geldige allergeennaam, CAS-nummer en percentage (0-100) in.' : 'Enter a valid allergen name, CAS number, and percentage (0-100).',
        tone: 'warn',
      });
      return;
    }
    setAllergens((cur) => {
      const rest = cur.filter((a) => a.cas !== c);
      return [...rest, { name: n, cas: c, pct: p }];
    });
    setNewAllergenName('');
    setNewAllergenCas('');
    setNewAllergenPct('');
    setDirty(true);
  };

  const markSelfAsAllergen = () => {
    const cleanCas = cas.trim();
    if (!cleanCas || !isValidCas(cleanCas)) {
      setOpen((current) => ({ ...current, tech: true }));
      pushToast({
        message: nl ? 'Vul eerst een geldig CAS-nummer in.' : 'Enter a valid CAS number first.',
        tone: 'warn',
      });
      return;
    }
    const label = inci.trim() || name.trim() || cleanCas;
    setAllergens((cur) => {
      const rest = cur.filter((a) => a.cas !== cleanCas);
      return [{ name: label, cas: cleanCas, pct: 100 }, ...rest];
    });
    setDirty(true);
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = L.errMatName;
    if (cas.trim() && !isValidCas(cas.trim())) next.cas = L.errCas;
    const dil = num(dilutionPct);
    if (dil == null || dil <= 0 || dil > 100) next.dilution_pct = L.errMatPct;

    setErrors(next);
    if (Object.keys(next).length) {
      event.preventDefault();
      setTimeout(() => summary.current?.focus(), 0);
    } else {
      setDirty(false);
    }
  };

  const cat4Val = ifraMap['4'] ?? '';
  const ifraCount = Object.values(ifraMap).filter((v) => v.trim() !== '').length;

  /* Wat er in een dichte groep zit, in één regel. */
  const f = makeFormat(locale);
  const cat4Num = num(cat4Val) ?? (ifraCount ? null : knownIfra?.cat4 ?? null);
  const allergenText = allergens.length === 1 ? k.kMatAllergen1 : allergens.length ? fill(k.kMatAllergens, { n: allergens.length }) : '';
  const safetyWarn = !ifraCount && ifraAmendment !== 'none' && !knownIfra ? k.kMatNoIfra : null;
  const limitText = ifraAmendment === 'none' || (cat4Num ?? 0) >= 100 ? k.kMatNoLimit : cat4Num != null ? fill(k.kMatCat4, { pct: ifraPct(f, cat4Num) }) : ifraCount ? `${ifraCount} / ${IFRA_CATS.length} IFRA` : '';
  const safetySummary = [limitText, allergenText].filter(Boolean).join(' · ');
  const costSummary = [
    kind !== 'solvent' && (solvent.trim() ? fill(k.kIn, { pct: `${dilutionPct}%`, solvent }) : `${dilutionPct}%`),
    pricePerG != null && `${f.num(pricePerG, pricePerG < 1 ? 3 : 2)} / g`,
  ].filter(Boolean).join(' · ');
  const techSummary = [cas, supplier].filter(Boolean).join(' · ') || k.kMatTechEmpty;
  const group = (name: GroupName) => {
    const wrong = GROUP_FIELDS[name].some((field) => allErrors[field]);
    return { open: wrong || Boolean(open[name]), onToggle: () => setOpen((current) => ({ ...current, [name]: !current[name] })) };
  };

  /* Slim starten: zoek op CAS/naam of sleep een IFRA/SDS-PDF. Bij een nieuwe grondstof bovenaan, anders in een paneel. */
  const intake = (
    <>
      {lastSources.length > 0 && (
        <p className="mt-0 mb-2 text-xs text-muted">
          {nl ? 'Bron:' : 'Sources:'} {lastSources.join(' · ').toUpperCase()}
        </p>
      )}
      <div className={cx('grid gap-4', !initial && 'md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]')}>
        {/* Pad 1: CAS / naam zoeken */}
        <div className="relative rounded-card border border-line bg-solid/60 p-3.5">
          <label htmlFor="m-lookup" className="mb-1.5 block text-xs font-medium text-muted">
            {nl ? 'Losse grondstof of olie (CAS-nummer of naam)' : 'Single material or oil (CAS number or name)'}
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
              <Input
                id="m-lookup"
                type="text"
                value={lookup}
                onChange={(e) => setLookup(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void runLookup();
                  }
                }}
                placeholder={L.lookupPlaceholder}
                className="pl-8"
                autoComplete="off"
              />
            </div>
            <Button variant={initial ? 'primary' : 'secondary'} onClick={() => void runLookup()} aria-busy={lookupBusy} disabled={lookupBusy || !lookup.trim()}>
              {lookupBusy ? L.lookupBusy : L.lookupBtn}
            </Button>
          </div>
          {suggestions.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5" role="listbox" aria-label={nl ? 'Suggesties' : 'Suggestions'}>
              {suggestions.map((s) => (
                <button
                  key={s.cas}
                  type="button"
                  onClick={() => void runLookup(s.cas)}
                  className="rounded-control border border-line bg-fill/60 px-2.5 py-1 text-left text-xs text-ink transition-colors hover:bg-tint hover:text-accent-ink"
                >
                  <span className="font-medium">{s.name}</span>{' '}
                  <span className="font-mono text-2xs text-muted">{s.cas}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Pad 2: IFRA / SDS PDF dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (e.dataTransfer.files?.length) void handlePdfUpload(e.dataTransfer.files);
          }}
          className={cx(
            'flex flex-col justify-between rounded-card border border-dashed p-3.5 transition-colors',
            dragOver ? 'border-accent bg-tint/50' : 'border-line bg-solid/50 hover:border-accent/60',
          )}
        >
          <div className="flex items-start gap-2.5">
            <FileText className="mt-0.5 size-4 shrink-0 text-accent-ink" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="m-0 text-sm font-medium text-ink">
                {nl ? 'Parfumolie? Sleep IFRA-certificaat + SDS (PDF)' : 'Fragrance oil? Drop IFRA certificate + SDS (PDF)'}
              </p>
              <p className="m-0 mt-0.5 text-xs text-muted">
                {nl ? 'Leest automatisch limieten (Cat. 1–12), allergenen en UFI.' : 'Extracts category limits (1–12), allergens, and UFI automatically.'}
              </p>
            </div>
          </div>
          <div className="mt-2.5 flex items-center gap-2">
            <input
              ref={pdfInputRef}
              type="file"
              aria-label={(nl ? D.nl : D.en).dSdsUpload}
              accept=".pdf,application/pdf"
              multiple
              className="sr-only"
              onChange={(e) => {
                if (e.target.files?.length) void handlePdfUpload(e.target.files);
                e.target.value = '';
              }}
            />
            <Button size="sm" variant="secondary" onClick={() => pdfInputRef.current?.click()} aria-busy={pdfBusy} disabled={pdfBusy}>
              {pdfBusy ? <Spinner size={14} /> : <Upload className="size-3.5" aria-hidden="true" />}
              {pdfBusy
                ? nl ? 'Document lezen…' : 'Reading PDF…'
                : nl ? 'Kies PDF-bestand(en)' : 'Choose PDF file(s)'}
            </Button>
          </div>
        </div>
      </div>

      {/* Optionele omschrijving / leverancierstekst voor extra geur-, IFRA- of verdunningsinfo */}
      <div className="mt-3 rounded-card border border-line bg-solid/45 px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setDescOpen((v) => !v)}
            aria-expanded={descOpen}
            className="flex items-center gap-2 text-left text-sm font-medium text-ink hover:text-accent-ink"
          >
            <Sparkles className="size-3.5 text-accent-ink" aria-hidden="true" />
            <span>
              {nl
                ? 'Extra productomschrijving plakken (optioneel)'
                : 'Paste extra product description (optional)'}
            </span>
            <ChevronDown className={cx('size-3.5 text-muted transition-transform', descOpen && 'rotate-180')} aria-hidden="true" />
          </button>
          {!descOpen && (
            <span className="hidden text-xs text-muted sm:inline">
              {nl ? 'Haalt geurnoten, piramide, sterkte & dosering eruit' : 'Extracts scent notes, pyramid, strength & dosage'}
            </span>
          )}
        </div>

        {descOpen && (
          <div className="mt-2.5 space-y-2 border-t border-line/70 pt-2.5">
            <textarea
              rows={3}
              value={descText}
              onChange={(e) => setDescText(e.target.value)}
              placeholder={
                nl
                  ? 'Plak hier de webshoptekst of eigen notities (bijv. "Rokerig oudh, mirre en leer. Basisnoot, sterkte 4, 10% in DPG, IFRA Cat 4 max 15%...")'
                  : 'Paste supplier/webshop copy or your notes (e.g. "Smoky oud, myrrh resin, dry wood. Base note, strength 4, 10% in DPG, IFRA Cat 4 max 15%...")'
              }
              className="w-full rounded-control border border-line bg-solid px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-accent focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted">
                {nl
                  ? 'Vult lege velden aan zonder reeds geladen PDF-gegevens te overschrijven.'
                  : 'Fills missing fields without overwriting already loaded PDF data.'}
              </span>
              <Button size="sm" variant="secondary" onClick={() => void runDescriptionExtract()} aria-busy={descBusy} disabled={descBusy || descText.trim().length < 4}>
                {descBusy ? <Spinner size={14} /> : <Sparkles className="size-3.5" aria-hidden="true" />}
                {descBusy
                  ? nl ? 'Analyseren…' : 'Analyzing…'
                  : nl ? 'Haal info eruit' : 'Extract info'}
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Extractie-overzicht: toont direct gevonden velden, UFI, IFRA 51-status en Rubriek 3 samenstelling */}
      {lastHit && (
        <div className="mt-4 rounded-card border border-line bg-solid/70 p-3.5 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {lastHit.docType && lastHit.docType !== 'unknown' && (
                <span className="font-semibold text-ink">
                  {lastHit.docType === 'combined'
                    ? 'IFRA + SDS'
                    : lastHit.docType === 'ifra'
                      ? nl ? 'IFRA-certificaat' : 'IFRA certificate'
                      : 'SDS'}
                </span>
              )}
              {lastHit.cas && (
                <span className="text-muted">
                  CAS <span className="font-mono text-ink">{lastHit.cas}</span>
                </span>
              )}
              {lastHit.ufi && (
                <span className="text-muted">
                  UFI <span className="font-mono text-ink">{lastHit.ufi}</span>
                </span>
              )}
              {lastHit.supplier && (
                <span className="text-muted">
                  {nl ? 'Leverancier:' : 'Supplier:'} <span className="text-ink">{lastHit.supplier}</span>
                </span>
              )}
              {lastHit.density != null && (
                <span className="text-muted">
                  {nl ? 'Dichtheid:' : 'Density:'} <span className="font-mono text-ink">{lastHit.density}</span>
                </span>
              )}
            </div>
            <span className="text-xs text-muted">
              {nl ? 'EU-allergenen:' : 'EU allergens:'}{' '}
              <strong className="font-mono text-ink">{lastHit.allergens?.length ?? 0}</strong>
            </span>
          </div>

          {lastHit.ifraStatus && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-fill/40 px-3 py-2 text-xs">
              <span className="text-ink">
                {lastHit.ifraStatus === 'parsed' &&
                  (nl
                    ? `IFRA-limieten uit PDF geladen (${Object.keys(lastHit.ifra ?? {}).length} categorieën).`
                    : `IFRA limits loaded from PDF (${Object.keys(lastHit.ifra ?? {}).length} categories).`)}
                {lastHit.ifraStatus === 'from_ifra_db' &&
                  (nl
                    ? `IFRA 51-limieten automatisch gekoppeld via CAS (${Object.keys(lastHit.ifra ?? {}).length} categorieën).`
                    : `IFRA 51 limits matched by CAS (${Object.keys(lastHit.ifra ?? {}).length} categories).`)}
                {lastHit.ifraStatus === 'from_ifra_annex' &&
                  (nl
                    ? `Indicatieve IFRA 51-limieten berekend uit de officiële Annex op basis van typische bestanddelen (${Object.keys(lastHit.ifra ?? {}).length} categorieën). Een eigen leveranciers-IFRA heeft altijd voorrang.`
                    : `Indicative IFRA 51 limits derived from the official Annex using typical constituents (${Object.keys(lastHit.ifra ?? {}).length} categories). Your supplier IFRA certificate always prevails.`)}
                {lastHit.ifraStatus === 'no_restriction' &&
                  (nl
                    ? `IFRA 51 heeft geen standaard voor CAS ${lastHit.cas ?? ''}. Dat is geen vrijbrief: EU-allergenen moeten nog steeds op het etiket.`
                    : `IFRA 51 has no standard for CAS ${lastHit.cas ?? ''}. That is not a clean bill: EU allergen labelling still applies.`)}
                {lastHit.ifraStatus === 'specification' &&
                  (nl
                    ? 'IFRA stelt een kwaliteitseis voor deze stof (bv. een peroxidewaarde), geen %-limiet. Bevestig dit bij je leverancier.'
                    : 'IFRA sets a quality requirement for this substance (such as a peroxide value), not a % limit. Confirm with your supplier.')}
                {lastHit.ifraStatus === 'invalid_cas' &&
                  (nl
                    ? 'Dit CAS-nummer klopt niet (controlecijfer). Controleer het, anders blijft de stof niet gecontroleerd.'
                    : 'This CAS number fails its check digit. Fix it, or the material stays not verified.')}
                {lastHit.ifraStatus === 'missing_cert' &&
                  (nl
                    ? 'Dit SDS bevat geen IFRA-tabel. Upload ook het IFRA-certificaat van deze parfumolie voor max. % per categorie.'
                    : 'This SDS has no IFRA table. Upload the fragrance oil IFRA certificate too for category limits.')}
              </span>
            </div>
          )}

          {lastHit.constituents && lastHit.constituents.length > 0 && (
            <div className="mt-2.5 border-t border-line pt-2.5">
              <p className="m-0 mb-1.5 text-xs font-medium text-muted">
                {nl
                  ? `Rubriek 3 samenstelling (${lastHit.constituents.length}):`
                  : `Section 3 composition (${lastHit.constituents.length}):`}
              </p>
              <div className="grid gap-1 sm:grid-cols-2">
                {lastHit.constituents.map((c) => (
                  <div
                    key={c.cas}
                    className="flex items-center justify-between gap-2 rounded-control border border-line/70 bg-surface px-2.5 py-1 text-xs"
                  >
                    <span className="truncate text-ink" title={c.name}>
                      {c.name}{' '}
                      <span className="font-mono text-2xs text-muted">{c.cas}</span>
                    </span>
                    <span className="shrink-0 font-mono text-muted tabular-nums">
                      {c.pct}% · {c.isAllergen ? (nl ? 'EU-allergeen' : 'EU allergen') : nl ? 'Bestanddeel' : 'Constituent'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );

  return (
    <form action={action} onSubmit={submit} noValidate className="space-y-3">
      {state.duplicate && (
        <div
          ref={dupRef}
          tabIndex={-1}
          role="alert"
          className="rounded-card border border-accent/35 bg-tint/70 px-4 py-3.5 text-sm focus:outline-none"
        >
          <p className="m-0 font-medium text-ink">
            {nl ? 'Deze grondstof bestaat al' : 'This material already exists'}:{' '}
            <strong>{state.duplicate.name}</strong>
            {state.duplicate.cas ? (
              <span className="font-mono text-xs text-muted tabular-nums"> · {state.duplicate.cas}</span>
            ) : null}
          </p>
          <p className="mt-1 text-sm text-muted">
            {nl
              ? 'Werk de bestaande direct bij met wat je net invulde (zonder gegevens te verliezen), open hem apart, of maak toch een nieuwe aan.'
              : 'Update the existing material directly with what you just entered, open it separately, or create a new entry anyway.'}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              name="merge_into"
              value={state.duplicate.id}
              variant="primary"
              size="sm"
              disabled={pending}
              aria-busy={pending}
            >
              {nl ? 'Bestaande bijwerken' : 'Update existing'}
            </Button>
            <ButtonLink
              href={`/app/materials/edit/${state.duplicate.id}`}
              variant="secondary"
              size="sm"
              onClick={() => setDirty(false)}
            >
              {nl ? 'Bestaande openen' : 'Open existing'}
            </ButtonLink>
            <Button
              type="submit"
              name="force"
              value="1"
              size="sm"
              variant="quiet"
              disabled={pending}
              aria-busy={pending}
            >
              {nl ? 'Toch apart toevoegen' : 'Add separately'}
            </Button>
          </div>
        </div>
      )}
      <ErrorSummary ref={summary} title={state.error ?? L.summaryTitle} errors={allErrors} prefix="m-" />
      {/* A save failure without field errors (database, merge target gone) has no list to show, so say it here. */}
      {state.error && !Object.values(allErrors).some(Boolean) && (
        <Notice tone="bad" role="alert">
          {state.error}
        </Notice>
      )}
      <input type="hidden" name="id" value={initial?.id ?? ''} />
      <input type="hidden" name="new_id" value={newId} />
      <input type="hidden" name="return_to" value={returnTo ?? ''} />
      <input type="hidden" name="ifra" value={serializedIfra} />
      <input type="hidden" name="ifra_amendment" value={ifraAmendment} />
      <input type="hidden" name="allergens" value={serializedAllergens} />
      <input type="hidden" name="note_position" value={notePos} />
      <input type="hidden" name="strength" value={strength} />
      <input type="hidden" name="is_solvent" value={kind === 'solvent' ? 'on' : ''} />

      {initial ? (
        <>
          <Button onClick={() => setIntakeOpen(true)}>
            <Sparkles aria-hidden="true" />
            {k.kMatFill}
          </Button>
          <Drawer open={intakeOpen} onClose={() => setIntakeOpen(false)} title={k.kMatFillTitle} size="md">
            {intake}
          </Drawer>
        </>
      ) : (
        <section className="card rounded-shell p-5">
          <div className="mb-3 flex items-center gap-2">
            <Sparkles className="size-4 text-accent-ink" aria-hidden="true" />
            <h2 className="m-0 text-md font-semibold">{nl ? 'Automatisch invullen via CAS, naam of PDF' : 'Auto-fill from CAS, name, or PDF'}</h2>
          </div>
          {intake}
        </section>
      )}

      <div className="space-y-3">
          <section className="card rounded-card p-5">
            <h2 className="mb-4 text-md font-semibold">{k.kMatBasics}</h2>

            <div className="grid gap-x-4 sm:grid-cols-2">
              <Field label={L.mName} htmlFor="m-name" error={allErrors.name} className="sm:col-span-2">
                <Input
                  id="m-name"
                  name="name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setDirty(true);
                    if (errors.name && e.target.value.trim()) setErrors((c) => { const n = { ...c }; delete n.name; return n; });
                  }}
                  aria-invalid={Boolean(allErrors.name)}
                  aria-describedby={describedBy('m-name', undefined, allErrors.name)}
                  placeholder={nl ? 'Bijv. Bergamotolie of Midnight Amber' : 'E.g. Bergamot oil or Midnight Amber'}
                  autoComplete="off"
                />
              </Field>

              <div className="sm:col-span-2">
            <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label={nl ? 'Type grondstof' : 'Material type'}>
              {KIND_OPTIONS.map((opt) => {
                const active = kind === opt.value;
                return (
                  <button
                    key={opt.value}
                    title={nl ? opt.descNl : opt.descEn}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setKind(opt.value);
                      if (opt.value === 'fragrance_oil' && !inci.trim()) setInci('PARFUM');
                      setDirty(true);
                    }}
                    className={cx(
                      'min-h-9 rounded-control border px-3 text-sm font-medium transition-colors max-sm:min-h-11',
                      active ? 'border-accent bg-tint/55 text-accent-ink' : 'border-line text-ink hover:bg-fill/40',
                    )}
                  >
                    {nl ? opt.nl : opt.en}
                  </button>
                );
              })}
            </div>
              </div>

              {kind !== 'solvent' && (
                <>
                  <div className="mb-4">
                    <span className="mb-1.5 block text-sm font-medium">{L.mPos}</span>
                    <div className="grid grid-cols-4 gap-1 rounded-control bg-fill p-1">
                      {([
                        ['', '—'],
                        ['top', L.fTop],
                        ['heart', L.fHeart],
                        ['base', L.fBase],
                      ] as const).map(([val, label]) => (
                        <button
                          key={val || 'none'}
                          type="button"
                          aria-pressed={notePos === val}
                          onClick={() => {
                            setNotePos(val);
                            setDirty(true);
                          }}
                          className={cx(
                            'h-7 rounded-sm text-xs font-medium transition-colors',
                            notePos === val ? 'bg-solid text-ink shadow-soft' : 'text-muted hover:text-ink',
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mb-4">
                    <span className="mb-1.5 block text-sm font-medium">{L.mStrength}</span>
                    <div className="grid grid-cols-4 gap-1 rounded-control bg-fill p-1">
                      {(['1', '2', '3', '4'] as const).map((val) => {
                        const active = strength === val;
                        return (
                          <button
                            key={val}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              setStrength(active ? '' : val);
                              setDirty(true);
                            }}
                            title={L[`strength${val}`]}
                            className={cx(
                              'h-7 rounded-sm font-mono text-xs font-medium tabular-nums transition-colors',
                              active ? 'bg-solid text-ink shadow-soft' : 'text-muted hover:text-ink',
                            )}
                          >
                            {val}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <Field label={L.mFamily} htmlFor="m-family">
                    <Input
                      id="m-family"
                      name="family"
                      type="text"
                      list="scent-families"
                      value={family}
                      onChange={(e) => {
                        setFamily(e.target.value);
                        setDirty(true);
                      }}
                      placeholder={nl ? 'Bijv. citrus, houtig, amber…' : 'E.g. citrus, woody, amber…'}
                      autoComplete="off"
                    />
                    <datalist id="scent-families">
                      {SCENT_FAMILIES.map((f) => (
                        <option key={f.key} value={locale === 'nl' ? f.nl : f.en} />
                      ))}
                      {ownFamilies.map((f) => (
                        <option key={f.key} value={f.label} />
                      ))}
                    </datalist>
                    {ownFamilies.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {ownFamilies.map((f) => {
                          const active = family.trim().toLowerCase() === f.label.toLowerCase();
                          return (
                            <button
                              key={f.key}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                setFamily(active ? '' : f.label);
                                setDirty(true);
                              }}
                              className={cx(
                                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs transition-colors',
                                active ? 'border-transparent bg-accent font-semibold text-on-accent' : 'border-line text-ink hover:bg-fill',
                              )}
                            >
                              <span className="size-2 rounded-full" style={{ background: f.color }} aria-hidden="true" />
                              {f.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </Field>

                  {initialTags !== undefined && (
                    <Field label="Tags" htmlFor="m-tags" help={nl ? 'Eigen labels om te groeperen en te filteren.' : 'Your own labels to group and filter.'}>
                      <TagInput
                        id="m-tags"
                        value={tags}
                        onChange={(next) => {
                          setTags(next);
                          setDirty(true);
                        }}
                        suggestions={tagSuggestions}
                        nl={nl}
                      />
                    </Field>
                  )}

                  <Field label={L.mOdor} htmlFor="m-odor_desc" className="mb-0 sm:col-span-2">
                    <Input
                      id="m-odor_desc"
                      name="odor_desc"
                      type="text"
                      value={odorDesc}
                      onChange={(e) => {
                        setOdorDesc(e.target.value);
                        setDirty(true);
                      }}
                      placeholder={nl ? 'Bijv. fris citrus, warm ceder…' : 'E.g. crisp citrus, dry cedar…'}
                      autoComplete="off"
                    />
                  </Field>
                </>
              )}
            </div>
          </section>

          {/* Blok 2: Veiligheid, IFRA & Allergenen */}
          {kind !== 'solvent' && (
            <FormGroup id="m-ifra" name="safety" title={k.kMatSafety} summary={safetySummary} warn={safetyWarn} {...group('safety')}>
              {/* Cat 4 spotlight + uitklapbare 18-categorieën grid */}
              <div className="rounded-control border border-line bg-solid/60 p-3.5">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="min-w-[180px] flex-1">
                    <label htmlFor="m-ifra-cat4" className="mb-1 block text-sm font-medium">
                      {nl ? 'Max. in parfum (IFRA Cat. 4, %)' : 'Max in fine fragrance (IFRA Cat. 4, %)'}
                    </label>
                    <div className="flex items-center gap-2">
                      <Input
                        id="m-ifra-cat4"
                        type="text"
                        inputMode="decimal"
                        value={cat4Val}
                        onChange={(e) => {
                          setIfraMap((c) => ({ ...c, '4': e.target.value }));
                          if (e.target.value.trim() && ifraAmendment === 'none') setIfraAmendment('');
                          setDirty(true);
                        }}
                        placeholder={
                          ifraAmendment === 'none'
                            ? nl
                              ? 'Geen limiet'
                              : 'No limit'
                            : nl
                              ? 'Bijv. 12.5 of 100'
                              : 'E.g. 12.5 or 100'
                        }
                        className="max-w-[140px] font-mono tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setIfraMap((c) => ({ ...c, '4': '100' }));
                          if (ifraAmendment === 'none') setIfraAmendment('IFRA 51');
                          setDirty(true);
                        }}
                        className="h-[34px] rounded-control border border-line px-2.5 text-xs text-muted hover:bg-fill hover:text-ink"
                      >
                        100% ({nl ? 'vrij' : 'no limit'})
                      </button>
                    </div>
                  </div>
                  <Button size="sm" variant="quiet" onClick={() => setShowAllCats((v) => !v)}>
                    {showAllCats
                      ? nl ? 'Verberg alle 18 categorieën' : 'Hide all 18 categories'
                      : nl ? `Alle 18 IFRA-categorieën (${ifraCount})` : `All 18 IFRA categories (${ifraCount})`}
                    <ChevronDown className={cx('size-3.5 transition-transform', showAllCats && 'rotate-180')} aria-hidden="true" />
                  </Button>
                </div>

                {showAllCats && (
                  <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3 sm:grid-cols-6">
                    {IFRA_CATS.map((cat) => (
                      <div key={cat}>
                        <label htmlFor={`ifra-c-${cat}`} className="mb-0.5 block font-mono text-2xs text-muted">
                          Cat. {cat}
                        </label>
                        <Input
                          id={`ifra-c-${cat}`}
                          type="text"
                          inputMode="decimal"
                          value={ifraMap[cat] ?? ''}
                          onChange={(e) => {
                            setIfraMap((c) => ({ ...c, [cat]: e.target.value }));
                            if (e.target.value.trim() && ifraAmendment === 'none') setIfraAmendment('');
                            setDirty(true);
                          }}
                          placeholder="—"
                          className="h-8 px-2 font-mono text-xs tabular-nums"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Visuele allergenenlijst; #m-allergens is het doel van "Samenstelling toevoegen" in de batchcontrole. */}
              <div id="m-allergens" className="mt-4 scroll-mt-20">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">
                    {L.allergens} ({allergens.length})
                  </span>
                  {kind !== 'fragrance_oil' && (
                    <Button size="sm" variant="quiet" onClick={markSelfAsAllergen}>
                      <Check className="size-3.5" aria-hidden="true" />
                      {nl ? 'Zelf EU-allergeen (100%)' : 'Self is allergen (100%)'}
                    </Button>
                  )}
                </div>

                {allergens.length > 0 && (
                  <ul className="mb-3 divide-y divide-line overflow-hidden rounded-control border border-line bg-solid/50 p-0">
                    {allergens.map((item) => (
                      <li key={item.cas} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                        <div className="min-w-0 flex-1">
                          <span className="font-medium text-ink">{item.name}</span>
                          <span className="ml-2 font-mono text-xs text-muted">{item.cas}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Input
                            type="text"
                            inputMode="decimal"
                            aria-label={`${item.name} %`}
                            value={String(item.pct)}
                            onChange={(e) => {
                              const nextVal = num(e.target.value);
                              if (nextVal != null && nextVal >= 0 && nextVal <= 100) {
                                setAllergens((cur) => cur.map((a) => (a.cas === item.cas ? { ...a, pct: nextVal } : a)));
                                setDirty(true);
                              }
                            }}
                            className="h-7 w-20 px-2 text-right font-mono text-xs tabular-nums"
                          />
                          <span className="text-xs text-muted">%</span>
                          <button
                            type="button"
                            onClick={() => {
                              setAllergens((cur) => cur.filter((a) => a.cas !== item.cas));
                              setDirty(true);
                            }}
                            aria-label={`${L.del}: ${item.name}`}
                            className="grid size-7 place-items-center rounded-control text-muted hover:bg-danger/10 hover:text-danger"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {/* Inline allergeen toevoegen zonder pipe-syntax */}
                <div className="grid grid-cols-[minmax(0,1.2fr)_110px_76px_auto] gap-1.5">
                  <Input
                    type="text"
                    list="eu-allergens-list"
                    value={newAllergenName}
                    onChange={(e) => {
                      const v = e.target.value;
                      setNewAllergenName(v);
                      const match = EU_ALLERGENS.find(([an]) => an.toLowerCase() === v.toLowerCase());
                      if (match) setNewAllergenCas(match[1]);
                    }}
                    placeholder={nl ? 'Allergeen (bijv. Linalool)' : 'Allergen (e.g. Linalool)'}
                    className="h-8 text-xs"
                  />
                  <datalist id="eu-allergens-list">
                    {EU_ALLERGENS.map(([an, cas]) => (
                      <option key={`${an}-${cas}`} value={an} />
                    ))}
                  </datalist>
                  <Input
                    type="text"
                    value={newAllergenCas}
                    onChange={(e) => setNewAllergenCas(e.target.value)}
                    placeholder="CAS"
                    className="h-8 font-mono text-xs"
                  />
                  <Input
                    type="text"
                    inputMode="decimal"
                    value={newAllergenPct}
                    onChange={(e) => setNewAllergenPct(e.target.value)}
                    placeholder="%"
                    className="h-8 text-right font-mono text-xs tabular-nums"
                  />
                  <Button size="sm" variant="secondary" onClick={addAllergenRow} className="h-8 px-2.5" aria-label={L.labAdd}>
                    <Plus className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </FormGroup>
          )}

          <FormGroup id="m-cost" name="cost" title={k.kMatCost} summary={costSummary} {...group('cost')}>
            {kind !== 'solvent' && (
              <>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {DILUTION_CHIPS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setDilutionPct(String(pct));
                        setDirty(true);
                      }}
                      className={cx(
                        'rounded-control border px-2.5 py-1 font-mono text-xs tabular-nums transition-colors',
                        Number(dilutionPct) === pct
                          ? 'border-accent bg-tint font-semibold text-accent-ink'
                          : 'border-line bg-fill/40 text-muted hover:text-ink',
                      )}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
                <div className="grid gap-x-3 sm:grid-cols-2">
                  <Field label={L.mDilution} htmlFor="m-dilution_pct" error={allErrors.dilution_pct}>
                    <Input
                      id="m-dilution_pct"
                      name="dilution_pct"
                      type="text"
                      inputMode="decimal"
                      value={dilutionPct}
                      onChange={(e) => {
                        setDilutionPct(e.target.value);
                        setDirty(true);
                      }}
                      aria-invalid={Boolean(allErrors.dilution_pct)}
                      aria-describedby={describedBy('m-dilution_pct', undefined, allErrors.dilution_pct)}
                      className="font-mono tabular-nums"
                    />
                  </Field>
                  <Field label={L.sSolvent} htmlFor="m-solvent">
                    <Input
                      id="m-solvent"
                      name="solvent"
                      type="text"
                      value={solvent}
                      onChange={(e) => {
                        setSolvent(e.target.value);
                        setDirty(true);
                      }}
                      placeholder="Ethanol / DPG"
                    />
                  </Field>
                </div>
                {parents.length > 0 && Number(dilutionPct) < 100 && (
                  <Field label={L.mParent} htmlFor="m-parent_id">
                    <Select
                      id="m-parent_id"
                      name="parent_id"
                      value={parentId}
                      onChange={(e) => {
                        setParentId(e.target.value);
                        setDirty(true);
                      }}
                    >
                      <option value="">{L.mNone}</option>
                      {parents.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </Select>
                  </Field>
                )}
              </>
            )}
            {kind === 'solvent' && <input type="hidden" name="dilution_pct" value="100" />}

            <div className="grid gap-x-3 sm:grid-cols-2">
              <Field label={L.mPrice} htmlFor="m-price" error={allErrors.price}>
                <Input
                  id="m-price"
                  name="price"
                  type="text"
                  inputMode="decimal"
                  value={price}
                  onChange={(e) => {
                    setPrice(e.target.value);
                    setDirty(true);
                  }}
                  aria-invalid={Boolean(allErrors.price)}
                  aria-describedby={describedBy('m-price', undefined, allErrors.price)}
                  className="font-mono tabular-nums"
                />
              </Field>
              <Field label={L.mPack} htmlFor="m-pack_g" error={allErrors.pack_g}>
                <Input
                  id="m-pack_g"
                  name="pack_g"
                  type="text"
                  inputMode="decimal"
                  value={packG}
                  onChange={(e) => {
                    setPackG(e.target.value);
                    setDirty(true);
                  }}
                  aria-invalid={Boolean(allErrors.pack_g)}
                  aria-describedby={describedBy('m-pack_g', undefined, allErrors.pack_g)}
                  className="font-mono tabular-nums"
                />
              </Field>
            </div>
            {pricePerG != null && (
              <p className="mt-0 mb-3 font-mono text-xs text-muted tabular-nums">
                {L.colPriceG}: {makeFormat(locale).num(pricePerG, pricePerG < 1 ? 3 : 2)} / g
              </p>
            )}

            <Field label={L.mLowStock} htmlFor="m-low_stock_g" error={allErrors.low_stock_g} className="mb-0">
              <Input
                id="m-low_stock_g"
                name="low_stock_g"
                type="text"
                inputMode="decimal"
                value={lowStockG}
                onChange={(e) => {
                  setLowStockG(e.target.value);
                  setDirty(true);
                }}
                placeholder={nl ? 'Optioneel (g)' : 'Optional (g)'}
                aria-invalid={Boolean(allErrors.low_stock_g)}
                aria-describedby={describedBy('m-low_stock_g', undefined, allErrors.low_stock_g)}
                className="font-mono tabular-nums"
              />
            </Field>
          </FormGroup>

          <FormGroup id="m-tech" name="tech" title={k.kMatTech} summary={techSummary} {...group('tech')}>
              <div className="grid gap-x-3 sm:grid-cols-2">
                <Field label={L.mCas} htmlFor="m-cas" error={allErrors.cas}>
                  <Input
                    id="m-cas"
                    name="cas"
                    type="text"
                    value={cas}
                    onChange={(e) => {
                      setCas(e.target.value);
                      setDirty(true);
                    }}
                    onBlur={() => {
                      const clean = cas.trim();
                      setErrors((c) => {
                        const n = { ...c };
                        if (clean && !isValidCas(clean)) n.cas = L.errCas;
                        else delete n.cas;
                        return n;
                      });
                    }}
                    aria-invalid={Boolean(allErrors.cas)}
                    aria-describedby={describedBy('m-cas', undefined, allErrors.cas)}
                    className="font-mono"
                    placeholder="78-70-6"
                  />
                </Field>
                <Field label={L.mInci} htmlFor="m-inci">
                  <Input
                    id="m-inci"
                    name="inci"
                    type="text"
                    value={inci}
                    onChange={(e) => {
                      setInci(e.target.value);
                      setDirty(true);
                    }}
                    placeholder={kind === 'fragrance_oil' ? 'PARFUM' : 'LINALOOL'}
                  />
                </Field>
                <Field label={L.mSupplier} htmlFor="m-supplier_name">
                  <Input
                    id="m-supplier_name"
                    name="supplier_name"
                    type="text"
                    value={supplier}
                    onChange={(e) => {
                      setSupplier(e.target.value);
                      setDirty(true);
                    }}
                  />
                </Field>
                <Field label={L.mDensity} htmlFor="m-density" error={allErrors.density}>
                  <Input
                    id="m-density"
                    name="density"
                    type="text"
                    inputMode="decimal"
                    value={density}
                    onChange={(e) => {
                      setDensity(e.target.value);
                      setDirty(true);
                    }}
                    aria-invalid={Boolean(allErrors.density)}
                    aria-describedby={describedBy('m-density', undefined, allErrors.density)}
                    className="font-mono tabular-nums"
                    placeholder="0.900"
                  />
                </Field>
                <Field label={L.mTenacity} htmlFor="m-tenacity_hours" error={allErrors.tenacity_hours}>
                  <Input
                    id="m-tenacity_hours"
                    name="tenacity_hours"
                    type="text"
                    inputMode="decimal"
                    value={tenacity}
                    onChange={(e) => {
                      setTenacity(e.target.value);
                      setDirty(true);
                    }}
                    aria-invalid={Boolean(allErrors.tenacity_hours)}
                    aria-describedby={describedBy('m-tenacity_hours', undefined, allErrors.tenacity_hours)}
                    className="font-mono tabular-nums"
                  />
                </Field>
              </div>
          </FormGroup>
      </div>

      {/* Opslaan / Annuleren — zweeft pas mee zodra je iets aanpast */}
      <div
        className={cx(
          'flex flex-wrap items-center justify-between gap-3 transition-[background,box-shadow,border-color] duration-150',
          dirty
            ? 'glass sticky bottom-3 z-20 rounded-card px-4 py-2.5'
            : 'border-t border-line pt-4',
        )}
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <Button type="submit" variant="primary" disabled={pending} aria-busy={pending}>
            {pending ? L.loading : initial ? (nl ? 'Wijzigingen opslaan' : 'Save changes') : L.mSave}
          </Button>
          {dirty && !leaving ? (
            <Button variant="quiet" disabled={pending} onClick={() => setLeaving(true)}>
              {L.cancel}
            </Button>
          ) : (
            <ButtonLink href={cancelHref} variant="quiet" onClick={() => setDirty(false)}>
              {L.cancel}
            </ButtonLink>
          )}
        </div>
        {dirty && (
          <span className="text-xs text-muted">
            {nl ? 'Niet-opgeslagen wijzigingen' : 'Unsaved changes'}
          </span>
        )}
      </div>

      {leaving && (
        <div role="status" className="card mt-2 rounded-card p-3 text-sm">
          <span>{L.unsaved} </span>
          <ButtonLink href={cancelHref} variant="danger" size="sm" className="ml-2" onClick={() => setDirty(false)}>
            {L.discard}
          </ButtonLink>
          <Button variant="quiet" size="sm" className="ml-1" onClick={() => setLeaving(false)}>
            {L.keepEditing}
          </Button>
        </div>
      )}
    </form>
  );
}
