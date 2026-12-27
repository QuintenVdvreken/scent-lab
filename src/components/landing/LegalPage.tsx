import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { SiteFooter } from '@/components/landing/Footer';
import { CONTACT_EMAIL, LEGAL_UPDATED } from '@/lib/site/legal';
import { makeFormat } from '@/lib/utils/format';
import type { Locale } from '@/lib/utils/i18n/dict';
import { en as eEn, nl as eNl } from '@/lib/utils/i18n/wp/e';

export type LegalStrings = typeof eEn;
export const legalStrings = (l: Locale): LegalStrings => (l === 'nl' ? eNl : eEn);

/** Zet {email} in een tekst om in een mailto-link naar het ene contactadres. */
export function withEmail(text: string): ReactNode {
  const parts = text.split('{email}');
  return parts.map((part, i) => (
    <Fragment key={i}>
      {part}
      {i < parts.length - 1 && <a href={`mailto:${CONTACT_EMAIL}`} className="underline">{CONTACT_EMAIL}</a>}
    </Fragment>
  ));
}

export function LegalSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-16">
      <h2 id={`${id}-title`} className="m-0 text-xl font-semibold tracking-[-.02em] text-ink">
        {title}
      </h2>
      <div className="mt-3 grid gap-3 text-md leading-relaxed text-ink">{children}</div>
    </section>
  );
}

/** Tabel die op een telefoon horizontaal scrolt in plaats van de pagina breder te maken. */
export function LegalTable({ label, head, rows }: { label: string; head: string[]; rows: string[][] }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="card -mx-1 overflow-x-auto rounded-card">
      <table className="w-full min-w-[640px] border-collapse text-sm">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="border-b border-line px-4 py-2.5 text-left align-bottom text-xs font-medium text-muted">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([first, ...rest]) => (
            <tr key={first}>
              <th scope="row" className="border-b border-line px-4 py-3 text-left align-top font-semibold text-ink">
                {first}
              </th>
              {rest.map((cell, i) => (
                <td key={i} className="border-b border-line px-4 py-3 align-top leading-relaxed text-ink">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Gedeelde opbouw van /privacy en /terms: kop, één h1, datum, secties, verwijzing naar de andere pagina, voettekst. */
export function LegalPage({
  l,
  title,
  intro,
  other,
  children,
}: {
  l: Locale;
  title: string;
  intro: string;
  other: { href: string; label: string };
  children: ReactNode;
}) {
  const E = legalStrings(l);
  const f = makeFormat(l);
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-[760px] px-5 pt-14 pb-24 sm:px-6 md:pt-20">
        <h1 className="m-0 text-[clamp(2.25rem,5vw,3.25rem)] leading-[1.05] font-bold tracking-[-.04em] text-balance text-ink">{title}</h1>
        <p className="m-0 mt-4 text-lg leading-relaxed text-muted">{intro}</p>
        <p className="m-0 mt-3 text-sm text-muted">
          {E.eLegalUpdated.replace('{date}', f.date(LEGAL_UPDATED))} · {withEmail(E.eLegalPlain)}
        </p>
        <div className="mt-12 grid gap-12">{children}</div>
        <p className="m-0 mt-14 flex flex-wrap gap-x-6 gap-y-2 text-md">
          <Link href={other.href}>{other.label}</Link>
          <Link href="/">{E.eLegalBack}</Link>
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
