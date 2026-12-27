import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { en as eEn, nl as eNl } from '@/lib/utils/i18n/wp/e';

/** Korte FAQ op de homepage, als <details>: werkt zonder JavaScript en met het toetsenbord. */
export function Faq({ nl }: { nl: boolean }) {
  const E = nl ? eNl : eEn;
  const items: [string, string][] = [
    [E.eFaqFreeQ, E.eFaqFreeA],
    [E.eFaqDataQ, E.eFaqDataA],
    [E.eFaqExportQ, E.eFaqExportA],
    [E.eFaqAiQ, E.eFaqAiA],
    [E.eFaqIfraQ, E.eFaqIfraA],
  ];
  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-14 bg-solid py-24 md:py-32">
      <div className="mx-auto w-full max-w-[760px] px-5 sm:px-6">
        <p className="m-0 mb-3 text-center text-md font-semibold text-accent-ink">{E.eFaqEyebrow}</p>
        <h2 id="faq-title" className="m-0 text-center text-[clamp(2rem,4.2vw,3.25rem)] leading-[1.06] font-semibold tracking-[-.035em] text-balance text-ink">
          {E.eFaqTitle}
        </h2>
        <div className="mt-12 overflow-hidden rounded-card bg-app">
          {items.map(([q, a]) => (
            <details key={q} className="group border-b border-line last:border-0">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 px-5 py-3.5 text-md font-semibold text-ink [&::-webkit-details-marker]:hidden">
                {q}
                <ChevronDown className="size-4 shrink-0 text-muted transition-transform duration-300 group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="m-0 px-5 pb-4 text-base leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </div>
        <p className="m-0 mt-5 text-center text-sm text-muted">
          <Link href="/privacy" className="underline">{E.eFootPrivacy}</Link> · <Link href="/terms" className="underline">{E.eFootTerms}</Link> · {E.eFaqMore}
        </p>
      </div>
    </section>
  );
}
