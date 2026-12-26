'use client';
import { Spinner } from '@/components/ui/Spinner';

import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { Search } from 'lucide-react';
import { saveMaterial, type MatState } from '@/app/actions/formulas';
import { lookupMaterial, type MaterialLookupHit, type NearMatch } from '@/app/actions/lookup';
import { perfumeDraft } from '@/app/actions/perfumes';
import { allergensToText, ifraToText } from '@/lib/materials';
import { SCENT_FAMILIES, scentLabel } from '@/lib/materials/families';
import type { OwnFamily } from '@/lib/materials/tags';
import type { PerfumeRow } from '@/lib/types';
import PerfumeForm from '@/components/perfumes/PerfumeForm';
import { kText } from '@/lib/i18n/wp/k';
import { pushToast } from '@/components/ui/ToastProvider';
import { Button, Check, Dialog, DrawerActions, Field, Input, Notice, Segmented, chipClass, cx } from '@/components/ui';

type Tier = 'top' | 'heart' | 'base';
type MaterialPrefill = { name?: string; pos?: Tier; family?: string; solvent?: boolean; lookup?: boolean; cas?: string; returnTo?: string };
type Open = { kind: 'material'; prefill: MaterialPrefill; round: number } | { kind: 'perfume'; fromBatch?: string; round: number } | null;

const MATERIAL_NEW = '/app/materials/edit/new';
const PERFUME_NEW = '/app/collection/edit/new';

/** Opent het paneel voor een nieuwe grondstof, van waar je ook bent. */
export function openNewMaterial(prefill: MaterialPrefill = {}) {
  window.dispatchEvent(new CustomEvent('scent:new-material', { detail: prefill }));
}

function prefillFrom(url: URL): MaterialPrefill {
  const pos = url.searchParams.get('pos');
  const returnTo = url.searchParams.get('returnTo') ?? undefined;
  return {
    name: url.searchParams.get('name') ?? undefined,
    pos: pos === 'top' || pos === 'heart' || pos === 'base' ? pos : undefined,
    family: url.searchParams.get('family') ?? undefined,
    solvent: url.searchParams.get('kind') === 'solvent',
    lookup: url.searchParams.get('lookup') === '1',
    cas: url.searchParams.get('cas') ?? undefined,
    returnTo: returnTo && returnTo.startsWith('/app/') && !returnTo.startsWith('//') ? returnTo : undefined,
  };
}

/**
 * Eén keer in de app-layout. Elke link naar "nieuwe grondstof" of "nieuw parfum" opent hier een paneel,
 * zodat iets nieuws maken overal op dezelfde manier gaat. Zonder JavaScript blijven het gewone pagina's.
 */
export default function CreateDrawers({
  L,
  locale,
  axes,
  ownFamilies,
}: {
  L: Record<string, string>;
  locale: string;
  axes: string[];
  ownFamilies: OwnFamily[];
}) {
  const [open, setOpen] = useState<Open>(null);
  const round = useRef(0);
  const nl = locale === 'nl';
  const pathname = usePathname();

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.target === '_blank') return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === MATERIAL_NEW) {
        event.preventDefault();
        event.stopPropagation();
        round.current += 1;
        setOpen({ kind: 'material', prefill: prefillFrom(url), round: round.current });
      } else if (url.pathname === PERFUME_NEW) {
        event.preventDefault();
        event.stopPropagation();
        round.current += 1;
        setOpen({ kind: 'perfume', fromBatch: url.searchParams.get('fromBatch') ?? undefined, round: round.current });
      }
    };
    const onEvent = (event: Event) => {
      round.current += 1;
      setOpen({ kind: 'material', prefill: (event as CustomEvent<MaterialPrefill>).detail ?? {}, round: round.current });
    };
    document.addEventListener('click', onClick, true);
    window.addEventListener('scent:new-material', onEvent);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('scent:new-material', onEvent);
    };
  }, []);

  /* Naar een andere pagina: paneel dicht. */
  useEffect(() => setOpen(null), [pathname]);

  const close = () => setOpen(null);

  return (
    <>
      <Dialog
        open={open?.kind === 'material'}
        onClose={close}
        title={L.matNew}
        description={nl ? 'Zoek op naam of CAS-nummer. Prijs, voorraad en verdunningen vul je daarna in.' : 'Search by name or CAS number. Price, stock and dilutions come after.'}
        size="sm"
      >
        {open?.kind === 'material' && (
          <NewMaterialForm key={open.round} L={L} nl={nl} prefill={open.prefill} ownFamilies={ownFamilies} onDone={close} />
        )}
      </Dialog>
      <Dialog open={open?.kind === 'perfume'} onClose={close} title={L.newPerfume} size="md">
        {open?.kind === 'perfume' && (
          <NewPerfume key={open.round} L={L} axes={axes} fromBatch={open.fromBatch} onDone={close} />
        )}
      </Dialog>
    </>
  );
}

