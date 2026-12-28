# Ontwerpsysteem

Richting: een rustige Apple-app voor het parfumlab. Neutrale systeemgrijzen, systeemlettertype (SF Pro, Inter als terugval), kaarten zonder lijntjes, veerkrachtige beweging en één accentkleur die de gebruiker kiest. Kleur komt uit de inhoud: flesjes, nootlagen, statusbolletjes. Elk scherm heeft hoogstens één hoofdactie.

Engels is de hoofdtaal, Nederlands is de tweede taal (cookie `locale`, standaard `en`).

## Tokens (`src/app/globals.css`)

Elke kleur staat één keer als `light-dark(licht, donker)`. `data-theme` op `<html>` zet `color-scheme` (light, dark, of `light dark` bij systeem); `dark:` volgt hetzelfde attribuut. `light-dark()` neemt alleen kleuren: zet het in een schaduw rond de kleur, nooit rond de hele schaduw.

| Rol | Utility | Licht | Donker |
|---|---|---|---|
| Achtergrond | `bg-app` | #F5F5F7 | #161617 |
| Kaart | `card` (of `bg-solid`) | #FFF | #1E1E20 |
| Verhoogd (segment, menu-item) | `bg-raised` / `bg-seg-on` | #FFF | #2A2A2D |
| Inkt / secundair | `text-ink` / `text-muted` | #1D1D1F / #5E5E63 | #F5F5F7 / #A1A1A6 |
| Accent | `bg-accent` / `text-accent-ink` | #0071E3 / #0066CC | #2997FF / #6CB4FF |
| Invulling (velden, grijze knop) | `bg-fill` | systeemgrijs 10 % | 22 % |
| Lijn (alleen in lijsten en tabellen) | `border-line` | | |
| Fout / goed / waarschuwing | `text-danger` / `text-success-ink` / `text-warn-ink` (vullingen: `bg-danger` / `bg-success` / `bg-warn`) | groene tekst #1A6E30 | #30D158 |
| Nootlagen | `text-tier-top/heart/base` | | |

**Typeschaal** (de enige tekstmaten): `text-2xs` 11, `text-xs` 12, `text-sm` 13, `text-base` 14 (lopende tekst), `text-md` 15, `text-lg` 17, `text-xl` 22, `text-2xl` 28 (paginatitel, bold, `text-wrap: balance`). Geen `text-[..px]` in app-schermen (de landingspagina en printschermen uitgezonderd). Alleen in de weegmodus komen er twee stappen bij: `text-3xl` 40 (het ingevoerde gewicht, of een doel van meer dan zes cijfers) en `text-display` (`clamp(4rem, min(15vh, 20vw), 9rem)`, het doel in grote cijfers). Op een telefoon gebruikt de weegmodus `text-display-fit` (`max(2rem, min(20vw, 100cqh - 6rem))`): het doel vult de ruimte die zijn container (`container-type: size`) overlaat.

**Hoeken, concentrisch** (binnenhoek = buitenhoek min binnenmarge): `rounded-inner` (control − 2 px, gekozen segment), `rounded-sm` 7, `rounded-control` 10 (knoppen, velden), `rounded-card` 14, `rounded-shell` 20, `rounded-full` voor chips, statuslabels en avatars.

