import type { Metadata } from 'next';
import { OG_IMAGE } from '@/lib/site/meta';
import { lText } from '@/lib/i18n/wp/l';
import { notFound } from 'next/navigation';
import { Calendar, Clock, Droplets, Quote, ShieldCheck, Sparkles } from 'lucide-react';
import { getT } from '@/lib/i18n';
import { createClient } from '@/lib/db/server';
import { concentrationClass } from '@/lib/batches/label';
import { concText, type PublicCard } from '@/lib/batches/snapshot';
import { makeFormat } from '@/lib/utils/format';
import { SiteHeader } from '@/components/SiteHeader';
import { Pill, cx } from '@/components/ui';
import { SiteFooter } from '@/components/landing/Footer';
import { FeedbackForm } from '@/components/batches/FeedbackForm';

// Publieke batchpagina voor de QR-code op het etiket. Toont nooit grammen, formulepercentages of notities.
// Alles komt uit de RPC public_card (security definer): alleen het publieke deel van de snapshot plus de kaart.
// Geen service-rol en geen huidige grondstoffen meer: wat er niet is, tonen we niet, maar de pagina werkt altijd.
interface PublicCardRow {
  number: string;
  product_name: string | null;
  volume_ml: number | null;
  released_at: string | null;
  created_at: string | null;
  status: string;
  ifra_category?: string | null;
  version?: number | null;
  /** Het publieke deel. Oudere batches: een vaste witte lijst uit het etiket (legacy). */
  public: (Partial<PublicCard> & { legacy?: boolean }) | null;
  story: string;
  maker: string | null;
  feedback_open: boolean;
}

const PUBLIC_STATUSES = ['bottled', 'maturing', 'released'];

/** Naam van het parfum in het tabblad en in een gedeelde link. Wie de link heeft mag kijken, een zoekmachine niet. */
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  const { l } = await getT();
  const robots = { index: false, follow: false };
  if (!/^[0-9a-f-]{36}$/i.test(token)) return { robots };
  const { data } = await (await createClient()).rpc('public_card', { p_token: token });
  const card = data as PublicCardRow | null;
  if (!card || !PUBLIC_STATUSES.includes(card.status)) return { robots };
  const name = card.product_name ?? card.number;
  const description = lText(l === 'nl').lCardMeta.replace('{name}', name);
  return { title: name, description, robots, openGraph: { type: 'website', siteName: 'Scent Lab', title: name, description, images: [OG_IMAGE] } };
}

