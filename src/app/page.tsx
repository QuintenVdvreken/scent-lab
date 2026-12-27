import { Check, ChevronRight, Download, FileText, Library, NotebookText, QrCode, SlidersHorizontal, Sparkles, Trophy } from 'lucide-react';
import { getT } from '@/lib/i18n';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { ButtonLink } from '@/components/ui';
import Reveal from '@/components/ui/Reveal';
import { HeroWindow, BoardShot, LabShot, BatchShot } from '@/components/landing/Shots';
import { SiteFooter } from '@/components/landing/Footer';
import { Faq } from '@/components/landing/Faq';
import { FirstSteps } from '@/components/landing/FirstSteps';

export default async function Landing() {
  const { t, l } = await getT();
  const nl = l === 'nl';

  /* Het echte proces van parfum maken: dezelfde stappen als de voortgangsbalk bij elk idee. */
  const process = nl
    ? [
        ['Idee', 'Begin bij een herinnering of een gevoel. Het ideeënbord stelt de vragen: wat wil je oproepen, wanneer draag je het, wat juist niet?'],
        ['Noten', 'Vertaal dat beeld naar grondstoffen in top, hart en basis. Bij elke noot schrijf je waarom ze erin zit.'],
        ['Formule', 'Doseer in gram, tot op 0,001 g. IFRA-limieten, allergenen en kostprijs rekenen live mee.'],
        ['Wegen', 'Start een batch en volg de weeglijst. Afwijkingen vallen op en je voorraad wordt afgeboekt.'],
        ['Rijpen', 'Laat het concentraat enkele weken rusten. De filterdatum staat in je agenda.'],
        ['Beoordelen', 'Ruik op strip en huid, na een uur en na een dag. Pas aan in een nieuwe versie, of keur goed.'],
      ]
    : [
        ['Idea', 'Start from a memory or a feeling. The idea board asks the questions: what should it evoke, when would you wear it, what should it never be?'],
        ['Notes', 'Translate that picture into materials across top, heart and base. For each note you write down why it is there.'],
        ['Formula', 'Dose in grams, down to 0.001 g. IFRA limits, allergens and cost update as you go.'],
        ['Weigh', 'Start a batch and follow the weighing list. Deviations stand out and your stock is deducted.'],
        ['Mature', 'Let the concentrate rest for a few weeks. The filter date lands in your calendar.'],
        ['Evaluate', 'Smell on strip and skin, after an hour and after a day. Adjust in a new version, or approve it.'],
      ];

  const features = [
    {
      id: 'bord',
      title: nl ? 'Een bord voor je idee' : 'A board for your idea',
      body: nl
        ? 'Elk parfum begint vaag. Op het ideeënbord zet je vragen en losse gedachten naast elkaar, versleep je kaartjes tot het beeld klopt, en laat je Lumen meedenken over welke noten erbij passen.'
        : 'Every perfume starts out vague. On the idea board you put questions and loose thoughts side by side, drag cards until the picture is right, and let Lumen suggest which notes fit.',
      points: nl
        ? ['Zes vragen die elke parfumeur zich stelt', 'Kaartjes in je eigen kleuren', 'Lumen vult aan als je vastzit']
        : ['Six questions every perfumer asks', 'Cards in your own colours', 'Lumen fills in when you get stuck'],
      shot: <BoardShot nl={nl} />,
    },
    {
      id: 'lab',
      title: nl ? 'Een lab dat meerekent' : 'A lab that does the maths',
      body: nl
        ? 'Bouw je formule in gram of in procent. Scent Lab houdt de piramide in balans, controleert elke grondstof tegen de IFRA-limieten van je categorie en toont wat een batch kost.'
        : 'Build your formula in grams or percentages. Scent Lab keeps the pyramid balanced, checks every material against the IFRA limits for your category and shows what a batch costs.',
      points: nl
        ? ['Versies naast elkaar vergelijken', 'Verdunningen en oplosmiddel automatisch', 'Allergenen voor je etiket']
        : ['Compare versions side by side', 'Dilutions and solvent handled for you', 'Allergens for your label'],
      shot: <LabShot nl={nl} />,
    },
    {
      id: 'batch',
      title: nl ? 'Van weegschaal tot flesje' : 'From scale to bottle',
      body: nl
        ? 'Een batch is een vaste momentopname van je formule. Je weegt stap voor stap, ziet meteen wat afwijkt, en volgt de rijping tot het moment dat je kunt filteren en bottelen.'
        : 'A batch is a fixed snapshot of your formula. You weigh step by step, see right away what deviates, and follow the maturation until you can filter and bottle.',
      points: nl
        ? ['Batchnummers in je eigen formaat', 'Voorraad per lot bijgehouden', 'Etiket met QR-geurkaart']
        : ['Batch numbers in your own format', 'Stock tracked per lot', 'Label with a QR scent sheet'],
      shot: <BatchShot nl={nl} />,
    },
  ];

  const extras = nl
    ? [
        [Sparkles, 'Lumen', 'Een AI-assistent die je vragen beantwoordt en noten voorstelt, op basis van je eigen bord.'],
        [Library, 'Grondstoffenbibliotheek', 'Typ een CAS-nummer of sleep een IFRA-certificaat erin: limieten en allergenen vullen zichzelf in.'],
        [QrCode, 'Etiketten', 'Druk etiketten af met allergenen en een QR-code naar de geurkaart van je batch.'],
        [NotebookText, 'Logboek', 'Alles wat je doet, automatisch bijgehouden: ideeën, versies, batches en beoordelingen.'],
        [Trophy, 'Mijlpalen', 'Een paar badges onderweg, van je eerste idee tot je eerste goedgekeurde parfum.'],
        [SlidersHorizontal, 'Jouw werkwijze', 'Eigen fasen, standaardwaarden, startpagina en accentkleur.'],
        [FileText, 'Versiegeschiedenis', 'Elke aanpassing is een nieuwe versie. Je ziet precies wat er veranderde.'],
        [Download, 'Je data blijft van jou', 'Download alles als JSON, en je grondstoffen als CSV, wanneer je wilt.'],
      ]
    : [
        [Sparkles, 'Lumen', 'An AI assistant that answers your questions and suggests notes, based on your own board.'],
        [Library, 'Materials library', 'Type a CAS number or drop in an IFRA certificate: limits and allergens fill themselves in.'],
        [QrCode, 'Labels', 'Print labels with allergens and a QR code to the scent sheet of your batch.'],
        [NotebookText, 'Logbook', 'Everything you do, kept automatically: ideas, versions, batches and evaluations.'],
        [Trophy, 'Milestones', 'A few badges along the way, from your first idea to your first approved perfume.'],
        [SlidersHorizontal, 'Your way of working', 'Your own stages, defaults, start page and accent colour.'],
        [FileText, 'Version history', 'Every change is a new version. You see exactly what changed.'],
        [Download, 'Your data stays yours', 'Download everything as JSON, and your materials as CSV, whenever you like.'],
      ];

  const wrap = 'mx-auto w-full max-w-[1120px] px-5 sm:px-6';
  const sectionTitle = 'm-0 text-[clamp(2rem,4.2vw,3.25rem)] leading-[1.06] font-semibold tracking-[-.035em] text-balance text-ink';
  const eyebrow = 'm-0 mb-3 text-md font-semibold text-accent-ink';

  return (
    <>
      <SiteHeader />
      <main className="overflow-x-clip">
        {/* Hero zoals een Apple-productpagina: gecentreerd, grote kop, twee acties, daaronder het product. */}
        <section className="pt-16 pb-20 text-center md:pt-28 md:pb-28">
          <div className={wrap}>
            <p className={`${eyebrow} animate-fade-up`}>{t('brand')}</p>
            <h1 className="mx-auto m-0 max-w-[14ch] animate-fade-up text-[clamp(2.75rem,7vw,5.25rem)] leading-[1.02] font-bold tracking-[-.045em] text-balance text-ink [animation-delay:60ms]">
              {nl ? 'Van een herinnering naar een parfum.' : 'From a memory to a perfume.'}
            </h1>
            <p className="mx-auto m-0 mt-6 max-w-[52ch] animate-fade-up text-[clamp(1.0625rem,1.6vw,1.3125rem)] leading-relaxed text-muted [animation-delay:120ms]">
              {nl
                ? 'Scent Lab is de werkplaats voor wie zelf parfum maakt. Je idee, je noten, je formule, het wegen, het rijpen en het oordeel van je neus: alles op één plek, en altijd weet je wat de volgende stap is.'
                : 'Scent Lab is the workshop for people who make their own perfume. Your idea, your notes, your formula, weighing, maturing and the verdict of your nose: all in one place, and you always know the next step.'}
            </p>
            <div className="mt-9 flex animate-fade-up flex-wrap items-center justify-center gap-x-6 gap-y-3 [animation-delay:180ms]">
              <ButtonLink href="/signup" variant="primary" className="h-12 rounded-full px-7 text-md">
                {nl ? 'Begin gratis' : 'Start for free'}
              </ButtonLink>
              <a href="#process" className="group inline-flex items-center gap-1 text-md font-medium text-accent-ink hover:no-underline">
                {nl ? 'Zo werkt het' : 'How it works'}
                <ChevronRight className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden="true" />
              </a>
            </div>
            <Reveal className="mt-14 text-left md:mt-20">
              <HeroWindow nl={nl} />
            </Reveal>
          </div>
        </section>

        <section id="process" aria-labelledby="process-title" className="scroll-mt-14 bg-solid py-24 md:py-32">
          <div className={wrap}>
            <Reveal className="mx-auto max-w-[680px] text-center">
              <p className={eyebrow}>{nl ? 'Het proces' : 'The process'}</p>
              <h2 id="process-title" className={sectionTitle}>
                {nl ? 'Zo maak je een parfum.' : 'How a perfume is made.'}
              </h2>
              <p className="m-0 mt-4 text-lg leading-relaxed text-muted">
                {nl
                  ? 'Parfum maken is proberen, ruiken en bijsturen. Scent Lab volgt dat echte proces en toont bij elk idee hoe ver je staat.'
                  : 'Making perfume is trying, smelling and adjusting. Scent Lab follows that real process and shows how far along each idea is.'}
              </p>
            </Reveal>
            {/* Telefoon: een rij om horizontaal door te vegen in plaats van zes kaarten onder elkaar. */}
            <ol
              tabIndex={0}
              aria-labelledby="process-title"
              className="-mx-5 mt-14 flex list-none snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto px-5 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:snap-none sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3"
            >
              {process.map(([title, body], index) => (
                <li key={title} className="w-[78%] max-w-[320px] shrink-0 snap-start sm:w-auto sm:max-w-none">
                  <Reveal delay={(index % 3) * 80} className="h-full rounded-shell bg-app p-7">
                    <span className="block font-mono text-xl font-semibold text-accent-ink tabular-nums" aria-hidden="true">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <h3 className="m-0 mt-5 text-lg font-semibold text-ink">{title}</h3>
                    <p className="m-0 mt-2 text-base leading-relaxed text-muted">{body}</p>
                  </Reveal>
                </li>
              ))}
            </ol>
            <Reveal className="mx-auto mt-10 max-w-[640px] text-center text-md leading-relaxed text-muted">
              <span className="font-semibold text-ink">{nl ? 'En dan is het klaar. ' : 'And then it is done. '}</span>
              {nl
                ? 'Je drukt een etiket af, het flesje krijgt een QR-code naar zijn geurkaart, en het parfum staat in je collectie.'
                : 'You print a label, the bottle gets a QR code to its scent sheet, and the perfume joins your collection.'}
            </Reveal>
          </div>
        </section>

        <section id="features" aria-label={nl ? 'Functies' : 'Features'} className="scroll-mt-14 py-24 md:py-32">
          <div className={`${wrap} grid gap-6`}>
            {features.map((feature, index) => (
              <Reveal key={feature.id}>
                <article className="grid grid-cols-[minmax(0,1fr)] items-center gap-10 overflow-hidden rounded-[28px] bg-solid p-7 sm:p-10 lg:grid-cols-2 lg:gap-14 lg:p-14">
                  <div className={index % 2 === 1 ? 'lg:order-2' : undefined}>
                    <h2 className="m-0 text-[clamp(1.75rem,3vw,2.5rem)] leading-[1.08] font-semibold tracking-[-.03em] text-balance text-ink">{feature.title}</h2>
                    <p className="m-0 mt-4 max-w-[46ch] text-md leading-relaxed text-muted">{feature.body}</p>
                    <ul className="m-0 mt-6 grid list-none gap-3 p-0">
                      {feature.points.map((point) => (
                        <li key={point} className="flex items-center gap-3 text-base text-ink">
                          <Check className="size-4 shrink-0 text-accent-ink" strokeWidth={2.25} aria-hidden="true" />
                          {point}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className={index % 2 === 1 ? 'lg:order-1' : undefined}>{feature.shot}</div>
                </article>
              </Reveal>
            ))}
          </div>
        </section>

        <section aria-labelledby="extra-title" className="bg-solid py-24 md:py-32">
          <div className={wrap}>
            <Reveal className="mx-auto max-w-[680px] text-center">
              <h2 id="extra-title" className={sectionTitle}>
                {nl ? 'En alles wat je onderweg nodig hebt.' : 'And everything you need along the way.'}
              </h2>
            </Reveal>
            <ul className="m-0 mt-14 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-4">
              {extras.map(([Icon, title, body], index) => {
                const I = Icon as typeof Sparkles;
                return (
                  <li key={title as string}>
                    <Reveal delay={(index % 4) * 60} className="h-full rounded-shell bg-app p-6">
                      <span className="grid size-10 place-items-center rounded-full bg-tint text-accent-ink" aria-hidden="true">
                        <I className="size-5" strokeWidth={1.9} />
                      </span>
                      <h3 className="m-0 mt-4 text-md font-semibold text-ink">{title as string}</h3>
                      <p className="m-0 mt-1.5 text-sm leading-relaxed text-muted">{body as string}</p>
                    </Reveal>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <FirstSteps nl={nl} />

        <Faq nl={nl} />

        <section className="py-28 md:py-40">
          <Reveal className={`${wrap} text-center`}>
            <h2 className="mx-auto m-0 max-w-[16ch] text-[clamp(2.25rem,5vw,4rem)] leading-[1.04] font-bold tracking-[-.04em] text-balance text-ink">
              {nl ? 'Je eerste parfum begint met één zin.' : 'Your first perfume starts with one sentence.'}
            </h2>
            <p className="mx-auto m-0 mt-5 max-w-[46ch] text-lg leading-relaxed text-muted">
              {nl ? 'Schrijf op wat je wilt ruiken. Scent Lab helpt je de rest van de weg.' : 'Write down what you want to smell. Scent Lab helps you with the rest of the way.'}
            </p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
              <ButtonLink href="/signup" variant="primary" className="h-12 rounded-full px-7 text-md">
                {nl ? 'Maak een gratis account' : 'Create a free account'}
              </ButtonLink>
              <a href="/login" className="group inline-flex items-center gap-1 text-md font-medium text-accent-ink hover:no-underline">
                {t('navLogin')}
                <ChevronRight className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" aria-hidden="true" />
              </a>
            </div>
            <p className="m-0 mt-5 text-sm text-muted">{nl ? 'Geen creditcard nodig.' : 'No credit card needed.'}</p>
          </Reveal>
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
