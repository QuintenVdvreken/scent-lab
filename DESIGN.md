# Ontwerpsysteem

Richting: Apple-achtig. Systeemlettertype (SF Pro op Apple-apparaten, Inter als terugval), compacte maten, matglas (blur) over een zachte kleurachtergrond, afgeronde vlakken en een blauw accent. Meer kleur komt uit de achtergrond, de gekleurde menu-icoontjes en de flesjes en vloeistoffen. Eén opvallend element: de beaker met vloeistof die soepel groeit.

De hele interface is opgebouwd met Tailwind CSS. Er zijn geen losse component-classes meer: alle opmaak staat als utility op de component, met één tokenlaag als bron van waarheid.

## Tokens (`src/app/globals.css`)

Licht/donker schakelt via `data-theme` op `<html>`; dezelfde utilities volgen automatisch het actieve thema.

| Rol | Utility | Licht | Donker |
|---|---|---|---|
| Achtergrond | `bg-app` | #F5F5F7 met kleurige gloed | #0A0A0C met gloed |
| Vlak (glas) | `bg-surface` | wit 72% met blur | #2C2C2E 66% met blur |
| Vlak (dekkend) | `bg-solid` | #FFF | #2C2C2E |
| Inkt / secundair | `text-ink` / `text-muted` | #1D1D1F / #6E6E73 | #F5F5F7 / #A1A1A6 |
| Accent | `bg-accent` / `text-accent-ink` | #0071E3 / #0066CC | #0A84FF / #4DA3FF |
| Getint vlak | `bg-tint` | blauw 10% | blauw 18% |
| Invulling (velden) | `bg-fill` | grijs 12% | grijs 24% |
| Lijn | `border-line` | grijs 14% | grijs 28% |
| Fout / goed | `text-danger` / `text-success` | #D70015 / #248A3D | #FF6961 / #30D158 |
| Waarschuwing | `text-warn-ink` / `bg-warn` | #B25E00 / #FF9F0A | #FFB340 |

Maat: `--spacing: 4px` (dus `p-3` = 12 px), radius `rounded-control` (8), `rounded-card` (12), `rounded-shell` (18), schaduw `shadow-soft` en `shadow-lift`, beweging `duration-150/300` met `cubic-bezier(.32,.72,0,1)`. Beweging valt weg bij `prefers-reduced-motion`.

## Primitieven (`src/components/ui.tsx`)

Herbruikbare bouwstenen in plaats van herhaalde classreeksen:

- **Button / ButtonLink** — varianten `primary`, `tinted`, `quiet`, `danger`, `outline`; maten `md` en `sm`; bezig-staat via `aria-busy`.
- **Field** — label, hulptekst, foutmelding en een optionele actie naast het label.
- **Input / Select / Textarea** — één veldstijl met focusring en `aria-invalid`-staat.
- **Card / PageHeader / Pill / Notice / Empty / ErrorSummary** — vaste kaders voor de pagina-opbouw.
- **Segmented / Check / chipClass** — kleine keuzes (tabbladen, vinkjes, chips).
- **Tabel- en lijstconstanten** — `table`, `th`, `td`, `listCard`, `listRow`, `toolbar`, `tabBar`.

## Componenten en toestanden

- **Knop**: primair (blauw), standaard (blauw getint), stil, klein, gevaar (rood getint). Toestanden: hover, ingedrukt, focus, uitgeschakeld, bezig.
- **Veld**: label boven, grijze invulling, blauwe focusring, rode ring bij een fout, foutmelding en hulptekst.
- **Segment**, **lijst met rijen**, **menu met gekleurde icoontjes**, **melding met ongedaan maken**, **laadskelet**, **lege toestand**.
- Lab-specifiek: **fles**, **beaker**, **werkblad**, **nootpiramide**, **meter**, **JARVIS-balk** (zie `src/components/`).

## Toegankelijkheid

Zichtbare focus, contrast minstens 4,5 op tekst, kleur is nooit het enige signaal, werkt vanaf 375 px breed. Printstijlen staan als `print:`-utilities op de etiket- en werkbladschermen.
