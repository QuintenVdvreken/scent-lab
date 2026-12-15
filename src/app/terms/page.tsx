import type { Metadata } from 'next';
import { getT } from '@/lib/i18n';
import { LegalPage, LegalSection, legalStrings, withEmail } from '@/components/landing/LegalPage';

export async function generateMetadata(): Promise<Metadata> {
  const { l } = await getT();
  return { title: `${legalStrings(l).eTermsTitle} · Scent Lab` };
}

export default async function TermsPage() {
  const { l } = await getT();
  const E = legalStrings(l);
  const sections: [string, string, string][] = [
    ['as-is', E.eTermsAsIsH, E.eTermsAsIs],
    ['yours', E.eTermsYoursH, E.eTermsYours],
    ['checks', E.eTermsChecksH, E.eTermsChecks],
    ['ai', E.eTermsAiH, E.eTermsAi],
    ['fair-use', E.eTermsFairH, E.eTermsFair],
    ['changes', E.eTermsChangesH, E.eTermsChanges],
    ['law', E.eTermsLawH, E.eTermsLaw],
  ];
  return (
    <LegalPage l={l} title={E.eTermsTitle} intro={E.eTermsIntro} other={{ href: '/privacy', label: E.eLegalOtherPrivacy }}>
      {sections.map(([id, title, body]) => (
        <LegalSection key={id} id={id} title={title}>
          <p className="m-0">{withEmail(body)}</p>
        </LegalSection>
      ))}
    </LegalPage>
  );
}