function NewPerfume({ L, axes, fromBatch, onDone }: { L: Record<string, string>; axes: string[]; fromBatch?: string; onDone: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const [draft, setDraft] = useState<PerfumeRow | null | undefined>(fromBatch ? undefined : null);

  useEffect(() => {
    if (!fromBatch) return;
    let live = true;
    perfumeDraft(fromBatch)
      .then((row) => live && setDraft(row))
      .catch(() => live && setDraft(null));
    return () => {
      live = false;
    };
  }, [fromBatch]);

  if (draft === undefined) {
    return (
      <p className="flex items-center gap-2 py-6 text-sm text-muted">
        <Spinner size={16} />
        {L.loading}
      </p>
    );
  }

  return (
    <PerfumeForm
      L={L}
      axes={axes}
      initial={draft}
      defaultColor={draft?.color ?? '#c0506f'}
      onCancel={onDone}
      onSaved={(name) => {
        pushToast({ message: L.perfumeSaved.replace('{name}', name), tone: 'ok' });
        onDone();
        if (pathname.startsWith('/app/collection')) router.refresh();
        else router.push('/app/collection');
      }}
    />
  );
}

function NewMaterialForm({
  L,
  nl,
  prefill,
  ownFamilies,
  onDone,
}: {
  L: Record<string, string>;
  nl: boolean;
  prefill: MaterialPrefill;
  ownFamilies: OwnFamily[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState<MatState, FormData>(saveMaterial, {});
  const [newId] = useState(() => crypto.randomUUID());
  const [query, setQuery] = useState(prefill.name ?? '');
  const [busy, setBusy] = useState(false);
  const [hit, setHit] = useState<MaterialLookupHit | null>(null);
  const [missed, setMissed] = useState(false);
  const [near, setNear] = useState<NearMatch[]>([]);
  const [name, setName] = useState(prefill.name ?? '');
  const [pos, setPos] = useState<Tier | ''>(prefill.pos ?? '');
  const [family, setFamily] = useState(scentLabel(prefill.family, nl ? 'nl' : 'en'));
  const [solvent, setSolvent] = useState(Boolean(prefill.solvent));
  const [force, setForce] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const runLookup = async (q = query) => {
    const text = q.trim();
    if (!text) return;
    setBusy(true);
    setMissed(false);
    setNear([]);
    try {
      const res = await lookupMaterial(text);
      if (!res.ok) {
        setHit(null);
        setMissed(true);
        setNear(res.near ?? []);
        if (!name.trim()) setName(text);
        return;
      }
      const found = res.hit;
      setHit(found);
      setName(found.name ?? text);
      if (found.note_position) setPos(found.note_position);
      if (found.family && !prefill.family) setFamily(found.family);
      if (found.is_solvent) setSolvent(true);
    } catch {
      setMissed(true);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (prefill.lookup && prefill.name) void runLookup(prefill.cas ?? prefill.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!state.saved) return;
    const message = nl ? `${state.saved.name} staat in je grondstoffen.` : `${state.saved.name} is in your materials.`;
    pushToast({ message, tone: 'ok' });
    onDone();
    if (prefill.returnTo) router.refresh();
    else router.push(`/app/materials/edit/${state.saved.id}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.saved]);

  const ifraCount = hit?.ifra ? Object.keys(hit.ifra).length : 0;
  const found = useMemo(() => {
    if (!hit) return null;
    const bits: string[] = [];
    if (hit.cas) bits.push(`CAS ${hit.cas}`);
    if (ifraCount) bits.push(nl ? `IFRA-limieten voor ${ifraCount} categorieën` : `IFRA limits for ${ifraCount} categories`);
    else if (hit.ifra_amendment === 'none') bits.push(nl ? 'geen IFRA-beperking' : 'no IFRA restriction');
    if (hit.allergens?.length) bits.push(nl ? `${hit.allergens.length} ${hit.allergens.length === 1 ? 'allergeen' : 'allergenen'}` : `${hit.allergens.length} ${hit.allergens.length === 1 ? 'allergen' : 'allergens'}`);
    return bits;
  }, [hit, ifraCount, nl]);

  const tiers: { value: Tier; label: string }[] = [
    { value: 'top', label: nl ? 'Top' : 'Top' },
    { value: 'heart', label: nl ? 'Hart' : 'Heart' },
    { value: 'base', label: nl ? 'Basis' : 'Base' },
  ];

  return (
    <form ref={formRef} action={action} className="space-y-4">
      <input type="hidden" name="new_id" value={newId} />
      <input type="hidden" name="then" value="stay" />
      <input type="hidden" name="force" value={force ? '1' : ''} />
      <input type="hidden" name="note_position" value={pos} />
      {solvent && <input type="hidden" name="is_solvent" value="on" />}
      {hit && (
        <>
          <input type="hidden" name="cas" value={hit.cas ?? ''} />
          <input type="hidden" name="inci" value={hit.inci ?? ''} />
          <input type="hidden" name="supplier_name" value={hit.supplier ?? ''} />
          <input type="hidden" name="density" value={hit.density ?? ''} />
          <input type="hidden" name="dilution_pct" value={hit.dilution_pct ?? 100} />
          <input type="hidden" name="solvent" value={hit.solvent ?? ''} />
          <input type="hidden" name="odor_desc" value={hit.odor_desc ?? ''} />
          <input type="hidden" name="strength" value={hit.strength ?? ''} />
          <input type="hidden" name="tenacity_hours" value={hit.tenacity_hours ?? ''} />
          <input type="hidden" name="ifra" value={hit.ifra ? ifraToText(hit.ifra) : ''} />
          <input type="hidden" name="ifra_amendment" value={hit.ifra_amendment ?? ''} />
          <input type="hidden" name="allergens" value={allergensToText(hit.allergens?.length ? hit.allergens : null)} />
        </>
      )}

      <Field label={nl ? 'Naam of CAS-nummer' : 'Name or CAS number'} htmlFor="nm-q">
        <div className="flex gap-2">
          <Input
            id="nm-q"
            value={query}
            autoFocus
            autoComplete="off"
            placeholder={L.lookupPlaceholder}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void runLookup();
              }
            }}
          />
          <Button onClick={() => void runLookup()} disabled={busy || !query.trim()} aria-busy={busy}>
            {busy ? <Spinner size={16} /> : <Search className="size-4" aria-hidden="true" />}
            {L.lookupBtn}
          </Button>
        </div>
      </Field>

      {found && (
        <div className="rounded-control bg-fill px-3 py-2.5 text-sm" role="status">
          <p className="m-0 font-medium text-ink">{hit?.name ?? name}</p>
          {found.length > 0 && <p className="m-0 mt-0.5 text-muted">{found.join(', ')}</p>}
          {hit?.odor_desc && <p className="m-0 mt-1 text-muted">{hit.odor_desc}</p>}
        </div>
      )}
      {missed && (
        <div>
          <p className="m-0 text-sm text-muted" role="status">
            {nl ? 'Niet gevonden. Je kunt hem gewoon met je eigen naam toevoegen.' : 'Not found. You can still add it under your own name.'}
          </p>
          {near.length > 0 && (
            <div role="group" aria-labelledby="nm-near" className="mt-3">
              <p id="nm-near" className="m-0 mb-1.5 text-sm font-medium">
                {kText(nl).kNearTitle}
              </p>
              <div className="flex flex-wrap gap-2">
                {near.map((match) => (
                  <button
                    key={match.cas}
                    type="button"
                    onClick={() => {
                      setQuery(match.name);
                      void runLookup(match.cas);
                    }}
                    className={cx(chipClass(false), 'max-w-full truncate pointer-coarse:h-11')}
                  >
                    {match.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <Field label={L.mName} htmlFor="nm-name" error={state.errors?.name}>
        <Input id="nm-name" name="name" value={name} onChange={(event) => setName(event.target.value)} required />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={nl ? 'Plek in de piramide' : 'Place in the pyramid'} htmlFor="nm-pos">
          <Segmented<Tier> value={pos as Tier} options={tiers} onChange={(value) => setPos(pos === value ? '' : value)} label={L.mPos} />
        </Field>
        <Field label={L.mFamily} htmlFor="nm-family">
          <Input id="nm-family" name="family" list="nm-families" value={family} autoComplete="off" onChange={(event) => setFamily(event.target.value)} />
          <datalist id="nm-families">
            {SCENT_FAMILIES.map((f) => (
              <option key={f.key} value={nl ? f.nl : f.en} />
            ))}
            {ownFamilies.map((f) => (
              <option key={f.key} value={f.label} />
            ))}
          </datalist>
        </Field>
      </div>

      <Check label={nl ? 'Dit is een oplosmiddel (zoals ethanol of DPG)' : 'This is a solvent (like ethanol or DPG)'} checked={solvent} onChange={(event) => setSolvent(event.target.checked)} />

      {state.duplicate && !force && (
        <Notice tone="warn" role="alert">
          <p className="m-0">
            {nl ? `${state.duplicate.name} staat al in je grondstoffen.` : `${state.duplicate.name} is already in your materials.`}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => {
                onDone();
                router.push(`/app/materials/edit/${state.duplicate!.id}`);
              }}
            >
              {nl ? 'Die openen' : 'Open that one'}
            </Button>
            <Button
              size="sm"
              variant="quiet"
              onClick={() => {
                setForce(true);
                setTimeout(() => formRef.current?.requestSubmit(), 0);
              }}
            >
              {nl ? 'Toch apart toevoegen' : 'Add separately anyway'}
            </Button>
          </div>
        </Notice>
      )}
      {state.error && <Notice tone="bad" role="alert">{state.error}</Notice>}

      <DrawerActions>
        <Button onClick={onDone}>{L.cancel}</Button>
        <Button type="submit" variant="primary" disabled={pending || !name.trim()} aria-busy={pending}>
          {pending ? L.loading : nl ? 'Toevoegen' : 'Add'}
        </Button>
      </DrawerActions>
    </form>
  );
}