export default async function PublicBatch({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { t, l } = await getT();
  if (!/^[0-9a-f-]{36}$/i.test(token)) notFound();

  const { data } = await (await createClient()).rpc('public_card', { p_token: token });
  const batch = (data as PublicCardRow | null) ?? null;
  /* Alleen een batch die nog niet gebotteld is, of een onbekende code, geeft een 404. */
  if (!batch || !PUBLIC_STATUSES.includes(batch.status)) notFound();

  const info: Partial<PublicCard> = batch.public ?? {};
  const f = makeFormat(l);
  const card = { story: batch.story ?? '', maker: batch.maker ?? null, feedback_open: batch.feedback_open ?? true };
  const canReact = card.feedback_open;
  const maker = card.maker?.trim() || null;

  const fmtDate = (iso?: string | null) => (iso ? f.date(iso) : '—');

  const productName = batch.product_name ?? batch.number;
  const version = info.version ?? batch.version ?? null;
  const concentratePct = info.concentrate_pct ?? null;
  /* Klasse uit wat je maakte (snapshot). Oudere kaarten zonder soort: uit de bewaarde sterkte. */
  const concClass = info.kind !== undefined
    ? concText({ kind: info.kind ?? null, conc_class: info.conc_class ?? null }, l === 'nl')
    : concentratePct != null && concentratePct > 0 ? concentrationClass(concentratePct) : null;
  /* Alleen het verhaal dat de maker zelf op de kaart zette: versienotities zijn privé. */
  const inspiration = card.story.trim() || null;
  const pyramid = info.pyramid;
  const hasPyramid = Boolean(pyramid && (pyramid.top.length || pyramid.heart.length || pyramid.base.length));
  const projection = info.projection ?? null;
  const longevityHours = info.longevity_hours ?? null;
  const hasProfile = projection != null || longevityHours != null;
  const createdDisplay = fmtDate(info.created_on ?? batch.released_at ?? batch.created_at);

  const pyramidRows: { key: 'top' | 'heart' | 'base'; label: string; notes: string[]; barColor: string }[] = [
    { key: 'top', label: t('noteTop'), notes: pyramid?.top ?? [], barColor: 'bg-[#D6A647]' },
    { key: 'heart', label: t('noteHeart'), notes: pyramid?.heart ?? [], barColor: 'bg-[#C96B78]' },
    { key: 'base', label: t('noteBase'), notes: pyramid?.base ?? [], barColor: 'bg-[#7A6855]' },
  ];

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-[900px] px-5 py-8 sm:px-6 sm:py-10">
        <div className="space-y-5">
          {/* Hero Paspoortkaart */}
          <section className="relative overflow-hidden rounded-[24px] border border-line bg-solid p-6 shadow-lift sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-accent-ink">
                {t('brand')} · {t('batchPage')}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {version != null && (
                  <Pill tone="accent">
                    {t('version')} {version}
                  </Pill>
                )}
                <Pill tone="neutral">
                  <span className="font-mono text-[11px]">{batch.number}</span>
                </Pill>
              </div>
            </div>

            <div className="mt-4">
              <h1 className="m-0 text-[2rem] font-semibold tracking-[-0.03em] text-ink sm:text-[2.5rem]">
                {productName}
              </h1>
              {(concClass || batch.volume_ml != null) && (
                <p className="mt-1.5 mb-0 text-[15px] text-muted">
                  {[
                    concClass
                      ? `${concClass}${concentratePct != null && concentratePct > 0 ? ` · ${f.pct(concentratePct, 0)}` : ''}`
                      : null,
                    batch.volume_ml != null
                      ? `${f.num(Number(batch.volume_ml), 1)} ml`
                      : null,
                  ]
                    .filter(Boolean)
                    .join('  ·  ')}
                </p>
              )}
            </div>

            <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-line pt-5 sm:grid-cols-4">
              <div className="rounded-control bg-fill/45 px-3.5 py-2.5">
                <dt className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                  <Droplets className="size-3.5 text-accent-ink" aria-hidden="true" />
                  {t('dVolumeLabel')}
                </dt>
                <dd className="mt-1 m-0 font-mono text-[14px] font-semibold text-ink tabular-nums">
                  {batch.volume_ml != null ? `${f.num(Number(batch.volume_ml), 1)} ml` : '—'}
                </dd>
              </div>

              <div className="rounded-control bg-fill/45 px-3.5 py-2.5">
                <dt className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                  <Sparkles className="size-3.5 text-accent-ink" aria-hidden="true" />
                  {t('pubConcentration')}
                </dt>
                <dd className="mt-1 m-0 font-mono text-[14px] font-semibold text-ink tabular-nums">
                  {concentratePct != null && concentratePct > 0 ? f.pct(concentratePct, 1) : '—'}
                </dd>
              </div>

              <div className="rounded-control bg-fill/45 px-3.5 py-2.5">
                <dt className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                  <Calendar className="size-3.5 text-accent-ink" aria-hidden="true" />
                  {t('pubCreatedOn')}
                </dt>
                <dd className="mt-1 m-0 text-[13px] font-semibold text-ink tabular-nums">
                  {createdDisplay}
                </dd>
              </div>

              <div className="rounded-control bg-fill/45 px-3.5 py-2.5">
                <dt className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                  <ShieldCheck className="size-3.5 text-accent-ink" aria-hidden="true" />
                  {t('ifraCat')}
                </dt>
                <dd className="mt-1 m-0 font-mono text-[14px] font-semibold text-ink">
                  {batch.ifra_category ? `Cat. ${batch.ifra_category}` : '—'}
                </dd>
              </div>
            </dl>
          </section>

          {/* Inspiratie / Verhaal */}
          {/* inspiration is al getrimd en niet leeg. */}
          {inspiration && (
            <section className="rounded-[22px] border border-line bg-surface p-6 backdrop-blur-xl">
              <div className="mb-2.5 flex items-center gap-2 text-[12.5px] font-medium text-muted">
                <Quote className="size-3.5 text-accent-ink" aria-hidden="true" />
                {t('pubStory')}
              </div>
              <p className="m-0 whitespace-pre-line text-[15px] leading-relaxed text-ink">
                {inspiration}
              </p>
              {maker && <p className="m-0 mt-3 text-[13px] text-muted">— {maker}</p>}
            </section>
          )}

          {/* Geurpiramide & Draagprofiel */}
          {(hasPyramid || hasProfile) && (
            <div className={cx('grid gap-5', hasPyramid && hasProfile ? 'md:grid-cols-[1.35fr_1fr]' : 'grid-cols-1')}>
              {hasPyramid && (
                <section className="rounded-[22px] border border-line bg-surface p-6 backdrop-blur-xl">
                  <h2 className="m-0 mb-4 text-[15px] font-semibold text-ink">{t('pubPyramid')}</h2>
                  <div className="space-y-3.5">
                    {pyramidRows
                      .filter((row) => row.notes.length > 0)
                      .map((row) => (
                        <div key={row.key} className="space-y-1.5">
                          <div className="flex items-center gap-2">
                            <span className={cx('h-2.5 w-1 rounded-full', row.barColor)} aria-hidden="true" />
                            <span className="text-[12px] font-medium text-muted">
                              {row.label}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5 pl-3">
                            {row.notes.map((note) => (
                              <span
                                key={note}
                                className="rounded-pill border border-line bg-solid px-2.5 py-1 text-[12px] font-medium text-ink"
                              >
                                {note}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                  </div>
                </section>
              )}

              {hasProfile && (
                <section className="rounded-[22px] border border-line bg-surface p-6 backdrop-blur-xl">
                  <h2 className="m-0 mb-4 text-[15px] font-semibold text-ink">{t('pubProfile')}</h2>
                  <div className="space-y-5">
                    {projection != null && (
                      <div>
                        <div className="mb-1.5 flex items-baseline justify-between text-[13px]">
                          <span className="text-muted">{t('projectionEst')}</span>
                          <span className="font-mono font-semibold text-ink tabular-nums">
                            {f.num(projection, 1)} / 5
                          </span>
                        </div>
                        <div className="grid grid-cols-5 gap-1.5" aria-hidden="true">
                          {[1, 2, 3, 4, 5].map((step) => (
                            <div
                              key={step}
                              className={cx(
                                'h-2 rounded-full transition-colors',
                                step <= Math.round(projection) ? 'bg-accent' : 'bg-fill',
                              )}
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {longevityHours != null && (
                      <div>
                        <div className="mb-1.5 flex items-baseline justify-between text-[13px]">
                          <span className="inline-flex items-center gap-1.5 text-muted">
                            <Clock className="size-3.5" aria-hidden="true" />
                            {t('longevityEst')}
                          </span>
                          <span className="font-mono font-semibold text-ink tabular-nums">
                            ~{f.num(longevityHours, 1)} {t('hours')}
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-fill" aria-hidden="true">
                          <div
                            className="h-full rounded-full bg-accent/80"
                            style={{ width: `${Math.min(100, Math.round((longevityHours / 12) * 100))}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <p className="m-0 text-[11px] leading-relaxed text-muted">{t('influenceNote')}</p>
                  </div>
                </section>
              )}
            </div>
          )}

          {/* Ingrediënten & Veiligheid */}
          <section className="rounded-[22px] border border-line bg-solid p-6 shadow-soft">
            <h2 className="m-0 mb-4 text-[15px] font-semibold text-ink">{t('pubSafety')}</h2>

            <div className="space-y-4">
              <div>
                <h3 className="m-0 mb-1.5 text-[12px] font-medium text-muted">
                  {t('ingredients')}
                </h3>
                <p className="m-0 font-mono text-[13px] leading-relaxed text-ink">
                  {info.ingredients?.length ? info.ingredients.join(', ') : t('bIngrNotPublished')}
                </p>
              </div>

              <div className="border-t border-line pt-4">
                <h3 className="m-0 mb-2 text-[12px] font-medium text-muted">
                  {t('allergens')}
                </h3>
                {info.allergens?.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {info.allergens.map((allergen) => (
                      <Pill key={allergen} tone="warn" className="max-w-full !whitespace-normal">
                        {allergen}
                      </Pill>
                    ))}
                  </div>
                ) : (
                  <p className="m-0 text-[13px] text-muted">{t('allergenNone')}</p>
                )}
              </div>
            </div>
          </section>

          {canReact && <FeedbackForm token={token} maker={maker} nl={l === 'nl'} />}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
