import Link from 'next/link';
import { getT } from '@/lib/i18n';
import { dict, AXES_NAMES } from '@/lib/i18n/dict';
import { SiteHeader } from '@/components/SiteHeader';
import DemoLab from '@/components/DemoLab';
import { Tile } from '@/components/Tile';
import { ButtonLink } from '@/components/ui';
import Reveal from '@/components/Reveal';

const FEATURES = [
  ['f1t', 'f1d', 'bottle', '#FFB340', '#FF9F0A'],
  ['f2t', 'f2d', 'flask', '#5AC8FA', '#0A84FF'],
  ['f3t', 'f3d', 'spark', '#BF5AF2', '#8E44D6'],
] as const;

const STEPS = [
  ['step1', 'step1d', 'bottle', '#FFB340', '#FF9F0A'],
  ['step2', 'step2d', 'flask', '#5AC8FA', '#0A84FF'],
  ['step3', 'step3d', 'spark', '#BF5AF2', '#8E44D6'],
] as const;

export default async function Landing() {
  const { t, l } = await getT();
  return (
    <>
      <SiteHeader />
      <main>
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 -z-10">
            <div className="absolute -top-24 -left-24 size-[420px] animate-float rounded-full bg-accent/20 blur-3xl" />
            <div className="absolute top-10 right-[-120px] size-[360px] animate-float rounded-full bg-[#BF5AF2]/20 blur-3xl [animation-delay:1.2s]" />
            <div className="absolute bottom-[-120px] left-1/3 size-[300px] animate-float rounded-full bg-[#FF9F0A]/15 blur-3xl [animation-delay:2.4s]" />
          </div>

          <div className="mx-auto w-full max-w-[1100px] px-6 pt-20 pb-16 text-center md:pt-28 md:pb-20">
            <Reveal>
              <span className="inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-[12px] font-medium text-muted backdrop-blur">
                <span className="size-1.5 animate-pulse rounded-full bg-accent" />
                Scent Lab
              </span>
            </Reveal>
            <Reveal delay={80}>
              <h1 className="mx-auto mt-6 max-w-[18ch] text-balance text-[clamp(2.4rem,5.6vw,4.2rem)] font-bold leading-[1.02] tracking-[-.04em]">
                {t('heroTitle')}
              </h1>
            </Reveal>
            <Reveal delay={160}>
              <p className="mx-auto mt-5 max-w-[52ch] text-pretty text-[1.15rem] leading-relaxed text-muted">
                {t('heroSub')}
              </p>
            </Reveal>
            <Reveal delay={240}>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <ButtonLink href="/signup" variant="primary" className="h-[44px] rounded-full px-7 text-[15px] shadow-lift">
                  {t('ctaStart')}
                </ButtonLink>
                <ButtonLink href="#demo" className="h-[44px] rounded-full px-7 text-[15px]">
                  {t('ctaDemo')}
                </ButtonLink>
              </div>
            </Reveal>
            <Reveal delay={320}>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[13px] text-muted">
                {(l === 'nl'
                  ? ['Gratis', 'Geen creditcard', 'Je data blijft van jou']
                  : ['Free', 'No credit card', 'Your data stays yours']
                ).map((label) => (
                  <span key={label} className="inline-flex items-center gap-1.5">
                    <span className="text-success">✓</span> {label}
                  </span>
                ))}
              </div>
            </Reveal>
          </div>
        </section>

        {/* Demo */}
        <section id="demo" className="py-12">
          <div className="mx-auto w-full max-w-[1100px] px-6">
            <Reveal>
              <div className="mb-6 flex flex-col items-center text-center">
                <h2 className="text-[1.6rem]">{t('demoTitle')}</h2>
                <p className="mt-2 max-w-[52ch] text-muted">{t('demoSub')}</p>
              </div>
            </Reveal>
            <Reveal delay={100}>
              <div className="rounded-shell border border-line bg-surface p-2 shadow-lift backdrop-blur-xl transition-shadow duration-300 hover:shadow-[0_16px_50px_rgba(0,0,0,.12)]">
                <DemoLab L={dict[l]} axes={AXES_NAMES[l]} />
              </div>
            </Reveal>
          </div>
        </section>

        {/* How it works */}
        <section className="py-16">
          <div className="mx-auto w-full max-w-[1100px] px-6">
            <Reveal>
              <h2 className="mb-10 text-center text-[1.9rem]">{t('howTitle')}</h2>
            </Reveal>
            <div className="grid gap-6 md:grid-cols-3">
              {STEPS.map(([title, body, icon, from, to], i) => (
                <Reveal key={title} delay={i * 120}>
                  <div className="group relative h-full rounded-card border border-line bg-surface p-6 shadow-soft backdrop-blur transition-all duration-300 hover:-translate-y-1 hover:shadow-lift">
                    <div className="mb-4 flex items-center gap-3">
                      <Tile icon={icon} from={from} to={to} />
                      <span className="grid size-7 place-items-center rounded-full bg-tint text-[12px] font-semibold text-accent-ink">
                        {i + 1}
                      </span>
                    </div>
                    <h3 className="mb-1.5">{t(title)}</h3>
                    <p className="text-muted">{t(body)}</p>
                    <span className="absolute right-4 top-4 text-[4rem] font-bold leading-none text-ink/5 transition-colors group-hover:text-accent/10">
                      {i + 1}
                    </span>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Features */}
        <section className="py-16" id="features">
          <div className="mx-auto w-full max-w-[1100px] px-6">
            <Reveal>
              <div className="mb-10 flex flex-col items-center text-center">
                <h2 className="text-[1.9rem]">{t('navFeatures')}</h2>
              </div>
            </Reveal>
            <div className="grid gap-6 md:grid-cols-3">
              {FEATURES.map(([title, body, icon, from, to], i) => (
                <Reveal key={title} delay={i * 100}>
                  <div className="group h-full rounded-card border border-line bg-surface p-6 shadow-soft backdrop-blur transition-all duration-300 hover:-translate-y-1 hover:border-accent/30 hover:shadow-lift">
                    <Tile icon={icon} from={from} to={to} />
                    <h3 className="mt-4 mb-1.5">{t(title)}</h3>
                    <p className="text-muted">{t(body)}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Makers */}
        <section className="py-16">
          <div className="mx-auto w-full max-w-[1100px] px-6">
            <Reveal>
              <h2 className="mb-6 text-center text-[1.9rem]">{t('makersTitle')}</h2>
            </Reveal>
            <div className="mx-auto max-w-[720px] overflow-hidden rounded-card border border-line bg-surface shadow-soft backdrop-blur">
              {(['m1', 'm2', 'm3', 'm4', 'm5'] as const).map((key, i) => (
                <Reveal key={key} delay={i * 60}>
                  <div className="flex items-start gap-3 border-b border-line px-5 py-4 last:border-0">
                    <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-tint text-[12px] font-semibold text-accent-ink">
                      ✓
                    </span>
                    <span className="text-[14px] leading-snug">{t(key)}</span>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="py-20">
          <div className="mx-auto w-full max-w-[1100px] px-6">
            <Reveal>
              <div className="relative overflow-hidden rounded-shell border border-line bg-surface p-10 text-center shadow-lift backdrop-blur-xl md:p-14">
                <div className="pointer-events-none absolute inset-0 -z-10">
                  <div className="absolute -top-20 left-1/2 size-[320px] -translate-x-1/2 rounded-full bg-accent/15 blur-3xl" />
                </div>
                <h2 className="text-[1.9rem]">{t('ctaFinal')}</h2>
                <p className="mx-auto mt-3 max-w-[46ch] text-muted">{t('ctaFinalSub')}</p>
                <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                  <ButtonLink href="/signup" variant="primary" className="h-[44px] rounded-full px-7 text-[15px] shadow-lift">
                    {t('ctaStart')}
                  </ButtonLink>
                  <ButtonLink href="/login" className="h-[44px] rounded-full px-7 text-[15px]">
                    {t('navLogin')}
                  </ButtonLink>
                </div>
              </div>
            </Reveal>
          </div>
        </section>
      </main>
      <footer className="py-8">
        <div className="mx-auto w-full max-w-[1100px] px-6 text-center text-[13px] text-muted">{t('disclaimer')}</div>
      </footer>
    </>
  );
}
