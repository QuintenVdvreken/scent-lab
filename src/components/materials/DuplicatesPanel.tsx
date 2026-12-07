'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, Layers } from 'lucide-react';
import { mergeMaterials } from '@/app/actions/formulas';
import type { DupGroup } from '@/lib/materials/duplicates';
import { Button, cx } from '@/components/ui';

function fmtGrams(value: number, nl: boolean): string {
  const rounded = Math.round(value * 1000) / 1000;
  return `${rounded.toLocaleString(nl ? 'nl-BE' : 'en-GB', { maximumFractionDigits: 3 })} g`;
}

/**
 * Toont automatisch gedetecteerde dubbele grondstoffen (zelfde CAS of genormaliseerde naam)
 * en laat de gebruiker kiezen welke bewaard blijft; voorraad, formules, batches en lege velden gaan mee over.
 */
export default function DuplicatesPanel({
  groups,
  nl,
  category,
}: {
  groups: DupGroup[];
  nl: boolean;
  category: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(groups.length <= 2);

  if (!groups.length) return null;

  const merge = async (group: DupGroup, keepId: string) => {
    setBusy(group.key);
    setError('');
    for (const item of group.items) {
      if (item.id === keepId) continue;
      const res = await mergeMaterials(keepId, item.id);
      if (!res.ok) {
        if (res.error === 'material_documents_rls') {
          setError(
            nl
              ? 'Samenvoegen gestopt zodat gekoppelde PDF-documenten niet verloren gaan. Voer eerst de update-policy migratie voor material_documents uit in Supabase.'
              : 'Merge paused so attached PDF documents are not lost. Apply the material_documents update policy migration in Supabase first.',
          );
        } else {
          setError(
            nl
              ? 'Samenvoegen mislukt. Er is niets verwijderd, probeer het opnieuw.'
              : 'Merge failed. Nothing was deleted, please try again.',
          );
        }
        setBusy(null);
        setArmed(null);
        return;
      }
    }
    setBusy(null);
    setArmed(null);
    router.refresh();
  };

  return (
    <section
      className="mb-5 rounded-card border border-accent/25 bg-surface px-4 py-3 backdrop-blur-xl"
      aria-labelledby="dup-title"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center gap-2.5 text-left"
      >
        <Layers className="size-4 shrink-0 text-accent-ink" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 id="dup-title" className="m-0 text-[13px] font-semibold text-ink">
            {nl
              ? `${groups.length} mogelijke dubbele ${groups.length === 1 ? 'grondstof' : 'grondstoffen'}`
              : `${groups.length} possible duplicate ${groups.length === 1 ? 'material' : 'materials'}`}
          </h2>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-accent-ink">
          {open ? (nl ? 'Verbergen' : 'Hide') : nl ? 'Samenvoegen' : 'Review'}
          <ChevronDown
            className={cx('size-3.5 transition-transform duration-150', open && 'rotate-180')}
            aria-hidden="true"
          />
        </span>
      </button>

      {open && (
        <div className="mt-3 space-y-3 border-t border-line pt-3">
          <p className="m-0 text-[12px] leading-relaxed text-muted">
            {nl
              ? 'Kies welke naam je wilt bewaren. Voorraadloten, formules, batches, documenten en ontbrekende velden (inclusief de sterkste IFRA-limiet) worden automatisch samengevoegd.'
              : 'Choose which entry to keep. Stock lots, formulas, batches, documents, and missing fields (including the strongest IFRA limit) merge automatically.'}
          </p>

          <div className="divide-y divide-line border-t border-b border-line">
            {groups.map((group) => {
              const totalStock = group.items.reduce((sum, item) => sum + (item.stock ?? 0), 0);
              const hasAnyStock = group.items.some((item) => item.stock != null);
              const reasonText =
                group.reason === 'cas' || group.reason === 'both'
                  ? `${nl ? 'Zelfde CAS' : 'Same CAS'} · ${group.sharedValue}`
                  : nl
                    ? 'Zelfde naam'
                    : 'Same name';

              return (
                <div key={group.key} className="py-2.5 first:pt-2 last:pb-2">
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                    <span className="font-mono tabular-nums">{reasonText}</span>
                    {hasAnyStock && (
                      <span className="font-mono tabular-nums">
                        {nl ? 'Gecombineerde voorraad' : 'Combined stock'}: {fmtGrams(totalStock, nl)}
                      </span>
                    )}
                  </div>
                  <div className="divide-y divide-line/60">
                    {group.items.map((item) => {
                      const confirming = armed === `${group.key}:${item.id}`;
                      const meta: string[] = [];
                      if (item.stock != null) meta.push(fmtGrams(item.stock, nl));
                      meta.push(
                        item.ifraLabel
                          ? `IFRA ${category}: ${item.ifraLabel}`
                          : `IFRA ${category}: ${nl ? 'onbekend' : 'unknown'}`,
                      );
                      meta.push(nl ? `${item.filled} velden` : `${item.filled} fields`);

                      return (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-1 last:pb-1"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-2">
                              <Link
                                href={`/app/materials/edit/${item.id}`}
                                className="truncate text-[13px] font-semibold text-ink hover:text-accent-ink hover:underline"
                              >
                                {item.name}
                              </Link>
                              {item.recommended && (
                                <span className="text-[11px] font-medium text-accent-ink">
                                  {nl ? 'Aanbevolen' : 'Recommended'}
                                </span>
                              )}
                            </div>
                            <p className="m-0 mt-0.5 text-[12px] text-muted tabular-nums">
                              {meta.join(' · ')}
                            </p>
                          </div>

                          {confirming ? (
                            <div className="flex shrink-0 items-center gap-2">
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={busy === group.key}
                                aria-busy={busy === group.key}
                                onClick={() => merge(group, item.id)}
                              >
                                {nl ? 'Bevestig samenvoegen' : 'Confirm merge'}
                              </Button>
                              <Button
                                size="sm"
                                variant="quiet"
                                disabled={busy === group.key}
                                onClick={() => setArmed(null)}
                              >
                                {nl ? 'Annuleren' : 'Cancel'}
                              </Button>
                            </div>
                          ) : (
                            <Button
                              size="sm"
                              variant={item.recommended ? 'tinted' : 'outline'}
                              disabled={busy === group.key}
                              onClick={() => setArmed(`${group.key}:${item.id}`)}
                            >
                              {nl ? 'Deze bewaren' : 'Keep this one'}
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {error && (
            <p role="alert" className="m-0 text-[12px] font-medium text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
