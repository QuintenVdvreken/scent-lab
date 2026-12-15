import Link from 'next/link';
import { dict, type Locale } from '@/lib/i18n/dict';
import { LangSwitch } from '@/components/layout/LangSwitch';
import { cx } from '@/components/ui';
import { LogoMark } from '@/components/ui/Logo';

interface AuthShellProps {
  l: Locale;
  wide?: boolean;
  children: React.ReactNode;
}

export function AuthShell({ l, wide = false, children }: AuthShellProps) {
  const L = dict[l];
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-[-12%] top-[-18%] -z-10 h-[76vh] bg-[radial-gradient(52%_56%_at_18%_2%,rgba(10,132,255,.3),transparent_68%),radial-gradient(46%_50%_at_88%_8%,rgba(191,90,242,.24),transparent_70%),radial-gradient(38%_42%_at_62%_62%,rgba(255,159,10,.18),transparent_72%)]"
      />

      <header className="flex items-center gap-4 px-[clamp(16px,4vw,32px)] py-4">
        <Link href="/" className="inline-flex items-center gap-2.5 text-[15px] font-semibold tracking-[-.02em] text-ink hover:no-underline">
          <LogoMark size={22} />
          {L.brand}
        </Link>
        <span className="flex-1" />
        <LangSwitch />
        <Link href="/" className="text-[13px] whitespace-nowrap text-muted max-[480px]:hidden">
          {L.authBack}
        </Link>
      </header>

      <main
        className={cx(
          /* Bovenaan uitgelijnd op elke breedte: verschijnt er een foutmelding, dan groeit de kaart naar onder in plaats van te verspringen. */
          'mx-auto grid w-full flex-1 grid-cols-1 content-start items-start gap-[clamp(16px,4vw,88px)] px-[clamp(16px,5vw,48px)] pt-5 pb-12 lg:pt-[clamp(24px,9vh,112px)]',
          'max-[900px]:max-w-[520px] max-[900px]:pt-2',
          wide ? 'max-w-[1120px] lg:grid-cols-[minmax(0,1fr)_minmax(0,512px)] lg:gap-[clamp(32px,6vw,88px)]' : 'max-w-[1120px] lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:gap-[clamp(32px,6vw,88px)]',
        )}
      >
        <aside>
          <h1 className="max-w-[16ch] text-balance text-[clamp(1.9rem,3vw,2.6rem)] tracking-[-.03em]">{L.authSideTitle}</h1>
          <p className="mt-3 max-w-[34ch] text-pretty text-[1.05rem] leading-normal text-muted">{L.authSideSub}</p>
          <ul className="mt-8 grid list-none gap-3 p-0 max-[900px]:hidden">
            {[L.authP1, L.authP2, L.authP3].map((point) => (
              <li key={point} className="flex items-start gap-2.5 text-[14px]">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-tint text-[11px] font-bold text-accent-ink ring-1 ring-accent/25 ring-inset" aria-hidden="true">
                  ✓
                </span>
                {point}
              </li>
            ))}
          </ul>
        </aside>

        <div className="card rounded-shell p-[clamp(24px,4vw,38px)] shadow-lift">
          {children}
        </div>
      </main>

      <footer className="px-[clamp(16px,5vw,48px)] pb-5 text-center text-[12px] text-muted">{L.disclaimer}</footer>
    </div>
  );
}
