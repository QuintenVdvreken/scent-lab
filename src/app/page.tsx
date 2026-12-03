import { ArrowRight } from 'lucide-react';
import { getT } from '@/lib/i18n';
import { dict, AXES_NAMES } from '@/lib/i18n/dict';
import { SiteHeader } from '@/components/layout/SiteHeader';
import DemoLab from '@/components/mixlab/DemoLab';
import { ButtonLink } from '@/components/ui';
import heroBenchImg from '@/assets/images/atelier_hero_bench_1796301879593.jpg';

export default async function Landing() {
  const { t, l } = await getT();
  const nl = l === 'nl';

  const metrics = nl
    ? [
        ['18', 'IFRA-categorieën live gecontroleerd'],
        ['PDF + CAS', 'Automatische IFRA- & SDS-herkenning'],
        ['0,001 g', 'Nauwkeurigheid op je weegschaal'],
        ['QR + Etiket', 'Direct afdrukbaar met allergenen'],
      ]
    : [
        ['18', 'IFRA categories checked live'],
        ['PDF + CAS', 'Automatic IFRA & SDS extraction'],
        ['0.001 g', 'Precision batch weighing'],
        ['QR + Label', 'Printable with EU allergen list'],
      ];

  const capabilities = nl
    ? [
        [
          '01.',
          'Grondstoffen, CAS & PDF-certificaten',
          'Typ een CAS-nummer of sleep het IFRA-certificaat en veiligheidsblad (SDS) van een parfumolie in het formulier. Limieten, allergenen, dichtheid en geurfamilie vullen zichzelf in.',
        ],
        [
          '02.',
          'The Lab & formule-iteraties',
          'Bouw formules in gram of percentage, vul automatisch aan met oplosmiddel in het gegradueerde testflesje, vergelijk versies naast elkaar en zie direct wat je batch kost.',
        ],
        [
          '03.',
          'Batchweging, maceratie & QR-etiket',
          'Weeg elke grondstof met automatische voorraadafboeking, volg de rijpingstijd in je agenda, review het resultaat en druk een minimalistisch etiket met QR-geurkaart af.',
        ],
      ]
    : [
        [
          '01.',
          'Raw materials, CAS & PDF certificates',
          'Enter a CAS number or drop a fragrance oil IFRA certificate and SDS sheet. Category limits, EU allergens, density, and scent family fill in automatically.',
        ],
        [
          '02.',
          'The Lab & formula iterations',
          'Build formulas by weight or share, top up with solvent in the graduated test tube, compare versions side by side, and inspect live IFRA limits and batch cost.',
        ],
        [
          '03.',
          'Batch weighing, maceration & QR labels',
          'Weigh each ingredient with automatic stock deduction, track maturation dates, review scent balance, and print clean labels linked to a live QR scent sheet.',
        ],
      ];

  const workflowPoints = nl
    ? [
        ['Minder overtypen', 'Eigen parfumdatabank, PubChem, IFRA-tabel en PDF-parser werken samen op de achtergrond.'],
        ['Volledig traceerbaar', 'Elke batch bewaart een onveranderlijke momentopname van recept, lotnummers en beoordelingen.'],
        ['Eigen ritme', 'Stel per idee of batch zelf in welke stappen en modules je op het scherm wilt zien.'],
      ]
    : [
        ['Minimal manual entry', 'Built-in catalog, PubChem, official IFRA limits, and PDF extraction work together automatically.'],
        ['Full traceability', 'Every batch locks a snapshot of formula, supplier lots, and skin evaluations over time.'],
        ['Your own workflow', 'Customize stages and visible panels per formula idea or individual production batch.'],
      ];

  return (
    <>
      <SiteHeader />
      <main>
        {/* Editorial Hero */}
        <section className="pt-10 pb-10 md:pt-16 md:pb-14">
          <div className="mx-auto grid w-full max-w-[1160px] items-stretch gap-8 px-4 sm:px-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-10">
            <div className="flex flex-col justify-center">
              <p className="m-0 text-[12px] font-semibold tracking-wider text-accent-ink uppercase">
                {nl ? 'Parfumformules & batchproductie' : 'Perfume formulation & batch lab'}
              </p>
              <h1 className="mt-3 max-w-[16ch] text-balance text-[clamp(2.25rem,4.3vw,3.65rem)] font-bold leading-[1.04] tracking-[-.04em] text-ink">
                {t('heroTitle')}
              </h1>
              <p className="mt-4 max-w-[46ch] text-[15px] leading-relaxed text-muted sm:text-base">
                {t('heroSub')}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <ButtonLink href="/signup" variant="primary" className="h-11 px-6 text-[14px] shadow-soft">
                  {t('ctaStart')}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </ButtonLink>
                <a
                  href="#demo"
                  className="inline-flex h-11 items-center px-3 text-[14px] font-medium text-ink transition-colors hover:text-accent-ink hover:no-underline"
                >
                  {t('ctaDemo')}
                </a>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
                <span>{nl ? 'Gratis account' : 'Free account'}</span>
                <span aria-hidden="true">·</span>
                <span>{nl ? 'Geen creditcard' : 'No credit card'}</span>
                <span aria-hidden="true">·</span>
                <span>{nl ? 'Alle data blijft van jou' : 'Your data stays yours'}</span>
              </div>
            </div>

            <div className="overflow-hidden rounded-shell border border-line bg-surface p-1.5 shadow-lift backdrop-blur-xl">
              <div className="relative h-full min-h-[240px] w-full overflow-hidden rounded-[13px] bg-[linear-gradient(135deg,rgba(0,113,227,0.08),rgba(255,159,10,0.08))]">
                <img
                  src={heroBenchImg.src}
                  alt={nl ? 'Parfumwerkbank met precisieweegschaal, flesjes en geurstrips' : 'Perfumery workbench with precision scale, dropper bottles, and blotter strips'}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Quantitative Metrics Strip */}
        <section className="border-y border-line/70 bg-surface/50 py-6 backdrop-blur-sm">
          <div className="mx-auto grid w-full max-w-[1160px] grid-cols-2 gap-6 px-4 sm:px-6 md:grid-cols-4">
            {metrics.map(([val, label]) => (
              <div key={label}>
                <b className="block font-mono text-[1.35rem] font-bold tracking-tight text-ink tabular-nums">{val}</b>
                <span className="mt-0.5 block text-[12px] leading-snug text-muted">{label}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Interactive Demo */}
        <section id="demo" className="py-12 md:py-16">
          <div className="mx-auto w-full max-w-[1160px] px-4 sm:px-6">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="text-[1.4rem] font-semibold tracking-tight">{t('demoTitle')}</h2>
                <p className="mt-1 mb-0 text-[13px] text-muted">{t('demoSub')}</p>
              </div>
            </div>
            <DemoLab L={dict[l]} axes={AXES_NAMES[l]} />
          </div>
        </section>

        {/* Capabilities 01-03 */}
        <section id="capabilities" className="border-t border-line/70 py-14">
          <div className="mx-auto w-full max-w-[1160px] px-4 sm:px-6">
            <h2 className="mb-8 text-[1.45rem] font-semibold tracking-tight">
              {nl ? 'Van losse grondstof tot afgewerkt etiket' : 'From single molecule to finished bottle'}
            </h2>
            <div className="grid gap-8 md:grid-cols-3">
              {capabilities.map(([numLabel, title, body]) => (
                <div key={numLabel} className="border-t border-line pt-4">
                  <span className="font-mono text-[12px] font-semibold text-accent-ink tabular-nums">{numLabel}</span>
                  <h3 className="mt-1.5 text-[1.05rem] font-semibold text-ink">{title}</h3>
                  <p className="mt-2 mb-0 text-[13px] leading-relaxed text-muted">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Workflow Principles & CTA */}
        <section id="workflow" className="border-t border-line/70 py-14">
          <div className="mx-auto grid w-full max-w-[1160px] gap-8 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center">
            <div>
              <h2 className="text-[1.45rem] font-semibold tracking-tight">{t('makersTitle')}</h2>
              <div className="mt-5 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-soft backdrop-blur-xl">
                {workflowPoints.map(([title, desc]) => (
                  <div key={title} className="px-5 py-3.5">
                    <strong className="block text-[14px] font-semibold text-ink">{title}</strong>
                    <p className="m-0 mt-0.5 text-[13px] text-muted">{desc}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-shell border border-line bg-surface p-7 shadow-soft backdrop-blur-xl">
              <h3 className="text-[1.3rem] font-semibold tracking-tight text-ink">{t('ctaFinal')}</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-muted">{t('ctaFinalSub')}</p>
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <ButtonLink href="/signup" variant="primary" className="h-10 px-6">
                  {t('ctaStart')}
                </ButtonLink>
                <ButtonLink href="/login" variant="outline" className="h-10 px-5">
                  {t('navLogin')}
                </ButtonLink>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line/70 py-8">
        <div className="mx-auto flex w-full max-w-[1160px] flex-wrap items-center justify-between gap-4 px-4 text-[12px] text-muted sm:px-6">
          <span>{t('brand')}</span>
          <span>{t('disclaimer')}</span>
        </div>
      </footer>
    </>
  );
}
