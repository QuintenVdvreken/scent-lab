import type { useRouter } from 'next/navigation';
import { createVersionFromBatchReview } from '@/app/actions/batches';
import { plural } from '@/lib/utils/i18n/plural';
import type { Fmt } from '@/lib/utils/format';
import { confirmAction } from '@/components/ui/Confirm';
import { reviewStore } from '@/components/batches/reviewStore';

/** Een plan voor de volgende versie (zie nextVersionFromActuals) zoals de pagina het meegeeft. */
export interface ActualsPlan {
  items: { material_id: string; grams: number }[];
  changes: { name: string; from: number; to: number; batchFrom?: number; batchTo?: number }[];
  /** Grondstoffen binnen de marge die blijven zoals ze waren. */
  kept: number;
  /** Niets lag buiten de marge: dan gaan alle gewogen gewichten mee. */
  allWithin: boolean;
}

export interface FromActualsInfo extends ActualsPlan {
  note: string;
  next: number;
  /** "Uit alle gewogen gewichten" als keuze in Meer, als dat iets anders oplevert dan het standaardplan. */
  all?: ActualsPlan | null;
  /** E1: de versie die al uit deze batch werd gemaakt, met de link naar het atelier. */
  made?: { version: number; href: string } | null;
}

/**
 * De voorvertoning (B15, C7) in de woorden van de batch: "Wijzigt: Iso E Super +6,0 % (batch 2,160 → 2,290 g)."
 * Zonder batchgrammen (oudere plannen) de formulegrammen zoals voorheen.
 */
export function previewText(plan: ActualsPlan, L: Record<string, string>, f: Fmt): string {
  const g = (v: number) => f.g(v, { dp: 3, fixed: true });
  const shown = plan.changes.slice(0, 4).map((c) =>
    /* batchFrom en batchTo komen samen (nextVersionFromActuals); een wijziging heeft altijd formulegram > 0. */
    c.batchFrom != null
      ? L.r2FromActualChange
          .replace('{name}', c.name)
          .replace('{pct}', f.dev(((c.to - c.from) / c.from) * 100))
          .replace('{from}', g(c.batchFrom).replace(/\s?g$/, ''))
          .replace('{to}', g(c.batchTo!))
      : `${c.name} ${g(c.from).replace(/\s?g$/, '')} → ${g(c.to)}`,
  );
  const more = plan.changes.length > 4 ? ` (+${plan.changes.length - 4})` : '';
  const head = plan.changes.length ? L.hFromActualChanges.replace('{list}', shown.join('; ') + more) : L.hFromActualNoChange;
  const tail = plan.allWithin ? L.hFromActualAllWithin : plan.kept > 0 ? plural(L, 'hFromActualKept', plan.kept) : '';
  return [head, tail].filter(Boolean).join(' ');
}

/** Eerst de voorvertoning bevestigen, dan de review bewaren (de markeringen gaan mee) en de nieuwe versie maken. */
export async function createFromActuals({
  batchId,
  plan,
  info,
  L,
  f,
  router,
  onError,
  setBusy,
}: {
  batchId: string;
  plan: ActualsPlan;
  info: FromActualsInfo;
  L: Record<string, string>;
  f: Fmt;
  router: ReturnType<typeof useRouter>;
  onError: () => void;
  setBusy?: (busy: boolean) => void;
}) {
  const n = String(info.next);
  const ok = await confirmAction({ title: L.hFromActualTitle.replace('{n}', n), body: previewText(plan, L, f), confirmLabel: L.hFromActualCreate.replace('{n}', n), cancelLabel: L.cancel });
  if (!ok) return;
  setBusy?.(true);
  await reviewStore(batchId).flush();
  const res = await createVersionFromBatchReview(batchId, { items: plan.items, note: info.note });
  if (!res.ok || !res.formulaId) {
    setBusy?.(false);
    onError();
    return;
  }
  /* E1: de knop blijft bezig tot het atelier er is, zodat een tweede klik geen dubbele versie maakt. */
  router.push(`/app/atelier/${res.formulaId}?tab=lab&v=${res.version ?? ''}`);
}
