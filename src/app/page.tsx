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

export default async function Landing() {
  const { t, l } = await getT();
  return (
    <>
      <SiteHeader />
      <main>
        {/* Hero */}
        <section className="relative overflow-hidden pt-16 pb-10 md:pt-24 md:pb-14">
          <div className="mx-auto w-full max-w-[1040px] px-6 text-center">
            <Reveal>
              <h1 className="mx-auto max-w-[16ch] text-balance text-[clamp(2.6rem,6vw,4.6rem)] font-bold leading-[1.02] tracking-[-.045em]">
                {t('heroTitle')}
              </h1>
            </Reveal>
            <Reveal delay={100}>
              <p className="mx-auto mt-5 max-w-[48ch] text-pretty text-[1.1rem] leading-relaxed text-muted">
                {t('heroSub')}
              </p>
            </Reveal>
            <Reveal delay={200}>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                <ButtonLink href="/signup" variant="primary" className="h-[46px] rounded-full px-8 text-[15px] shadow-lift">
                  {t('ctaStart')}
                </ButtonLink>
                <ButtonLink href="#demo" className="h-[46px] rounded-full px-8 text-[15px]">
                  {t('ctaDemo')}
                </ButtonLink>
              </div>
            </Reveal>
            <Reveal delay={280}>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[13px] text-muted">
                <span className="inline-flex items-center gap-1.5"><span className="text-success">✓</span> {l === 'nl' ? 'Gratis' : 'Free'}</span>
                <span className="inline-flex items-center gap-1.5"><span className="text-success">✓</span> {l === 'nl' ? 'Geen creditcard' : 'No credit card'}</span>
                <span className="inline-flex items-center gap-1.5"><span className="text-success">✓</span> {l === 'nl' ? 'Je data blijft van jou' : 'Your data stays yours'}</span>
              </div>
            </Reveal>
          </div>
        </section>

        {/* Demo */}
        <section id="demo" className="py-8 md:py-12">
          <div className="mx-auto w-full max-w-[1040px] px-6">
            <Reveal>
              <div className="rounded-shell border border-line bg-surface p-2 shadow-lift backdrop-blur-xl transition-shadow duration-300 hover:shadow-[0_20px_60px_rgba(0,0,0,.12)]">
                <DemoLab L={dict[l]} axes={AXES_NAMES[l]} />
              </div>
            </Reveal>
            <Reveal delay={100}>
              <p className="mt-4 text-center text-[13px] text-muted">{t('demoSub')}</p>
            </Reveal>
          </div>
        </section>

        {/* Features */}
        <section className="py-14" id="features">
          <div className="mx-auto w-full max-w-[1040px] px-6">
            <div className="grid gap-8 md:grid-cols-3">
              {FEATURES.map(([title, body, icon, from, to], i) => (
                <Reveal key={title} delay={i * 100}>
                  <div className="group h-full">
                    <Tile icon={icon} from={from} to={to} />
                    <h3 className="mt-4 mb-1.5 text-[1.1rem]">{t(title)}</h3>
                    <p className="text-[14px] leading-relaxed text-muted">{t(body)}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Makers */}
        <section className="py-12">
          <div className="mx-auto w-full max-w-[1040px] px-6">
            <Reveal>
              <h2 className="mb-5 text-center text-[1.4rem]">{t('makersTitle')}</h2>
            </Reveal>
            <div className="mx-auto max-w-[640px] divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-soft backdrop-blur">
              {(['m1', 'm2', 'm3', 'm4', 'm5'] as const).map((key, i) => (
                <Reveal key={key} delay={i * 50}>
                  <div className="flex items-start gap-3 px-5 py-3.5">
                    <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-tint text-[11px] font-bold text-accent-ink">✓</span>
                    <span className="text-[14px] leading-snug">{t(key)}</span>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      </main>
      <footer className="py-8">
        <div className="mx-auto w-full max-w-[1040px] px-6 text-center text-[13px] text-muted">{t('disclaimer')}</div>
      </footer>
    </>
  );
}
