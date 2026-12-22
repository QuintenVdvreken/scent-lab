import type { Metadata } from 'next';
import { getT } from '@/lib/i18n';
import { LegalPage, LegalSection, LegalTable, legalStrings, withEmail } from '@/components/landing/LegalPage';

export async function generateMetadata(): Promise<Metadata> {
  const { l } = await getT();
  return { title: `${legalStrings(l).ePrivTitle} · Scent Lab` };
}

/*
 * Privacy in gewone taal. Houd de AI-tabellen gelijk met de code: src/lib/ai/providers.ts (welke diensten),
 * src/lib/ai/gemini.ts (volgorde), src/lib/materials/pdfAi.ts (PDF's alleen naar Gemini) en de routes onder
 * src/app/api/ai, src/app/api/jarvis en src/app/actions/lookup (wat elke functie meestuurt).
 */
export default async function PrivacyPage() {
  const { l } = await getT();
  const E = legalStrings(l);
  return (
    <LegalPage l={l} title={E.ePrivTitle} intro={E.ePrivIntro} other={{ href: '/terms', label: E.eLegalOther }}>
      <LegalSection id="who" title={E.ePrivWhoH}>
        <p className="m-0">{withEmail(E.ePrivWho)}</p>
      </LegalSection>

      <LegalSection id="store" title={E.ePrivStoreH}>
        <ul className="m-0 grid list-disc gap-2 pl-5">
          <li>{E.ePrivStoreAccount}</li>
          <li>{E.ePrivStoreLab}</li>
          <li>{E.ePrivStoreFiles}</li>
          <li>{E.ePrivStoreChat}</li>
          <li>{E.ePrivStoreUsage}</li>
          <li>{E.ePrivStorePublic}</li>
        </ul>
      </LegalSection>

      <LegalSection id="where" title={E.ePrivWhereH}>
        <ul className="m-0 grid list-disc gap-2 pl-5">
          <li>{E.ePrivWhereSupabase}</li>
          <li>{E.ePrivWhereVercel}</li>
          <li>{E.ePrivWhereResend}</li>
          <li>{E.ePrivWhereDictation}</li>
        </ul>
      </LegalSection>

      <LegalSection id="ai" title={E.ePrivAiH}>
        <p className="m-0">{E.ePrivAiIntro}</p>
        <LegalTable
          label={E.ePrivAiH}
          head={[E.ePrivAiColProvider, E.ePrivAiColWhen, E.ePrivAiColGets, E.ePrivAiColTrain]}
          rows={[
            [E.ePrivAiGemini, E.ePrivAiGeminiWhen, E.ePrivAiGeminiGets, E.ePrivAiGeminiTrain],
            [E.ePrivAiGroq, E.ePrivAiGroqWhen, E.ePrivAiGroqGets, E.ePrivAiGroqTrain],
            [E.ePrivAiOpenRouter, E.ePrivAiOpenRouterWhen, E.ePrivAiOpenRouterGets, E.ePrivAiOpenRouterTrain],
            [E.ePrivAiPaid, E.ePrivAiPaidWhen, E.ePrivAiPaidGets, E.ePrivAiPaidTrain],
            [E.ePrivAiPubchem, E.ePrivAiPubchemWhen, E.ePrivAiPubchemGets, E.ePrivAiPubchemTrain],
          ]}
        />
        <h3 id="ai-features" className="m-0 mt-4 text-lg font-semibold text-ink">
          {E.ePrivSendH}
        </h3>
        <LegalTable
          label={E.ePrivSendH}
          head={[E.ePrivSendColFeature, E.ePrivSendColData]}
          rows={[
            [E.ePrivSendPage, E.ePrivSendPageData],
            [E.ePrivSendBoard, E.ePrivSendBoardData],
            [E.ePrivSendLab, E.ePrivSendLabData],
            [E.ePrivSendReview, E.ePrivSendReviewData],
            [E.ePrivSendMix, E.ePrivSendMixData],
            [E.ePrivSendPdf, E.ePrivSendPdfData],
            [E.ePrivSendDesc, E.ePrivSendDescData],
            [E.ePrivSendLookup, E.ePrivSendLookupData],
          ]}
        />
      </LegalSection>

      <LegalSection id="not" title={E.ePrivNotH}>
        <p className="m-0">{E.ePrivNot}</p>
      </LegalSection>

      <LegalSection id="keep" title={E.ePrivKeepH}>
        <p className="m-0">{E.ePrivKeep}</p>
      </LegalSection>

      <LegalSection id="rights" title={E.ePrivRightsH}>
        <p className="m-0">{withEmail(E.ePrivRights)}</p>
      </LegalSection>
    </LegalPage>
  );
}
