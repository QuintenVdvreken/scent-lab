# Ontwerpsysteem

Richting: Apple-achtig. Systeemlettertype (SF Pro op Apple-apparaten, Inter als terugval), compacte maten, matglas (blur) over een zachte kleurachtergrond, afgeronde vlakken en een blauw accent. Meer kleur komt uit de achtergrond, de gekleurde menu-icoontjes en de flesjes en vloeistoffen. Eén opvallend element: de beaker met vloeistof die soepel groeit.

## Tokens (`src/app/globals.css`)
| Rol | Licht | Donker |
|---|---|---|
| Achtergrond | #F5F5F7 met kleurige gloed (blauw, paars, oranje) | #0A0A0C met gloed |
| Vlak (glas) | wit 72% met blur | #2C2C2E 66% met blur |
| Inkt / secundair | #1D1D1F / #6E6E73 | #F5F5F7 / #A1A1A6 |
| Accent | #0071E3 (tekst #0066CC) | #0A84FF (tekst #4DA3FF) |
| Invulling (velden, segment) | grijs 12% | grijs 24% |
| Fout / goed | #D70015 / #248A3D | #FF6961 / #30D158 |

Basisgrootte 14 px. Radius 8 (bediening), 12 (lijsten en vlakken), 18 (werkbank). Beweging: 140 ms (reactie), 300 ms (verandering), 700 ms (vloeistof), veercurve `cubic-bezier(.32,.72,0,1)`. Alles valt weg bij `prefers-reduced-motion`. Op aanraakschermen worden knoppen 44 px hoog.

## Componenten en toestanden
- **Knop**: primair (blauw), standaard (blauw getint), stil, klein, gevaar (rood getint). Toestanden: hover, ingedrukt (schaalt licht), focus, uitgeschakeld, bezig.
- **Veld**: label boven, grijze invulling, blauwe focusring, rode ring bij een fout, foutmelding en hulptekst gekoppeld met `aria-describedby`. Controle bij verlaten van het veld. Foutsamenvatting met links.
- **Segment**, **Lijst met rijen**, **Menu met gekleurde icoontjes**, **Melding met ongedaan maken**, **Laadskelet**, **Lege toestand**.
- Lab-specifiek: **Fles**, **Beaker**, **Werkblad**, **Nootpiramide**, **Meter**, **JARVIS-balk** (zie `src/components/`).

## Toegankelijkheid
Zichtbare focus, contrast minstens 4,5 op tekst, kleur is nooit het enige signaal, werkt vanaf 375 px breed.
