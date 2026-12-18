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
| Fout / goed / waarschuwing | `text-danger` / `text-success` / `text-warn-ink` | | |
| Nootlagen | `text-tier-top/heart/base` | | |

**Typeschaal** (de enige tekstmaten): `text-2xs` 11, `text-xs` 12, `text-sm` 13, `text-base` 14 (lopende tekst), `text-md` 15, `text-lg` 17, `text-xl` 22, `text-2xl` 28 (paginatitel, bold, `text-wrap: balance`). Geen `text-[..px]` in app-schermen (de landingspagina en printschermen uitgezonderd). Alleen in de weegmodus komen er twee stappen bij: `text-3xl` 40 (het ingevoerde gewicht, of een doel van meer dan zes cijfers) en `text-display` (`clamp(4rem, min(15vh, 20vw), 9rem)`, het doel in grote cijfers).

**Hoeken, concentrisch** (binnenhoek = buitenhoek min binnenmarge): `rounded-inner` (control − 2 px, gekozen segment), `rounded-sm` 7, `rounded-control` 10 (knoppen, velden), `rounded-card` 14, `rounded-shell` 20, `rounded-full` voor chips, statuslabels en avatars.

**Vlakken**: `card` is het vlak van de inhoud: geen rand, licht een zachte schaduw, donker alleen kleurverschil. Een `card` in een `card` wordt vanzelf een grijze vulling. Klikbare kaarten (`a`/`button` met `card`, of `card-press`) tillen bij hover op en krimpen bij indrukken. `glass` / `glass-thick` zijn voor de zwevende laag (menu's, panelen, meldingen, dock).

**Beweging**: twee veren, `--spring-snappy` (verschijnen, indrukken, ~300 ms) en `--spring-smooth` (schuiven, licht natrillen, ~550 ms), ook als Tailwind `ease-snappy` / `ease-smooth`. In Motion dezelfde veren via `SPRING_SNAPPY` / `SPRING_SMOOTH` (`src/components/ui/motion.ts`). `press` geeft elk klikbaar element het drukgevoel. Alleen `transform` en `opacity` animeren. Bij `prefers-reduced-motion` valt alles weg (CSS en Motion via `MotionProvider`).

## Laden

- Elke route onder `/app` heeft een `loading.tsx` met `LoadingPage kind=…`: `dashboard`, `list`, `table`, `grid`, `board`, `detail`, `form`, `settings`, `workspace`. Bouwstenen in `src/components/ui/Skeleton.tsx` (`Bone`, `SkeletonHeader`, `SkeletonList`, …) gebruiken dezelfde kaart en maten als het echte scherm.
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

## Primitieven (`src/components/ui.tsx`)

Herbruikbare bouwstenen in plaats van herhaalde classreeksen:

- **Button / ButtonLink** — varianten `primary`, `secondary`, `quiet`, `danger`; maten `md` (36 px) en `sm` (28 px); bezig-staat via `aria-busy`.
- **Field** — label, hulptekst, foutmelding en een optionele actie naast het label.
- **Input / Select / Textarea** — één veldstijl met focusring en `aria-invalid`-staat.
- **Spinner / Skeleton / LoadingPage / ErrorState / NavProgress** — laden, fouten en navigatievoortgang.
- **Card / PageHeader / Pill / Status / Notice / Empty / ErrorSummary** — vaste kaders voor de pagina-opbouw.
- **Stepper / Drawer / DrawerActions / Actions / confirmAction** — stappen, panelen, formulierknoppen en bevestigingen.
- **Segmented / Check / chipClass** — kleine keuzes (tabbladen, vinkjes, chips).
- **Tabel- en lijstconstanten** — `table`, `th`, `td`, `listCard`, `listRow`, `toolbar`, `tabBar`, `segBar`.

## Componenten en toestanden

- **Knop**: primair (accent), secundair (grijze vulling, geen rand), stil, klein, gevaar (rood getint). Toestanden: hover, ingedrukt, focus, uitgeschakeld, bezig.
- **Veld**: label boven, grijze invulling, blauwe focusring, rode ring bij een fout, foutmelding en hulptekst.
- **Segment**, **lijst met rijen**, **menu met gekleurde icoontjes**, **melding met ongedaan maken**, **laadskelet**, **lege toestand**.
- Lab-specifiek: **fles**, **beaker**, **werkblad**, **nootpiramide**, **meter**, **Lumen-balk** (zie `src/components/`).

## Toegankelijkheid

Zichtbare focus, contrast minstens 4,5 op tekst, kleur is nooit het enige signaal, werkt vanaf 375 px breed. Printstijlen staan als `print:`-utilities op de etiket- en werkbladschermen.
