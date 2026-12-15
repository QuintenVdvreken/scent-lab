# Ontwerpsysteem

Richting: een rustig werkschrift voor het parfumlab. Warme, papierachtige neutrale basis zonder decoratieve gloed, systeemlettertype (SF Pro, Inter als terugval), compacte maten en één accentkleur die de gebruiker kiest. Kleur komt uit de inhoud: flesjes, nootlagen, statusbolletjes. Elk scherm heeft hoogstens één hoofdactie.

Engels is de hoofdtaal, Nederlands is de tweede taal (cookie `locale`, standaard `en`).

## Tokens (`src/app/globals.css`)

Licht/donker schakelt via `data-theme` op `<html>`; `dark:` volgt hetzelfde attribuut.

| Rol | Utility | Licht | Donker |
|---|---|---|---|
| Achtergrond | `bg-app` | #F6F5F3 | #121110 |
| Vlak | `bg-solid` / `bg-surface` | #FFF | #1D1C1A |
| Inkt / secundair | `text-ink` / `text-muted` | #1C1B19 / #6B6862 | #F2F1EE / #A39F98 |
| Accent | `bg-accent` / `text-accent-ink` | #2F5BEA / #2449C7 | #6F8FFF / #9DB2FF |
| Invulling (velden, segmenten) | `bg-fill` | warm grijs 5,5% | 7% |
| Lijn | `border-line` | warm grijs 11% | 10% |
| Fout / goed / waarschuwing | `text-danger` / `text-success` / `text-warn-ink` | | |
| Nootlagen | `text-tier-top/heart/base` | | |

**Typeschaal** (de enige tekstmaten): `text-2xs` 11, `text-xs` 12, `text-sm` 13, `text-base` 14 (lopende tekst), `text-md` 15, `text-lg` 17, `text-xl` 22, `text-2xl` 28 (paginatitel). Geen `text-[..px]` in app-schermen.

**Hoeken**: `rounded-sm` 6 (segmenten, kleine vlakjes), `rounded-control` 8 (knoppen, velden), `rounded-card` 12 (kaarten), `rounded-shell` 18 (panelen, vensters), `rounded-full` alleen voor chips, statuslabels en avatars.

Maat: `--spacing: 4px`, schaduw `shadow-soft` en `shadow-lift`, beweging 150–300 ms met `cubic-bezier(.32,.72,0,1)`; valt weg bij `prefers-reduced-motion`.

## Stijl: Klassiek of Liquid glass

In Instellingen > Weergave kiest elke gebruiker een stijl (`prefs.look`, cookie `look`, `data-look` op `<html>`). Liquid glass verandert alleen tokens in `globals.css`: vlakken (`bg-solid`, `bg-surface`) worden doorschijnend met vervaging en een lichte bovenrand, de achtergrond krijgt een trage gloed in de accentkleur, hoeken worden ronder (control 10, card 16, shell 24) en accentvlakken krijgen glans. Regels, typeschaal en componenten blijven dezelfde. Bij `prefers-reduced-transparency` worden vlakken weer dekkend.

Beweging: het gekozen segment (`Segmented`) en de tabstreep (`RouteTabs`) glijden mee via `Glide` (Animate UI Highlight op Motion). Panelen gebruiken de Animate UI-drawer.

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
- **Card / PageHeader / Pill / Status / Notice / Empty / ErrorSummary** — vaste kaders voor de pagina-opbouw.
- **Stepper / Drawer / DrawerActions / Actions / confirmAction** — stappen, panelen, formulierknoppen en bevestigingen.
- **Segmented / Check / chipClass** — kleine keuzes (tabbladen, vinkjes, chips).
- **Tabel- en lijstconstanten** — `table`, `th`, `td`, `listCard`, `listRow`, `toolbar`, `tabBar`, `segBar`.

## Componenten en toestanden

- **Knop**: primair (accent), secundair (wit met lijn), stil, klein, gevaar (rood getint). Toestanden: hover, ingedrukt, focus, uitgeschakeld, bezig.
- **Veld**: label boven, grijze invulling, blauwe focusring, rode ring bij een fout, foutmelding en hulptekst.
- **Segment**, **lijst met rijen**, **menu met gekleurde icoontjes**, **melding met ongedaan maken**, **laadskelet**, **lege toestand**.
- Lab-specifiek: **fles**, **beaker**, **werkblad**, **nootpiramide**, **meter**, **Lumen-balk** (zie `src/components/`).

## Toegankelijkheid

Zichtbare focus, contrast minstens 4,5 op tekst, kleur is nooit het enige signaal, werkt vanaf 375 px breed. Printstijlen staan als `print:`-utilities op de etiket- en werkbladschermen.
