# Ontwerpsysteem

Richting: een lichte, koele laboratoriumwerkbank. De vloeistoffen zijn de enige verzadigde kleuren, amber is het accent omdat het de kleur van parfum is. Eén opvallend element: de beaker met vloeistof die soepel groeit. De rest blijft rustig.

## Tokens (`src/app/globals.css`)
| Rol | Licht | Donker |
|---|---|---|
| Werkbank (pagina) | #E8EDEF | #0E181E |
| Papier (vlak) | #FAFBFB | #15252D |
| Inkt | #16232B | #E7EEF1 |
| Leisteen (secundaire tekst) | #566972 | #9BB0B9 |
| Lijn | #CBD6DB | #2B404B |
| Amber (vulling) / amber-inkt (tekst) | #E3993A / #8A5110 | #F0B25C |
| Fout / goed | #B3261E / #1E7B4B | #FF9A8D / #6FD79A |

Lettertypen: Bricolage Grotesque (koppen) en Instrument Sans (tekst). Ruimte: 4, 8, 12, 16, 24, 32, 48, 72 px. Radius: 6 (bediening), 12 (vlakken), 24 (werkbank). Beweging: 120 ms (reactie), 240 ms (verandering), 700 ms (vloeistof). Alles valt weg bij `prefers-reduced-motion`.

## Componenten en toestanden
- **Knop** (`.btn`): primair, standaard, stil, klein, gevaar. Toestanden: hover, ingedrukt, focus, uitgeschakeld, bezig (`aria-busy`). Verzenden blijft actief; fouten verschijnen bij het veld.
- **Veld**: label boven, hulptekst, foutmelding met `aria-describedby`, `aria-invalid`. Controle bij verlaten van het veld en bij verzenden. Foutsamenvatting met links bovenaan.
- **Segment** (`.seg`): wissel tussen twee weergaven, `aria-pressed`.
- **Fles** (`.bt`), **Beaker**, **Werkblad**, **Nootpiramide**, **Meter**: lab-specifiek, zie `src/components/`.
- **Melding** (`.toast`): bevestigt wat er gebeurde, met "Ongedaan maken" waar dat kan. Verwijderen vraagt geen bevestiging maar is terug te draaien.
- **Leeg** (`.empty`), **laden** (`.skel`): elke lijst heeft een lege en een laadtoestand.

## Toegankelijkheid
Zichtbare focus, contrast minstens 4,5 op tekst, vaste hoogte 44 px op bediening, werkt tot 200% zoom en vanaf 375 px breed. Kleur is nooit het enige signaal (noten tonen ook de naam van het parfum).
