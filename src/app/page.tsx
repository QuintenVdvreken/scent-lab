import { Download, FileText, Library, NotebookText, QrCode, SlidersHorizontal, Sparkles, Trophy } from 'lucide-react';
import { getT } from '@/lib/i18n';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { ButtonLink } from '@/components/ui';
import { HeroWindow, BoardShot, LabShot, BatchShot } from '@/components/landing/Shots';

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
        [Download, 'Je data blijft van jou', 'Exporteer alles in één bestand wanneer je wilt.'],
      ]
    : [
        [Sparkles, 'Lumen', 'An AI assistant that answers your questions and suggests notes, based on your own board.'],
        [Library, 'Materials library', 'Type a CAS number or drop in an IFRA certificate: limits and allergens fill themselves in.'],
        [QrCode, 'Labels', 'Print labels with allergens and a QR code to the scent sheet of your batch.'],
        [NotebookText, 'Logbook', 'Everything you do, kept automatically: ideas, versions, batches and evaluations.'],
        [Trophy, 'Milestones', 'A few badges along the way, from your first idea to your first approved perfume.'],
        [SlidersHorizontal, 'Your way of working', 'Your own stages, defaults, start page and accent colour.'],
        [FileText, 'Version history', 'Every change is a new version. You see exactly what changed.'],
        [Download, 'Your data stays yours', 'Export everything in one file whenever you like.'],
      ];

  const wrap = 'mx-auto w-full max-w-[1160px] px-4 sm:px-6';

  return (
    <>
      <SiteHeader />
      <main className="overflow-x-clip">
        <section className="pt-14 pb-16 md:pt-24 md:pb-24">
          <div className={wrap}>
            <h1 className="m-0 max-w-[15ch] animate-fade-up text-[clamp(2.5rem,6vw,4.6rem)] leading-[1.02] font-bold tracking-[-.045em] text-balance text-ink">
              {nl ? 'Van een herinnering naar een parfum.' : 'From a memory to a perfume.'}
            </h1>
            <div className="mt-6 flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
              <p className="m-0 max-w-[54ch] text-[17px] leading-relaxed text-muted">
                {nl
                  ? 'Scent Lab is de werkplaats voor wie zelf parfum maakt. Je idee, je noten, je formule, het wegen, het rijpen en het oordeel van je neus: alles op één plek, en altijd weet je wat de volgende stap is.'
                  : 'Scent Lab is the workshop for people who make their own perfume. Your idea, your notes, your formula, weighing, maturing and the verdict of your nose: all in one place, and you always know the next step.'}
              </p>
              <div className="flex shrink-0 flex-wrap items-center gap-3">
                <ButtonLink href="/signup" variant="primary" className="h-11 rounded-full px-6 text-[15px]">
                  {nl ? 'Begin gratis' : 'Start for free'}
                </ButtonLink>
                <ButtonLink href="#proces" variant="quiet" className="h-11 rounded-full px-5 text-[15px]">
                  {nl ? 'Zo werkt het' : 'How it works'}
                </ButtonLink>
              </div>
            </div>
            <div className="mt-12 md:mt-16">
              <HeroWindow nl={nl} />
            </div>
          </div>
        </section>

        <section id="proces" aria-labelledby="proces-title" className="scroll-mt-14 border-t border-line/70 bg-solid/50 py-20 md:py-28">
          <div className={wrap}>
            <div className="max-w-[640px]">
              <h2 id="proces-title" className="m-0 text-[clamp(1.8rem,3.4vw,2.6rem)] leading-tight font-bold tracking-[-.035em] text-ink">
                {nl ? 'Zo maak je een parfum' : 'How a perfume is made'}
              </h2>
              <p className="m-0 mt-3 text-[16px] leading-relaxed text-muted">
                {nl
                  ? 'Parfum maken is proberen, ruiken en bijsturen. Scent Lab volgt dat echte proces en toont bij elk idee hoe ver je staat.'
                  : 'Making perfume is trying, smelling and adjusting. Scent Lab follows that real process and shows how far along each idea is.'}
              </p>
            </div>
            <ol className="m-0 mt-12 grid list-none gap-x-6 gap-y-7 p-0 sm:gap-y-9 sm:grid-cols-2 lg:grid-cols-6">
              {process.map(([title, body], index) => (
                <li key={title} className="relative max-sm:grid max-sm:grid-cols-[28px_minmax(0,1fr)] max-sm:gap-x-4">
                  <div className="flex items-center gap-2 max-sm:row-span-2 max-sm:items-start" aria-hidden="true">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink text-[12.5px] font-semibold text-solid tabular-nums">{index + 1}</span>
                    {index < process.length - 1 && <span className="hidden h-px flex-1 bg-line lg:block" />}
                  </div>
                  <h3 className="m-0 mt-0.5 text-[16px] font-semibold text-ink sm:mt-4">{title}</h3>
                  <p className="m-0 mt-1.5 text-[13.5px] leading-relaxed text-muted">{body}</p>
                </li>
              ))}
            </ol>
            <p className="m-0 mt-12 max-w-[640px] rounded-card border border-line bg-solid px-5 py-4 text-[14px] leading-relaxed text-muted shadow-soft">
              <span className="font-semibold text-ink">{nl ? 'En dan is het klaar. ' : 'And then it is done. '}</span>
              {nl
                ? 'Je drukt een etiket af, het flesje krijgt een QR-code naar zijn geurkaart, en het parfum staat in je collectie.'
                : 'You print a label, the bottle gets a QR code to its scent sheet, and the perfume joins your collection.'}
            </p>
          </div>
        </section>

        <section id="functies" aria-label={nl ? 'Functies' : 'Features'} className="scroll-mt-14 py-20 md:py-28">
          <div className={`${wrap} grid gap-20 md:gap-28`}>
            {features.map((feature, index) => (
              <article key={feature.id} className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
                <div className={index % 2 === 1 ? 'lg:order-2' : undefined}>
                  <h2 className="m-0 text-[clamp(1.6rem,2.8vw,2.2rem)] leading-tight font-bold tracking-[-.03em] text-ink">{feature.title}</h2>
                  <p className="m-0 mt-3 max-w-[48ch] text-[16px] leading-relaxed text-muted">{feature.body}</p>
                  <ul className="m-0 mt-6 grid list-none gap-2.5 p-0">
                    {feature.points.map((point) => (
                      <li key={point} className="flex items-center gap-2.5 text-[14.5px] text-ink">
                        <span className="size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                        {point}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className={index % 2 === 1 ? 'lg:order-1' : undefined}>{feature.shot}</div>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="extra-title" className="border-t border-line/70 bg-solid/50 py-20 md:py-24">
          <div className={wrap}>
            <h2 id="extra-title" className="m-0 max-w-[24ch] text-[clamp(1.6rem,2.8vw,2.2rem)] leading-tight font-bold tracking-[-.03em] text-ink">
              {nl ? 'En alles wat je onderweg nodig hebt' : 'And everything you need along the way'}
            </h2>
            <ul className="m-0 mt-12 grid list-none gap-x-10 gap-y-9 p-0 sm:grid-cols-2 lg:grid-cols-4">
              {extras.map(([Icon, title, body]) => {
                const I = Icon as typeof Sparkles;
                return (
                  <li key={title as string}>
                    <I className="size-5 text-accent" aria-hidden="true" />
                    <h3 className="m-0 mt-3 text-[15px] font-semibold text-ink">{title as string}</h3>
                    <p className="m-0 mt-1 text-[13.5px] leading-relaxed text-muted">{body as string}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section className="py-24 md:py-32">
          <div className={`${wrap} text-center`}>
            <h2 className="mx-auto m-0 max-w-[18ch] text-[clamp(2rem,4.4vw,3.4rem)] leading-[1.05] font-bold tracking-[-.04em] text-balance text-ink">
              {nl ? 'Je eerste parfum begint met één zin.' : 'Your first perfume starts with one sentence.'}
            </h2>
            <p className="mx-auto m-0 mt-4 max-w-[46ch] text-[16px] leading-relaxed text-muted">
              {nl ? 'Schrijf op wat je wilt ruiken. Scent Lab helpt je de rest van de weg.' : 'Write down what you want to smell. Scent Lab helps you with the rest of the way.'}
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <ButtonLink href="/signup" variant="primary" className="h-11 rounded-full px-7 text-[15px]">
                {nl ? 'Maak een gratis account' : 'Create a free account'}
              </ButtonLink>
              <ButtonLink href="/login" variant="quiet" className="h-11 rounded-full px-5 text-[15px]">
                {t('navLogin')}
              </ButtonLink>
            </div>
            <p className="m-0 mt-4 text-[12.5px] text-muted">{nl ? 'Geen creditcard nodig.' : 'No credit card needed.'}</p>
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