**Vlakken**: `card` is het vlak van de inhoud: geen rand, licht een zachte schaduw, donker alleen kleurverschil. Een `card` in een `card` wordt vanzelf een grijze vulling. Klikbare kaarten (`a`/`button` met `card`, of `card-press`) tillen bij hover op en krimpen bij indrukken. `glass` / `glass-thick` zijn voor de zwevende laag (menu's, panelen, meldingen, dock).

**Beweging**: twee veren, `--spring-snappy` (verschijnen, indrukken, ~300 ms) en `--spring-smooth` (schuiven, licht natrillen, ~550 ms), ook als Tailwind `ease-snappy` / `ease-smooth`. In Motion dezelfde veren via `SPRING_SNAPPY` / `SPRING_SMOOTH` (`src/components/ui/motion.ts`). `press` geeft elk klikbaar element het drukgevoel. Alleen `transform` en `opacity` animeren. Bij `prefers-reduced-motion` valt alles weg (CSS en Motion via `MotionProvider`).

## Laden

- Elke route onder `/app` heeft een `loading.tsx` met `LoadingPage kind=…`: `dashboard`, `list`, `table`, `grid`, `board`, `detail`, `form`, `settings`, `workspace`, `batch` (kop, Nu-paneel met stappenbalk, kern en context, vier tabbladen en de weegtabel). Bouwstenen in `src/components/ui/Skeleton.tsx` (`Bone`, `SkeletonHeader`, `SkeletonList`, …) gebruiken dezelfde kaart en maten als het echte scherm.
- Lichtveeg (`skel`) begint pas na 150 ms; het skelet vervaagt in.
- `NavProgress`: dunne accentbalk bovenaan bij elke interne navigatie; zijbalk, dock en tabs worden meteen actief (`usePendingPath`). Voor `router.push` roep je `startNavigation(href)` aan.
- Bezig: altijd `Spinner` (Apple-indicator). `Button` met `aria-busy` zet hem zelf op de plek van het icoon.
- Fouten: `app/app/error.tsx` en `global-error.tsx` tonen `ErrorState`; `not-found.tsx` de 404.
- Pagina's komen binnen via `app/app/template.tsx` (`page-enter`); lijsten en kaartrijen met `stagger`.
- `npm run audit:ui` telt losse tekstmaten, losse hoeken, losse spinners, `window.confirm`, kaarten met rand en schermen zonder laadscherm. Het aantal mag niet stijgen.

## Stijl: Klassiek of Liquid glass

In Instellingen > Weergave kiest elke gebruiker een stijl (`prefs.look`, cookie `look`, `data-look` op `<html>`). Liquid glass verandert alleen tokens en de lagen in `globals.css`, in twee lagen zoals Apple:

- **Zwevende laag** (`glass`, zijbalk, dock, menu's, panelen): echt glas met vervaging en een lichtrand.
- **Inhoudslaag** (`card`): bijna dekkend glas (~82 %) zonder vervaging (gemeten te duur bij scrollen), een lichtrand die bovenaan helder is en onderaan wegvalt, en een binnenglans. Geen glas op glas.
- **Glassterkte** (instellingen > Weergave, `prefs.glass` 0–100, cookie `glass`, `--glass-k` op `<html>`, standaard 65): elke laag rekent haar dekking uit dezelfde `--k`, ook glans en achtergrondgloed, zodat alles samen meeschuift. Nieuwe glasvlakken gebruiken `card`, `glass`, `glass-thick` of `popover`, nooit een eigen `bg-[color-mix(...)]` met blur.
- **Zwevende vlakken** (menu's, keuzelijsten, popovers, meldingen, toasts, dialogen) krijgen naast `card` ook `popover`: in Liquid 83–97 % glas (volgt de glassterkte) met sterke vervaging (40 px), in Klassiek dekkend. Binnen een vervaagd vlak (zijbalk, balk, paneel) wordt het dekkend, omdat de vervaging daar de inhoud erachter niet ziet. Gewone `<select>`-lijsten krijgen een dekkende achtergrond.
- Knoppen en velden worden capsules (control 18), kaarten 20, panelen 28. Primary is getint glas, secondary helder glas (`btn-gray`), velden ingezonken glas (`field`), het gekozen segment een glazen lens (`seg-lens`) die met de smooth-veer meeschuift.
- De gloed op de achtergrond staat stil: alles wat achter glas beweegt laat de vervaging elk frame opnieuw rekenen.
- Bij `prefers-reduced-transparency` wordt alles dekkend, ook glas, zijbalk en zwevende vlakken.
- **Laadskeletten** volgen dezelfde kaart en hoeken als het echte scherm: elke skeletkaart heeft `rounded-card`, botjes zijn capsules.

## Regels

- **Knoppen**: `primary` = de ene hoofdactie van een scherm of paneel; `secondary` = elke andere knop; `quiet` = lichte actie in een rij of kop; `danger` = verwijderen of afwijzen. In een lege toestand staat de actie in de lege toestand, niet ook nog in de kop.
- **Paginakop** (`PageHeader`): broodkruimel, titel, één zin uitleg, acties rechts.
- **Tabs**: `tabBar`/`tabItem` (lijn met streep) wisselt tussen delen van een scherm; `segBar`/`segItem` of `Segmented` filtert of wisselt de weergave.
- **Stappenbalk** (`Stepper`): dezelfde voor een idee en een batch. De knop van de volgende stap is de hoofdactie.
- **Panelen**: alles wat iets maakt of bewerkt schuift in als `Drawer`; formulierknoppen staan in `DrawerActions` (annuleren links, bevestigen rechts). Bevestigen gaat via `confirmAction()`, nooit via `window.confirm`.
- **Status**: bolletje met tekst (`Status`), dezelfde kleuren overal: concept grijs, in test oranje, goedgekeurd groen.
- **Batchstappen** gebruiken overal dezelfde werkwoorden: Weigh, Bottle, Start maturing, Evaluate, Finish.

## Batchpagina (`/app/batches/[id]`)

Eén scherm per batch: een korte kop, het **Nu-paneel** met de ene hoofdactie en daaronder het **dossier** in tabbladen. De weegmodus schuift erover.

- **Kop**: batchnummer `font-mono text-2xl`, één metaregel (idee en versie · doelgewicht · IFRA-cat. · datum · proefronde) en rechts alleen **Meer** (`MenuButton`: werkblad afdrukken, etiket, proces aanpassen, een stap terug, afkeuren). Op een telefoon is Meer een icoonknop naast de titel (`PageHeader inline`). Geen fasepil in de kop: de fase staat in het Nu-paneel.
- **Nu-paneel** (`now/BatchNow.tsx` op `Stepper` met `body`): de stappenbalk, dan links de kop, het kerngetal (voortgangsbalk, die alleen `scaleX` beweegt), één zin en de knoppen; rechts een contextblok (`card` in de kaart wordt vanzelf grijs). Het is de **enige plek met `primary`** op de pagina; de fase-onderdelen (`now/Now*.tsx`) krijgen hun knoppen van BatchNow en hebben er zelf geen. Geen bovenschrift boven de kop (de balk toont de fase), behalve rood bij Afgekeurd. Knoppen zijn op een aanraakscherm 48 px (`pointer-coarse:h-12`). Na een fasewissel: de oude fase vervaagt (160 ms, inert), de nieuwe komt binnen, de stap licht op en een schermlezer hoort „Stap bereikt: …”; een melding met **Ongedaan maken** blijft 10 s staan. Er is **één meldingsplek per batch** (`now/moveToast.ts`): elke verplaatsing (vooruit, een stap terug, afkeuren, heropenen) vervangt de vorige melding, en Ongedaan maken doet alleen iets als de batch nog in de stap staat die de melding noemt; anders zegt hij *Al gewijzigd*. Na de wissel gaat de focus naar de nieuwe hoofdactie (of de kop van het Nu-paneel), niet als je in een venster of veld bezig bent. Vergrendeld: neutrale pil *Vergrendeld*, geen hoofdactie.
- **Telefoon** (< 768 px): het contextblok klapt in tot één rij met een samenvatting („Schema · volgende: dag 14”); open bij openstaande controles, altijd open bij het afvullen (de rijptijd hoort bij de beslissing).
- **Dossier** (`BatchRecord`): vaste volgorde *Wegen/Samenstelling · Ruiken · Etiket & kaart · Notities*, WAI-ARIA-tabs (één tabstop, pijltjes, Home/End), `?tab=` leest de server zodat er niets verspringt, panelen blijven gemount. Een paneel met „Niet bewaard” zet een rood bolletje op zijn tabblad, met dezelfde tekst voor schermlezers (elke `SaveIndicator` meldt zich via `SaveErrorContext`). Bewaren gaat overal automatisch met `SaveIndicator` en Opnieuw; geen losse Bewaar-knoppen.
- **Eén beoordelingspaneel** (`EvaluationDrawer`): elke ingang (Log smell, Evaluate, een rij in het schema, Beoordeling toevoegen) opent hetzelfde paneel, eerst kort (dag, drager, score, beschrijvers, één notitie), met *Meer details* voor de rest en een tijdmeting. De titel noemt de dag (*Ruiken · dag 7*); de dag staat als tekst met *Wijzigen* ernaast. Op een aanraakscherm zijn score (vijf vakken), chips, de keuze van de drager en de sluitknop 44–48 px, en gaat de focus niet naar een veld (geen toetsenbord dat opspringt). `#log-smell` in de link (dashboard, bord) opent het paneel op het ruikmoment. Het oordeel (*Houden / Aanpassen / Afkeuren*) is één waarde voor de hele batch: het Nu-paneel en de reviewkaart schrijven via dezelfde winkel (`reviewStore`). Ook notities (`notesStore`, met snelle notitie vanuit het Nu-paneel en de weegmodus) en de verpakking (`packStore`) hebben één winkel, zodat twee plekken elkaar nooit overschrijven.

### Verder werken met een gemengde batch (`batches/mix/`)

- **Toevoegen** (`AddPanel`): alcohol of een grondstof erbij in dezelfde batch. De regels komen in de batch zelf (`snapshot.adds`), de weegmodus toont alleen wat nieuw is en Annuleren zet de batch terug zoals hij was.
- **Splitsen** (`SplitBatch`): 2 tot 4 varianten, elk een eigen batch met `snapshot.base` (uit welke batch, hoeveel). Wat over is, komt altijd uit `loadParts`; reken het nergens zelf uit. Het weegblad (`rounds/SplitWeigh`) gaat per variant: eerst overgieten, dan wat nieuw is.
- **De volgorde is die van de parfumeur**: mengen, ruiken en bijsturen (zo vaak als nodig), verdelen, elke variant apart bijsturen, elke variant apart laten macereren. Geen stap vraagt een keuze die pas later komt: alcohol, flessen en een winnaar kunnen altijd later.
- **Ruik en stuur bij** (`batches/tune/TuneBox`) staat in het Nu-paneel zolang er iets bij kan, en in een paneel op het overzicht van varianten. Een wens wordt een voorstel in gram (`/api/lumen/tune`); *Gebruik dit* opent Toevoegen, ingevuld. De wens blijft bij de toevoeging staan (`snapshot.adds[].why`). De server laat weg wat niet van jou is, op is of boven een IFRA-limiet gaat. Een losse ruiknotitie is een beoordeling op minuut 0 en telt niet als oordeel over de gerijpte batch (`isFreshNote`).
- **Je varianten** (`rounds/VariantBoard`) is de plek na het verdelen: één kaart per variant met wat erin zit, wat je deed en waar ze staat. *Laat alle n macereren* is de hoofdactie; per kaart kan het apart (`MacerateDrawer`, eigen aantal dagen). Vergelijken op strips is een zijstap, en je keuze keurt de andere varianten niet af.
- **MixParts** zijn de gedeelde bouwstenen (alcoholkeuze, sterkte, weegregels, controlelijst) voor Batch maken, Toevoegen en Splitsen. Een vierde plek gebruikt ze ook.
- Bij *Batch maken* is *Zoals geschreven* de standaard: de grammen van de formule, zonder omrekenen. Alcohol is een aparte vraag.

### Weegmodus (`weigh/WeighMode.tsx`)

- Een paneel over het hele scherm (`Drawer size="full"`), het scherm blijft aan. Eén regel tegelijk: de naam, het doel in `text-display` (meer dan zes cijfers: `text-3xl`, vanaf een brede container weer groot), de marge en een tolerantiemeter. **Bevestigen is de ene `primary`** (64 px), Ongedaan maken en Overslaan staan er vast onder (48 px, 16 px ertussen) en zijn uitgeschakeld zolang er een vraag openstaat; alleen Bevestigen verandert van naam (*Houden +0,300 g*).
- Binnen de marge en tot drie keer de marge: meteen door; daarbuiten een vraag in het invoervak (geen venster). Status nooit alleen met kleur: icoon en tekst.
- **Telefoon** (aanraken én smaller dan 640 px, `data-layout="phone"`): alles past zonder scrollen, ook op 375×667. Van boven naar onder: de bovenbalk (*2/5 · B-001*), een dunne voortgangsbalk, het doel (`text-display-fit`, de vraag bij een grote afwijking komt op die plek), het veld met status, *Ongedaan maken | Overslaan* en de cijfertoetsen als rekenmachine (vier kolommen, ⌫ rechtsboven, **Bevestigen in de vierde kolom** over drie rijen). Onder 760 px hoogte zijn de toetsen 52 px en valt de tekststrook weg; onder 700 px ook de labels van de tolerantiemeter. Geen plakkende balk.
- Een open vraag blokkeert niets: een cijfer typen (toetsenbord of cijfertoetsen) of het veld aanpassen sluit de vraag en begint een nieuwe meting; *Houden* geldt alleen zolang het veld nog de gevraagde waarde toont. Iets dat geen getal is zegt *Geen getal* en kan niet bevestigd worden. Ongedaan maken noemt wat het terugdraait (*Iso E Super · 2,000 g* of *· overgeslagen*).
- Op een aanraakscherm eigen cijfertoetsen (64 px, geen schermtoetsenbord); met een toetsenbord: cijfers, Enter, ↑/↓, letters (`S U R L N A`) alleen met een leeg veld, `?` toont de sneltoetsen, Esc maakt eerst het veld leeg en sluit dan. Een weegschaal die snel typt wordt herkend; letters doen dan niets.
- **Meeschalen houdt de verhouding**: na *Rest meeschalen* komen de bijvullingen van de al gewogen regels als stap meteen na de huidige regel (*Bijvullen · Hedione*, het doel is wat erbij moet; cumulatief: *Giet tot* het totaal plus de bijvulling), elk met *Bijvullen overslaan*. *De batch wordt* telt de bijvullingen mee. Wat niet bijgevuld is, staat in het dossier als *niet bijgevuld* met het echte tekort, en de sterkte staat naast het plan (*17,5 % · gepland 18 %*, waarschuwingskleur boven 0,2 procentpunt). Het doel van de draagstof volgt na een herschaling de geplande sterkte.
- Tarra (per regel of cumulatief) kies je alleen in de bovenbalk (op een telefoon één chip *Tarra · Per regel* die wisselt), en ligt vast na de eerste regel. Bewaren staat altijd in woorden in de bovenbalk; wat nog niet bewaard is, wacht op dit apparaat.
- Beweging blokkeert nooit: een nieuwe regel komt in 120 ms binnen, het invoerveld is meteen leeg. Bij sluiten gaat de focus terug naar de hoofdactie van het Nu-paneel.

## Lumen en een lege formule

- **Lumen** staat op elke pagina als zwevende knop en krijgt mee wat er op die pagina staat (`lib/ai/pageSnapshot.ts`, als tekst) plus de gegevens erachter (`lib/ai/pageContext.ts`, op de server). Het venster zweeft, is in hoogte versleepbaar en staat nergens vast naast de inhoud. In een `Drawer` opent de knop in de kop hetzelfde gesprek over dat paneel.
- **Een lege formule** (`lab/LabStart`) toont twee wegen: geuren kiezen (de hoofdknop, zonder foto's), of Lumen een eerste versie laten maken (`lab/LumenStart`). Zolang dit scherm er staat, heeft de stappenbalk geen knop (`quietOn`). Kies je zelf iets terwijl Lumen bezig is, dan stopt Lumen. Geuren die je bij het idee koos en in huis hebt, staan meteen als regel klaar zonder gewicht.
- Een **tekstvak** waar meer dan één zin in past, is een `AutoTextarea` met `CONTROL`: het groeit mee.

## Eerste start, titels en lege schermen

- Een nieuw account ziet op het dashboard `FirstRunCard`: vijf stappen die zichzelf afvinken (`lib/firstRun.ts`). Alleen de stap van nu heeft uitleg en een knop. De kaart verdwijnt na vier batches of als alles gedaan is, en nooit bij een laadfout.
- Zonder batches tonen we geen cijfers of batchblokken. "Voorraad op peil" zeggen we pas als iemand voorraad bijhoudt.
- Elke pagina heeft een eigen titel in de taal van de gebruiker: `export const generateMetadata = titled('sleutel')` (`lib/site/meta.ts`). De layout zet er "· Scent Lab" achter.
- Teksten zijn voor klanten: geen servernamen, sleutels of "de beheerder". Wat niet werkt omdat het niet is ingesteld, tonen we niet.
- Inter staat in `public/fonts`; geen lettertypes van een andere server.

## Foto's bij grondstoffen

- `scentPhoto()` (`lib/materials/photos.ts`) kiest per stof waar ze naar ruikt: eerst op CAS, dan op het eerste herkenbare woord in de naam of geurbeschrijving. Niets herkenbaars of een oplosmiddel: geen foto, nooit een gok op familie.
- `ScentThumb` (36 px, `rounded-sm`) staat links van de naam in lijsten en keuzelijsten; zonder foto blijft er een grijs vakje zodat namen uitgelijnd blijven. `ScentPhotoCard` toont de grote foto op de pagina van de grondstof, met maker en licentie (verplicht bij CC BY).
- **Alle geuren als foto's** (`ScentGallery`, `/app/materials?view=photos`): in kleur wat je hebt, vaal wat nog kan. Groepen staan in `SCENT_GROUPS` (`lib/materials/gallery.ts`); een nieuw beeld hoort in precies één groep. Zoeken gaat ook over de groep en over bekende stoffen; plek en familie gelden ook voor wat je nog niet hebt (`galleryRows` in `lib/materials/known.ts`, apart omdat de catalogus groot is).
- **Toevoegen vanaf een foto** zoekt op CAS, nooit op het woord bij de foto. Lijkt een naam er alleen op, dan stelt `lookupMaterial` hem voor (`near`) en vult hij niets in.
- **Een idee beginnen** (`MotifPicker`): gekozen foto's worden geuren in de piramide, met je eigen grondstof als je er een hebt (`picksFor`).
- Nieuw beeld: `<key>.webp` (640 × 480) en `<key>-s.webp` (96 × 96) in `public/assets/scents`, een regel in `MOTIFS` en de bron in `photoCredits.json`. Alleen CC0, publiek domein of CC BY.

## The Lab en "Kies geuren"

- **Foto's horen bij het kiezen, nergens anders.** Ze staan klein (56 tot 64 px) en even groot naast de naam in *Kies geuren*. Nooit een foto als achtergrond of vulling van een balk, knop of paneel, nooit als versiering, en niet in The Lab, de bakjes of Inspiratie. Daar draagt de kleur van de laag de betekenis: een stip bij de titel en de balk zelf, geen gekleurde panelen.
- **Een verdunning** toont haar sterkte één keer: "Javanol 10%", niet "Javanol 10% in Ethanol (parfumalcohol)" (`shortScent`). De volle naam staat in de tooltip, het menu en de naam voor schermlezers.
- **De geuren staan meteen in beeld**: minstens vijf regels op 390 × 844 en vier op 1280 × 720. Daarom gebruikt dit tabblad `PageHeader compact`, staat de reis op één regel (op een telefoon alleen als er een knop bij hoort) en is de balk van het blad één rij; smal zitten versies en de rest achter één knop. *Batch maken* staat er één keer: in de kop, of onder 1024 px in de balk onderaan. Er zweeft niets over de regels: Lumen opent met de knop in de balk (`data-ask-lumen`), de ronde knop staat er alleen bij een lege formule. De hoofdknop is *Geuren toevoegen*.
- **Eén lijst geuren** voor Inspiratie en The Lab. `LabEditor` is de bron en deelt zijn stand via `ScentChoiceProvider`; Inspiratie laat dezelfde acties daar uitvoeren, dus Ongedaan maken werkt overal. Wat je hebt is een regel in de versie, wat je nog niet hebt is een wens bij het idee (`lib/formulas/scentChoice.ts`).
- **Kies geuren** (`lab/ChooseScents`) is de enige plek om te kiezen: bovenaan je geuren met een kleine foto links en de naam ernaast, onderaan de bakjes Top, Hart en Basis met naamlabels (`lab/ScentChip`). Een klik zet een geur in zijn gewone laag, slepen of de toetsen 1, 2 en 3 in een laag naar keuze. Wat er net gebeurde staat op de vaste regel boven de bakjes, nooit als melding over de geuren. Vervangen gebruikt hetzelfde venster, zonder bakjes.
- **Alles wat slepen kan, kan ook met een klik en met het toetsenbord.** Slepen loopt via `useScentDrag` (`data-drag`, `data-zone`); op een aanraakscherm eerst even vasthouden, zodat scrollen blijft werken.
- **Een regel** (`lab/LabRow`): naam, balk, grammen, zonder foto. De balk is dun, in de kleur van de laag, met een ronde greep; hij begint bij nul en is evenredig met de grammen; een rood streepje is de IFRA-limiet. De schaal staat stil zolang je sleept. Al het andere zit achter het pijltje. De indeling volgt de breedte van het blad (`@container`), niet die van het scherm.
- **Laag en vervliegen zijn twee dingen.** De gekozen laag hoort bij de versie (`formula_items.layer`, leeg = die van de grondstof) en telt voor de piramide. Hoe lang een geur blijft, komt altijd van de grondstof zelf.
- **Het hele parfum** (`lab/LabWhole`): de piramide op echte aandelen en vier controles. Op een telefoon is het een vaste balk (`data-lab-bar`; zwevende knoppen en meldingen blijven erboven via `--lab-bar`). De richtlijn per laag (`LAYER_TARGET`: top 15 tot 30 %, hart 30 tot 45 %, basis 30 tot 55 %) is een vuistregel zonder bron: nooit rood.
- **IFRA in woorden**: "binnen de IFRA-limieten", nooit "veilig". Onbekend is nooit goed (`safetyOf`).
- **Bewaren** gaat vanzelf. Mislukt het, dan blijft dat in beeld met *Probeer opnieuw*, in The Lab en bij Inspiratie. Een vaste versie toont alles, met één weg verder: *Ga verder in een nieuwe versie*.

## Primitieven (`src/components/ui.tsx`)

Herbruikbare bouwstenen in plaats van herhaalde classreeksen:

- **Button / ButtonLink** — varianten `primary`, `secondary`, `quiet`, `danger`; maten `md` (36 px) en `sm` (28 px); bezig-staat via `aria-busy`.
- **Field** — label, hulptekst, foutmelding en een optionele actie naast het label.
- **Input / Select / Textarea** — één veldstijl met focusring en `aria-invalid`-staat.
- **Spinner / Skeleton / LoadingPage / ErrorState / NavProgress** — laden, fouten en navigatievoortgang.
- **Card / PageHeader / Pill / Status / Notice / Empty / ErrorSummary** — vaste kaders voor de pagina-opbouw.
- **Stepper / Drawer / DrawerActions / Actions / confirmAction** — stappen, panelen, formulierknoppen en bevestigingen.
- **Segmented / Check / chipClass** — kleine keuzes (tabbladen, vinkjes, chips). `Segmented touch` maakt de knoppen 44 px op een aanraakscherm.
- **Tabel- en lijstconstanten** — `table`, `th`, `td`, `listCard`, `listRow`, `toolbar`, `tabBar`, `segBar`.

## Componenten en toestanden

- **Knop**: primair (accent), secundair (grijze vulling, geen rand), stil, klein, gevaar (rood getint). Toestanden: hover, ingedrukt, focus, uitgeschakeld, bezig.
- **Veld**: label boven, grijze invulling, blauwe focusring, rode ring bij een fout, foutmelding en hulptekst.
- **Segment**, **lijst met rijen**, **menu met gekleurde icoontjes**, **melding met ongedaan maken**, **laadskelet**, **lege toestand**.
- Lab-specifiek: **fles**, **beaker**, **werkblad**, **hoeveelheidsbalk**, **piramide**, **Lumen-balk** (zie `src/components/`).

## Toegankelijkheid

Zichtbare focus, contrast minstens 4,5 op tekst, kleur is nooit het enige signaal, werkt vanaf 375 px breed. Printstijlen staan als `print:`-utilities op de etiket- en werkbladschermen.
