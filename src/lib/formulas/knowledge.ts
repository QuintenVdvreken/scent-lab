import { pureGrams, round } from '@/lib/formulas/calc';
import { STRENGTH_FACTOR, type Line } from '@/lib/formulas/atelier';
import { scentKey, scentLabel } from '@/lib/materials/families';
import type { Mat, Tier } from '@/lib/types/materials';

export type DosageRole = 'backbone' | 'heart' | 'modifier' | 'accent' | 'trace';

export interface KnowledgeEntry {
  cas: string;
  aliases?: string[];
  role: DosageRole;
  /** Typisch gebruikspercentage binnen het pure geurconcentraat (niet inclusief alcohol). */
  typicalPct: [number, number];
  /** CAS-nummers van klassieke partners. */
  pairsWith: string[];
  /** Korte parfümeurstip. */
  tipNl: string;
  tipEn: string;
}

/**
 * Praktische parfumerie-referentie (typische concentraties in puur concentraat, rol en klassieke combinaties).
 * Gebruikt voor live doseringshints, pairing-suggesties en grounding van JARVIS.
 */
export const PERFUMERY_KNOWLEDGE: KnowledgeEntry[] = [
  // Houtig & Modern ruggengraat
  { cas: '54464-57-2', aliases: ['iso e super', 'timbersilk', 'amberonne'], role: 'backbone', typicalPct: [5, 30], pairsWith: ['24851-98-7', '8007-75-8', '6790-58-5', '1222-05-5', '32388-55-9', '33704-61-9'], tipNl: 'Fluweelzacht cederhout dat diffusie vergroot en top met basis verbindt.', tipEn: 'Velvety cedarwood that boosts diffusion and bridges top to base.' },
  { cas: '32388-55-9', aliases: ['vertofix', 'acetyl cedrene'], role: 'backbone', typicalPct: [2, 15], pairsWith: ['54464-57-2', '8014-09-3', '8000-27-9', '1222-05-5', '127-51-5'], tipNl: 'Warm cederhout-amber hart; geeft body aan houtige en chypre-bases.', tipEn: 'Warm cedar-amber core; adds body to woody and chypre bases.' },
  { cas: '33704-61-9', aliases: ['cashmeran'], role: 'modifier', typicalPct: [0.5, 5], pairsWith: ['54464-57-2', '6790-58-5', '121-33-5', '1222-05-5', '8000-28-0'], tipNl: 'Zacht muskusachtig kasjmierhout; rondt scherpe randen af.', tipEn: 'Soft musky cashmere wood; rounds off sharp edges.' },
  { cas: '8000-27-9', aliases: ['cederhout virginia', 'cedarwood virginia'], role: 'backbone', typicalPct: [1, 12], pairsWith: ['8007-75-8', '8016-96-4', '8014-09-3', '54464-57-2'], tipNl: 'Droog potlood-ceder; ankert citrus en kruiden stevig.', tipEn: 'Dry pencil-shaving cedar; anchors citrus and spices.' },
  { cas: '8023-85-6', aliases: ['cederhout atlas', 'atlas cedar'], role: 'backbone', typicalPct: [1, 10], pairsWith: ['8007-75-8', '9000-72-0', '8016-26-0', '8014-09-3'], tipNl: 'Zoeter, harsachtig cederhout; prachtig met amber en benzoë.', tipEn: 'Sweeter, resinous cedarwood; pairs well with amber and benzoin.' },
  { cas: '8016-96-4', aliases: ['vetiver'], role: 'heart', typicalPct: [1, 12], pairsWith: ['8007-75-8', '8016-20-4', '54464-57-2', '8000-27-9', '115-95-7'], tipNl: 'Aards, rokerig en groen; geeft diepte aan frisse citrus en fougères.', tipEn: 'Earthy, smoky and green; lends depth to fresh citrus and fougeres.' },
  { cas: '8014-09-3', aliases: ['patchouli'], role: 'backbone', typicalPct: [0.5, 10], pairsWith: ['8007-75-8', '121-33-5', '8016-26-0', '106-22-9', '4940-11-8'], tipNl: 'Klassieke chypre- en amberpijler; al vanaf 1% sterk aanwezig.', tipEn: 'Classic chypre and amber pillar; assertive from 1% upward.' },
  { cas: '65113-99-7', aliases: ['sandalore'], role: 'backbone', typicalPct: [1, 10], pairsWith: ['54464-57-2', '121-33-5', '1222-05-5', '106-22-9', '67801-20-1'], tipNl: 'Zacht melkachtig sandelhout; geeft romigheid en substantiviteit.', tipEn: 'Soft milky sandalwood; adds creaminess and longevity.' },
  { cas: '67801-20-1', aliases: ['ebanol'], role: 'modifier', typicalPct: [0.2, 3], pairsWith: ['65113-99-7', '54464-57-2', '1222-05-5', '121-33-5'], tipNl: 'Krachtig sandelhout; goed te stapelen met Sandalore of Bacdanol.', tipEn: 'Potent sandalwood; layers seamlessly with Sandalore or Bacdanol.' },
  { cas: '28219-61-6', aliases: ['bacdanol', 'polysantol'], role: 'modifier', typicalPct: [0.3, 4], pairsWith: ['65113-99-7', '54464-57-2', '24851-98-7', '106-22-9'], tipNl: 'Helder sandelhout met bloemige lift.', tipEn: 'Bright sandalwood with floral lift.' },
  { cas: '198404-98-7', aliases: ['javanol'], role: 'accent', typicalPct: [0.05, 1], pairsWith: ['65113-99-7', '8016-20-4', '54464-57-2', '6790-58-5'], tipNl: 'Extreem krachtig romig sandelhout; begin bij voorkeur op 0,1%.', tipEn: 'Extremely potent creamy sandalwood; start around 0.1%.' },
  { cas: '70788-30-6', aliases: ['norlimbanol', 'timberol'], role: 'accent', typicalPct: [0.05, 1.2], pairsWith: ['54464-57-2', '6790-58-5', '8016-96-4', '8014-09-3'], tipNl: 'Superdroog amberhout; geeft direct projectie maar overheerst snel.', tipEn: 'Ultra-dry amberwood; boosts projection fast but dominates easily.' },
  { cas: '36306-87-3', aliases: ['kephalis'], role: 'heart', typicalPct: [1, 8], pairsWith: ['54464-57-2', '91-64-5', '8000-28-0', '121-33-5'], tipNl: 'Warm houtig-tabak; ideaal in moderne fougère en amber.', tipEn: 'Warm woody-tobacco; great in modern fougere and amber.' },
  { cas: '11031-45-1', aliases: ['santalol', 'sandelhout', 'sandalwood'], role: 'backbone', typicalPct: [1, 10], pairsWith: ['65113-99-7', '8007-75-8', '9000-72-0', '106-22-9'], tipNl: 'Rijk natuurlijk sandelhout; fixeert zachte bloemen en harsen.', tipEn: 'Rich natural sandalwood; fixes soft florals and resins.' },

  // Amber & Harsen
  { cas: '6790-58-5', aliases: ['ambroxan', 'ambrox', 'ambrofix'], role: 'backbone', typicalPct: [0.5, 10], pairsWith: ['54464-57-2', '24851-98-7', '8007-75-8', '1222-05-5', '18479-58-8'], tipNl: 'Geeft minerale uitstraling, warmte en langere huidprojectie.', tipEn: 'Adds mineral radiance, warmth, and long skin projection.' },
  { cas: '3738-00-9', aliases: ['cetalox'], role: 'backbone', typicalPct: [0.3, 6], pairsWith: ['54464-57-2', '24851-98-7', '8007-75-8', '111879-80-2'], tipNl: 'Schoner, iets droger alternatief voor Ambroxan.', tipEn: 'Cleaner, slightly drier sibling to Ambroxan.' },
  { cas: '211299-54-6', aliases: ['ambrocenide'], role: 'trace', typicalPct: [0.01, 0.3], pairsWith: ['54464-57-2', '6790-58-5', '8016-36-2', '8014-09-3'], tipNl: 'Ultra-krachtig amberhout; vrijwel altijd verdund (1% of 10%) doseren.', tipEn: 'Ultra-potent amberwood; almost always dose diluted (1% or 10%).' },
  { cas: '8016-26-0', aliases: ['labdanum', 'cistus'], role: 'heart', typicalPct: [0.5, 8], pairsWith: ['9000-72-0', '121-33-5', '8014-09-3', '8007-75-8'], tipNl: 'De kern van elk klassiek amberakkoord samen met benzoë en vanilline.', tipEn: 'Core of every classic amber accord alongside benzoin and vanillin.' },
  { cas: '9000-72-0', aliases: ['benzoe siam', 'benzoin siam', 'benzoin'], role: 'backbone', typicalPct: [1, 10], pairsWith: ['8016-26-0', '121-33-5', '91-64-5', '8007-75-8', '8014-09-3'], tipNl: 'Balsemiek, warm vanille-hars; fantastische fixateur in amber en gourmand.', tipEn: 'Balsamic, warm vanilla resin; great fixative in amber and gourmand.' },
  { cas: '8016-36-2', aliases: ['olibanum', 'wierook', 'frankincense'], role: 'modifier', typicalPct: [0.5, 6], pairsWith: ['8007-75-8', '8000-27-9', '8016-26-0', '54464-57-2', '8006-82-4'], tipNl: 'Fris-harsige wierook die zowel in opening als basis lichtheid brengt.', tipEn: 'Fresh-resinous incense adding brightness to both opening and base.' },
  { cas: '8023-89-0', aliases: ['elemi'], role: 'modifier', typicalPct: [0.3, 4], pairsWith: ['8016-36-2', '8007-75-8', '8008-56-8', '8006-82-4'], tipNl: 'Citroenachtig, peperig hars; brug tussen citrus-top en wierook-basis.', tipEn: 'Lemony, peppery resin; bridges citrus tops into incense bases.' },
  { cas: '8016-37-3', aliases: ['myrrh', 'mirre'], role: 'modifier', typicalPct: [0.2, 4], pairsWith: ['8016-36-2', '9000-72-0', '8016-26-0', '121-33-5'], tipNl: 'Bitterzoet dropachtig hars; verdiept wierook en amber.', tipEn: 'Bittersweet licorice resin; deepens incense and amber.' },

  // Muskussen
  { cas: '1222-05-5', aliases: ['galaxolide', 'hhcb'], role: 'backbone', typicalPct: [3, 22], pairsWith: ['54464-57-2', '24851-98-7', '127-51-5', '106-02-5', '111879-80-2'], tipNl: 'Schone, zachte basis-muskus; draagt bloemen en fruit urenlang.', tipEn: 'Clean, plush base musk; carries florals and fruits for hours.' },
  { cas: '105-95-3', aliases: ['ethylene brassylate', 'ethyleenbrassylaat', 'musk t'], role: 'backbone', typicalPct: [2, 15], pairsWith: ['1222-05-5', '121-33-5', '91-64-5', '106-02-5'], tipNl: 'Zoet-poederige macrocyclische muskus; versterkt vanille en bloemen.', tipEn: 'Sweet-powdery macrocyclic musk; boosts vanilla and florals.' },
  { cas: '111879-80-2', aliases: ['habanolide', 'globalide'], role: 'backbone', typicalPct: [1, 10], pairsWith: ['1222-05-5', '24851-98-7', '6790-58-5', '106-22-9'], tipNl: 'Zilverachtige, licht fruitige muskus met moderne uitstraling.', tipEn: 'Silvery, slightly fruity musk with modern radiance.' },
  { cas: '106-02-5', aliases: ['exaltolide'], role: 'backbone', typicalPct: [1, 8], pairsWith: ['1222-05-5', '28645-51-4', '121-33-5', '120-57-0'], tipNl: 'Fijne huidmuskus; geeft een warm, natuurlijk vel-effect.', tipEn: 'Fine skin musk; delivers a warm, natural second-skin feel.' },
  { cas: '28645-51-4', aliases: ['ambrettolide'], role: 'modifier', typicalPct: [0.3, 4], pairsWith: ['106-02-5', '1222-05-5', '24851-98-7', '127-51-5'], tipNl: 'Plantaardige, peerachtige muskus; geeft fluweel en luxe diffusie.', tipEn: 'Botanical, pear-like musk; adds velvet lift and luxury diffusion.' },
  { cas: '82356-51-2', aliases: ['muscenone'], role: 'accent', typicalPct: [0.1, 2], pairsWith: ['1222-05-5', '106-02-5', '6790-58-5'], tipNl: 'Krachtige muskus-booster die al in lage dosis volume geeft.', tipEn: 'Potent musk booster adding lift even at low doses.' },
  { cas: '141773-73-1', aliases: ['helvetolide'], role: 'modifier', typicalPct: [0.5, 6], pairsWith: ['111879-80-2', '8007-75-8', '24851-98-7'], tipNl: 'Frisse topnoot-muskus met peerfacetten; ruikt al vroeg in de opening.', tipEn: 'Fresh top-note musk with pear facets; perceptible early on.' },

  // Zoet, Gourmand & Poederig
  { cas: '121-33-5', aliases: ['vanillin', 'vanilline'], role: 'modifier', typicalPct: [0.2, 4], pairsWith: ['9000-72-0', '8016-26-0', '91-64-5', '4940-11-8', '8014-09-3'], tipNl: 'Warm en rond; boven 3% verkleurt de vloeistof vaak amber/bruin.', tipEn: 'Warm and enveloping; above 3% the juice often discolors amber/brown.' },
  { cas: '121-32-4', aliases: ['ethyl vanillin', 'ethylvanilline'], role: 'accent', typicalPct: [0.05, 1.5], pairsWith: ['121-33-5', '9000-72-0', '91-64-5', '4940-11-8'], tipNl: '3× krachtiger dan vanilline; geeft rijke chocolade-vanille warmte.', tipEn: '3x stronger than vanillin; rich chocolate-vanilla warmth.' },
  { cas: '4940-11-8', aliases: ['ethyl maltol', 'ethylmaltol'], role: 'accent', typicalPct: [0.05, 1.5], pairsWith: ['121-33-5', '8014-09-3', '6790-58-5', '104-67-6'], tipNl: 'Suikerspin/karamel; in lage dosis maakt het fruit sappig, te hoog plakt het.', tipEn: 'Cotton candy/caramel; low doses make fruit juicy, too much turns cloying.' },
  { cas: '91-64-5', aliases: ['coumarin', 'cumarine'], role: 'heart', typicalPct: [0.5, 5], pairsWith: ['8000-28-0', '121-33-5', '9000-72-0', '115-95-7', '90028-68-5'], tipNl: 'Tonkaboon/hooi; klassieke fougère-partner van lavendel en vanille.', tipEn: 'Tonka/hay; classic fougere partner to lavender and vanilla.' },
  { cas: '120-57-0', aliases: ['heliotropin', 'heliotropine', 'piperonal'], role: 'modifier', typicalPct: [0.3, 4], pairsWith: ['121-33-5', '91-64-5', '127-51-5', '106-02-5'], tipNl: 'Amandel-poederig en zacht; verzacht bloemige en oosterse harten.', tipEn: 'Almond-powdery and soft; cushions floral and oriental hearts.' },
  { cas: '127-51-5', aliases: ['methyl ionone gamma', 'alpha-isomethyl ionone', 'isoraldeine'], role: 'backbone', typicalPct: [1, 15], pairsWith: ['54464-57-2', '24851-98-7', '1222-05-5', '106-22-9'], tipNl: 'Kern van het Grojsman-akkoord (met Iso E Super, Hedione & Galaxolide).', tipEn: 'Pillar of the Grojsman accord (with Iso E Super, Hedione & Galaxolide).' },
  { cas: '14901-07-6', aliases: ['beta-ionone', 'beta-ionon'], role: 'modifier', typicalPct: [0.2, 4], pairsWith: ['127-51-5', '106-22-9', '54464-57-2', '65113-99-7'], tipNl: 'Viooltje met framboos- en houtfacet; geeft zachte diffusie.', tipEn: 'Violet with raspberry and wood facets; smooth diffusion.' },
  { cas: '127-41-3', aliases: ['alpha-ionone', 'alfa-ionon'], role: 'modifier', typicalPct: [0.2, 4], pairsWith: ['127-51-5', '120-57-0', '106-22-9', '106-02-5'], tipNl: 'Helder iris-viooltje, poederiger en frisser dan beta-ionon.', tipEn: 'Bright orris-violet, airier and more powdery than beta-ionone.' },
  { cas: '104-67-6', aliases: ['gamma-undecalactone', 'aldehyde c-14', 'c14'], role: 'accent', typicalPct: [0.05, 1.5], pairsWith: ['24851-98-7', '104-61-0', '121-33-5', '1222-05-5'], tipNl: 'Fluvelige perzikhuid; geeft romigheid aan witte bloemen en chypre.', tipEn: 'Velvety peach skin; adds creaminess to white florals and chypres.' },
  { cas: '104-61-0', aliases: ['gamma-nonalactone', 'aldehyde c-18', 'c18'], role: 'accent', typicalPct: [0.05, 1], pairsWith: ['104-67-6', '121-33-5', '118-58-1', '65113-99-7'], tipNl: 'Kokosnoot/romig; ideaal voor zonnige akkoorden en vijg.', tipEn: 'Coconut/creamy; ideal for solar accords and fig.' },

  // Bloemig & Transparant Hart
  { cas: '24851-98-7', aliases: ['hedione', 'methyl dihydrojasmonate'], role: 'backbone', typicalPct: [3, 28], pairsWith: ['54464-57-2', '8007-75-8', '6790-58-5', '1222-05-5', '78-70-6', '106-22-9'], tipNl: 'Luchtige jasmijn-transparantie; laat bijna elke formule ademen en stralen.', tipEn: 'Airy jasmine radiance; opens up almost any formula and lifts diffusion.' },
  { cas: '60-12-8', aliases: ['phenylethyl alcohol', 'pea', 'fenylethylalcohol'], role: 'heart', typicalPct: [1, 15], pairsWith: ['106-22-9', '106-24-1', '24851-98-7', '140-11-4'], tipNl: 'Honingachtige rozenblaadjes; bouwsteen van elk rozenakkoord.', tipEn: 'Honeyed rose petals; cornerstone of every rose accord.' },
  { cas: '106-22-9', aliases: ['citronellol'], role: 'heart', typicalPct: [1, 12], pairsWith: ['106-24-1', '60-12-8', '8007-75-8', '24851-98-7', '8014-09-3'], tipNl: 'Frisse, zeepachtig-roze roos; combineer met Geraniol & PEA.', tipEn: 'Fresh, rosy-clean petal note; combine with Geraniol & PEA.' },
  { cas: '106-24-1', aliases: ['geraniol'], role: 'heart', typicalPct: [0.5, 8], pairsWith: ['106-22-9', '60-12-8', '8000-46-2', '78-70-6'], tipNl: 'Zoetere, fruitige roos/geranium; let op IFRA-limieten in hoge dosis.', tipEn: 'Sweeter, fruity rose/geranium; watch IFRA limits at higher doses.' },
  { cas: '140-11-4', aliases: ['benzyl acetate', 'benzylacetaat'], role: 'modifier', typicalPct: [0.3, 6], pairsWith: ['24851-98-7', '78-70-6', '101-86-0', '120-72-9'], tipNl: 'Sappige, fruitige jasmijn-lift (peer/banaan facet).', tipEn: 'Juicy, fruity jasmine lift (pear/banana facet).' },
  { cas: '101-86-0', aliases: ['hexyl cinnamal', 'hexylcinnamal'], role: 'heart', typicalPct: [1, 12], pairsWith: ['24851-98-7', '140-11-4', '118-58-1', '1222-05-5'], tipNl: 'Rijke, wasachtige jasmijn-basis; verlengt witte bloemen.', tipEn: 'Rich, waxy jasmine base; extends white florals.' },
  { cas: '118-58-1', aliases: ['benzyl salicylate', 'benzylsalicylaat'], role: 'backbone', typicalPct: [2, 18], pairsWith: ['24851-98-7', '1222-05-5', '104-61-0', '8006-81-3'], tipNl: 'Zachte, zonnige bloemige blender en fixateur.', tipEn: 'Soft, solar floral blender and fixative.' },
  { cas: '107-75-5', aliases: ['hydroxycitronellal'], role: 'heart', typicalPct: [0.5, 6], pairsWith: ['24851-98-7', '78-70-6', '106-22-9', '118-58-1'], tipNl: 'Lelietje-van-dalen; geeft dauwige frisheid (check IFRA).', tipEn: 'Lily-of-the-valley; dewy freshness (watch IFRA).' },
  { cas: '1205-17-0', aliases: ['helional'], role: 'modifier', typicalPct: [0.3, 4], pairsWith: ['24851-98-7', '18479-58-8', '8007-75-8', '6790-58-5'], tipNl: 'Waterig-groene cyclaam en meloen; moderne frisse brug.', tipEn: 'Watery-green cyclamen and melon; modern fresh bridge.' },
  { cas: '23696-85-7', aliases: ['beta-damascenone', 'damascenone', 'beta-damascenon'], role: 'trace', typicalPct: [0.005, 0.08], pairsWith: ['106-22-9', '60-12-8', '8007-75-8', '121-33-5'], tipNl: 'Spoor-ingrediënt! Maakt roos en fruit direct rijk en diep; strikte IFRA-limiet.', tipEn: 'Trace material! Instant depth for rose and fruit; strict IFRA limit.' },
  { cas: '120-72-9', aliases: ['indole', 'indol'], role: 'trace', typicalPct: [0.01, 0.25], pairsWith: ['24851-98-7', '140-11-4', '8022-96-6', '8006-81-3'], tipNl: 'Geeft witte bloemen levensechte diepte; te hoog wordt muf/dierlijk.', tipEn: 'Gives white florals lifelike depth; too high turns indolic/animalic.' },
  { cas: '488-10-8', aliases: ['cis-jasmone', 'cis-jasmon'], role: 'accent', typicalPct: [0.05, 0.8], pairsWith: ['24851-98-7', '140-11-4', '78-70-6'], tipNl: 'Warme, kruidige jasmijn-vonk; gebruik spaarzaam.', tipEn: 'Warm, spicy jasmine spark; use sparingly.' },
  { cas: '8006-81-3', aliases: ['ylang', 'ylang ylang'], role: 'modifier', typicalPct: [0.2, 4], pairsWith: ['118-58-1', '8007-75-8', '9000-72-0', '121-33-5', '8022-96-6'], tipNl: 'Exotisch, romig en zonnig; mooi met benzoë en salicylaten.', tipEn: 'Exotic, creamy and solar; shines with benzoin and salicylates.' },
  { cas: '8022-96-6', aliases: ['jasmine', 'jasmijn'], role: 'modifier', typicalPct: [0.2, 4], pairsWith: ['24851-98-7', '8007-75-8', '65113-99-7', '1222-05-5'], tipNl: 'Rijk natuurlijk jasmijn; al bij 0,5% luxe ronding bovenop Hedione.', tipEn: 'Rich natural jasmine; 0.5% already elevates a Hedione core.' },
  { cas: '8000-46-2', aliases: ['geranium'], role: 'modifier', typicalPct: [0.5, 6], pairsWith: ['8000-28-0', '8007-75-8', '106-22-9', '91-64-5', '8014-09-3'], tipNl: 'Groen-roos en muntig; onmisbaar in klassieke fougère en rozentwist.', tipEn: 'Green-rosy and minty; essential in classic fougeres and rose twists.' },

  // Citrus, Fris & Topnoten
  { cas: '8007-75-8', aliases: ['bergamot', 'bergamotte'], role: 'backbone', typicalPct: [5, 30], pairsWith: ['115-95-7', '78-70-6', '24851-98-7', '54464-57-2', '8000-28-0', '8014-09-3'], tipNl: 'Koning van de opening; past in vrijwel elk genre (let op FCF voor IFRA!).', tipEn: 'King of openings; fits nearly every genre (use FCF/bergapten-free for IFRA).' },
  { cas: '8008-56-8', aliases: ['citroen', 'lemon'], role: 'heart', typicalPct: [2, 18], pairsWith: ['8007-75-8', '78-70-6', '18479-58-8', '8000-28-0'], tipNl: 'Scherpe, sprankelende opening; vervliegt snel zonder linalylacetaat/citral.', tipEn: 'Crisp sparkling opening; evaporates quickly without linalyl acetate/citral.' },
  { cas: '8008-57-9', aliases: ['sinaasappel', 'sweet orange', 'orange'], role: 'heart', typicalPct: [2, 18], pairsWith: ['8007-75-8', '8008-31-9', '121-33-5', '9000-72-0'], tipNl: 'Zonnig en sappig; verzacht droge hout- en amberopeningen.', tipEn: 'Sunny and juicy; softens dry woody and amber openings.' },
  { cas: '8008-31-9', aliases: ['mandarijn', 'mandarin'], role: 'heart', typicalPct: [2, 15], pairsWith: ['8007-75-8', '8008-57-9', '24851-98-7', '121-33-5'], tipNl: 'Zoete, zachte citrus met bloemige rand.', tipEn: 'Sweet, gentle citrus with a delicate floral nuance.' },
  { cas: '8016-20-4', aliases: ['grapefruit', 'pompelmoes'], role: 'heart', typicalPct: [2, 15], pairsWith: ['8016-96-4', '54464-57-2', '6790-58-5', '18479-58-8', '8006-82-4'], tipNl: 'Bitterfris en energiek; gouden duo met vetiver en Ambroxan.', tipEn: 'Bitter-fresh and vibrant; golden duo with vetiver and Ambroxan.' },
  { cas: '8008-26-2', aliases: ['limoen', 'lime'], role: 'modifier', typicalPct: [1, 10], pairsWith: ['8007-75-8', '18479-58-8', '8016-96-4'], tipNl: 'Zesty en groen-fris; kies gedestilleerd voor ruimere IFRA.', tipEn: 'Zesty green-fresh; distilled lime offers much higher IFRA room.' },
  { cas: '78-70-6', aliases: ['linalool'], role: 'heart', typicalPct: [1, 12], pairsWith: ['115-95-7', '8007-75-8', '24851-98-7', '8000-28-0'], tipNl: 'Verlengt citrus en lavendel naadloos het hart in.', tipEn: 'Seamlessly extends citrus and lavender into the heart.' },
  { cas: '115-95-7', aliases: ['linalyl acetate', 'linalylacetaat'], role: 'backbone', typicalPct: [2, 18], pairsWith: ['78-70-6', '8007-75-8', '8000-28-0', '18479-58-8'], tipNl: 'Helder bergamot/lavendel-ester zonder fototoxiciteit.', tipEn: 'Bright bergamot/lavender ester without phototoxicity.' },
  { cas: '18479-58-8', aliases: ['dihydromyrcenol', 'dhm'], role: 'backbone', typicalPct: [2, 18], pairsWith: ['6790-58-5', '8007-75-8', '8000-28-0', '54464-57-2', '1205-17-0'], tipNl: 'Koele, schone citrus-lavendel frisheid (typisch sport/fougère).', tipEn: 'Cool, clean citrus-lavender freshness (signature of fresh fougeres).' },
  { cas: '5392-40-5', aliases: ['citral'], role: 'accent', typicalPct: [0.05, 0.8], pairsWith: ['8008-56-8', '8007-75-8', '5989-27-5'], tipNl: 'Spankelende citroen-booster; strikte IFRA-limiet (0,6% in Cat. 4).', tipEn: 'Sparkling lemon booster; strict IFRA limit (0.6% in Cat. 4).' },
  { cas: '5989-27-5', aliases: ['limonene', 'd-limonene', 'limoneen'], role: 'heart', typicalPct: [1, 12], pairsWith: ['8007-75-8', '8008-56-8', '8008-57-9', '5392-40-5'], tipNl: 'Luchtige citrus-lift; bescherm tegen oxidatie met antioxidant.', tipEn: 'Airy citrus lift; protect against oxidation.' },

  // Aromatisch, Groen, Marien & Kruidig
  { cas: '8000-28-0', aliases: ['lavendel', 'lavender'], role: 'heart', typicalPct: [1, 12], pairsWith: ['8007-75-8', '91-64-5', '8000-46-2', '18479-58-8', '115-95-7'], tipNl: 'Fougère-anker samen met bergamot en cumarine.', tipEn: 'Fougere anchor alongside bergamot and coumarin.' },
  { cas: '8016-63-5', aliases: ['scharlei', 'clary sage'], role: 'modifier', typicalPct: [0.3, 5], pairsWith: ['8000-28-0', '8007-75-8', '6790-58-5', '54464-57-2'], tipNl: 'Kruidig-amberachtige brug tussen lavendel en Ambroxan.', tipEn: 'Herbal-ambery bridge between lavender and Ambroxan.' },
  { cas: '8000-25-7', aliases: ['rozemarijn', 'rosemary'], role: 'modifier', typicalPct: [0.2, 3], pairsWith: ['8007-75-8', '8008-56-8', '8000-28-0', '8000-27-9'], tipNl: 'Aromatische frisheid in colognes en groene fougères.', tipEn: 'Aromatic snap in colognes and green fougeres.' },
  { cas: '8006-82-4', aliases: ['zwarte peper', 'black pepper'], role: 'modifier', typicalPct: [0.2, 3], pairsWith: ['8007-75-8', '8016-20-4', '8016-36-2', '8000-27-9', '54464-57-2'], tipNl: 'Geeft prikkelende warmte in de top zonder zwaar te worden.', tipEn: 'Adds vibrant top-note spice without weight.' },
  { cas: '8000-66-6', aliases: ['kardemom', 'cardamom'], role: 'modifier', typicalPct: [0.3, 4], pairsWith: ['8007-75-8', '8000-28-0', '8000-27-9', '121-33-5', '91-64-5'], tipNl: 'Koel-warm en kruidig; verbindt frisse openingen met zoet hout.', tipEn: 'Cool-warm spice; bridges bright tops into sweet woods.' },
  { cas: '97-53-0', aliases: ['eugenol', 'kruidnagel'], role: 'accent', typicalPct: [0.05, 1.2], pairsWith: ['106-22-9', '121-33-5', '8014-09-3', '104-55-2'], tipNl: 'Warme kruidnagel; geeft pit aan roos en amber (let op IFRA).', tipEn: 'Warm clove; adds bite to rose and amber (watch IFRA).' },
  { cas: '104-55-2', aliases: ['cinnamal', 'kaneelaldehyde'], role: 'trace', typicalPct: [0.01, 0.2], pairsWith: ['121-33-5', '9000-72-0', '8008-57-9', '97-53-0'], tipNl: 'Zeer lage IFRA-limiet (~0,05% Cat. 4); doseer uiterst precies.', tipEn: 'Very tight IFRA limit (~0.05% Cat. 4); dose with care.' },
  { cas: '68039-49-6', aliases: ['triplal', 'ligustral'], role: 'accent', typicalPct: [0.05, 0.8], pairsWith: ['8007-75-8', '24851-98-7', '8016-20-4', '1205-17-0'], tipNl: 'Scherp gekneusd bladgroen; al bij 0,1% direct frisheid.', tipEn: 'Sharp crushed leaf green; instant freshness at 0.1%.' },
  { cas: '28940-11-6', aliases: ['calone'], role: 'trace', typicalPct: [0.01, 0.25], pairsWith: ['1205-17-0', '18479-58-8', '6790-58-5', '8007-75-8'], tipNl: 'Zeebries/oester; in te hoge dosis snel metaalachtig of vissig.', tipEn: 'Sea breeze/marine; easily turns metallic if overdosed.' },
  { cas: '67634-15-5', aliases: ['floralozone'], role: 'accent', typicalPct: [0.1, 1.5], pairsWith: ['1205-17-0', '24851-98-7', '18479-58-8', '1222-05-5'], tipNl: 'Schone ozon-lucht; minder scherp dan Calone.', tipEn: 'Clean ozonic air; smoother than Calone.' },
  { cas: '112-31-2', aliases: ['aldehyde c-10', 'decanal', 'c10'], role: 'trace', typicalPct: [0.02, 0.4], pairsWith: ['8008-57-9', '8007-75-8', '24851-98-7', '1222-05-5'], tipNl: 'Heldere, zeepachtige sinaasappelschil-sprankeling.', tipEn: 'Bright, soapy orange-peel sparkle.' },
  { cas: '112-45-8', aliases: ['aldehyde c-11', 'c11'], role: 'trace', typicalPct: [0.02, 0.4], pairsWith: ['106-22-9', '127-51-5', '1222-05-5', '24851-98-7'], tipNl: 'Klassieke sprankelende bloem-aldehyde lift.', tipEn: 'Classic sparkling floral-aldehyde lift.' },
  { cas: '90028-68-5', aliases: ['oakmoss', 'eikenmos', 'evernia prunastri'], role: 'trace', typicalPct: [0.05, 0.8], pairsWith: ['8007-75-8', '8016-26-0', '8014-09-3', '8000-28-0', '91-64-5'], tipNl: 'Strenge IFRA-limiet (0,1% Cat. 4); kies bij voorkeur low-atranol.', tipEn: 'Strict IFRA limit (0.1% Cat. 4); prefer low-atranol grade.' },
  { cas: '4707-47-5', aliases: ['veramoss', 'evernyl'], role: 'modifier', typicalPct: [0.3, 4], pairsWith: ['8007-75-8', '8000-28-0', '54464-57-2', '6790-58-5', '4940-11-8'], tipNl: 'Veiliger eikenmos-molecuul; geweldig met Ambroxan en ethylmaltol.', tipEn: 'Clean oakmoss molecule; pairs famously with Ambroxan and ethyl maltol.' },
  { cas: '100-52-7', aliases: ['benzaldehyde'], role: 'trace', typicalPct: [0.02, 0.5], pairsWith: ['120-57-0', '121-33-5', '91-64-5', '23696-85-7'], tipNl: 'Bittere amandel / kers; zeer vluchtig en krachtig.', tipEn: 'Bitter almond / cherry; very volatile and assertive.' },
];

/** Klassieke akkoord-verhoudingen als referentie voor de AI-assistent. */
export const CLASSIC_ACCORDS = [
  'Grojsman: Iso E Super ~25%, Hedione ~25%, Methyl Ionone Gamma ~25%, Galaxolide ~25%',
  'Amber/Oosters: Labdanum 1-2 delen, Benzoë Siam 2-3 delen, Vanilline 0.5-1 deel (+ Patchouli / Cumarine)',
  'Fougère: Bergamot 15-25%, Lavendel 8-12%, Geranium 3-6%, Cumarine 2-5%, Eikenmos/Evernyl 1-3%, Hout/Muskus basis',
  'Chypre: Bergamot 20-30%, Roos/Jasmijn hart 15-25%, Labdanum 3-6%, Patchouli 5-10%, Evernyl/Oakmoss 1-3%',
  'Frisse Citrus-Hout: Citrus (Bergamot/Grapefruit/Citroen) 25-40%, Hedione 10-20%, Iso E Super 15-25%, Ambroxan 2-6%, Muskus 10-15%',
  'Schone Huid/Muskus: Galaxolide/Exaltolide/Habanolide 25-40%, Iso E Super 20-30%, Ambroxan 2-5%, Cashmeran 1-3%, Hedione 10-15%',
];

/** Harmonie-matrix per geurfamilie als fallback wanneer een stof geen expliciete CAS-match heeft. */
const FAMILY_PAIRINGS: Record<string, string[]> = {
  citrus: ['houtig', 'bloemig', 'aromatisch', 'muskus', 'amber'],
  fris: ['citrus', 'houtig', 'muskus', 'marien', 'aromatisch'],
  groen: ['citrus', 'bloemig', 'houtig', 'aromatisch'],
  aromatisch: ['citrus', 'houtig', 'kruidig', 'amber'],
  marien: ['citrus', 'amber', 'muskus', 'houtig', 'fris'],
  fruitig: ['bloemig', 'muskus', 'zoet', 'citrus', 'houtig'],
  bloemig: ['citrus', 'muskus', 'houtig', 'poederig', 'zoet'],
  kruidig: ['amber', 'houtig', 'citrus', 'balsamico', 'zoet'],
  zoet: ['amber', 'balsamico', 'houtig', 'muskus', 'kruidig'],
  balsamico: ['amber', 'zoet', 'houtig', 'citrus', 'kruidig'],
  houtig: ['citrus', 'amber', 'muskus', 'kruidig', 'bloemig'],
  amber: ['houtig', 'balsamico', 'zoet', 'citrus', 'kruidig'],
  muskus: ['bloemig', 'houtig', 'citrus', 'poederig', 'amber'],
  poederig: ['bloemig', 'muskus', 'zoet', 'houtig'],
  leer: ['houtig', 'amber', 'kruidig', 'balsamico', 'citrus'],
};

const norm = (v: string | null | undefined) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const BY_CAS = new Map<string, KnowledgeEntry>(PERFUMERY_KNOWLEDGE.map((e) => [e.cas, e]));

export function lookupKnowledge(cas: string | null | undefined, name?: string | null): KnowledgeEntry | null {
  const c = (cas ?? '').trim();
  if (c && BY_CAS.has(c)) return BY_CAS.get(c)!;
  const n = norm(name);
  if (!n) return null;
  for (const entry of PERFUMERY_KNOWLEDGE) {
    if (entry.aliases?.some((a) => n.includes(a))) return entry;
  }
  return null;
}

export function roleLabel(role: DosageRole, nl: boolean): string {
  const map: Record<DosageRole, [string, string]> = {
    backbone: ['ruggengraat', 'backbone'],
    heart: ['kern', 'core'],
    modifier: ['modificator', 'modifier'],
    accent: ['accent', 'accent'],
    trace: ['spoor', 'trace'],
  };
  return nl ? map[role][0] : map[role][1];
}

/** Ruwe richtwaarde op basis van sterkte (1–4) wanneer een stof niet in de curated lijst staat. */
export function fallbackTypicalPct(strength: number | null): [number, number] | null {
  if (strength === 1) return [2, 25];
  if (strength === 2) return [1, 15];
  if (strength === 3) return [0.2, 5];
  if (strength === 4) return [0.02, 1];
  return null;
}

/**
 * Exacte maximale grammen van een (al dan niet verdunde) grondstof binnen de IFRA-limiet.
 * - Met vast doelgewicht `fixedTotalG`: g * (dil/100) / fixedTotalG <= limit/100  =>  g <= fixedTotalG * limit / dil
 * - Zonder vast doelgewicht (vrije som `otherGrams + g`): g * dil / (otherGrams + g) <= limit
 */
export function maxSafeGrams(
  material: Pick<Mat, 'isSolvent' | 'dilutionPct' | 'ifra'>,
  category: string,
  otherGrams: number,
  fixedTotalG: number | null,
  decimals = 3,
): { limitPct: number; maxGrams: number } | null {
  if (material.isSolvent) return null;
  const limitPct = material.ifra?.[category];
  if (limitPct == null || !Number.isFinite(limitPct)) return null;
  if (limitPct <= 0) return { limitPct: 0, maxGrams: 0 };

  const dil = Math.max(0.0001, Math.min(100, material.dilutionPct || 100));
  let rawMax: number;

  if (fixedTotalG != null && fixedTotalG > 0) {
    rawMax = (fixedTotalG * limitPct) / dil;
    rawMax = Math.min(rawMax, fixedTotalG);
  } else {
    // Vrije som: g * (dil - limitPct) <= limitPct * otherGrams
    if (limitPct >= dil) return null; // Zelfs bij 100% flesgewicht blijft de pure stof onder de limiet
    rawMax = otherGrams > 0 ? (limitPct * otherGrams) / (dil - limitPct) : 0;
  }

  // Rond altijd veilig naar BENEDEN af zodat de IFRA-check na afronding nooit alsnog 'over' wordt.
  const factor = 10 ** decimals;
  const safe = Math.max(0, Math.floor(rawMax * factor) / factor);
  return { limitPct, maxGrams: safe };
}

export interface EvaporationPoint {
  hours: number;
  label: string;
  top: number;
  heart: number;
  base: number;
  total: number;
}

export interface EvaporationMilestone {
  phase: 'opening' | 'heart' | 'drydown';
  hours: number;
  leaders: { key: string; name: string; position: Tier | null; share: number }[];
}

const DEFAULT_TENACITY: Record<Tier, number> = {
  top: 2.5,
  heart: 14,
  base: 96,
};

/**
 * Eenvoudig, fysiek geïnspireerd verdampingsmodel voor de geurtijdlijn:
 * Elke aromatische grondstof daalt exponentieel o.b.v. `tenacityHours` (of standaard per laag),
 * gewogen met puur gewicht × geursterktefactor en een vluchtigheidsboost in de opening.
 */
export function computeEvaporationCurve(lines: Line[], nl: boolean): {
  points: EvaporationPoint[];
  milestones: EvaporationMilestone[];
  hasData: boolean;
} {
  const active = lines.filter((l) => !l.material.isSolvent && l.grams > 0);
  if (!active.length) return { points: [], milestones: [], hasData: false };

  const sampleHours = [0, 0.25, 0.5, 1, 2, 4, 6, 8, 12];
  const labelFor = (h: number) => {
    if (h === 0) return '0m';
    if (h < 1) return `${Math.round(h * 60)}m`;
    return nl ? `${h}u` : `${h}h`;
  };

  const intensityAt = (line: Line, hours: number): number => {
    const pg = pureGrams({
      id: line.key,
      grams: line.grams,
      dilutionPct: line.material.dilutionPct,
      isSolvent: false,
    });
    if (pg <= 0) return 0;
    const pos = line.material.notePosition;
    const strFactor = STRENGTH_FACTOR[line.material.strength ?? 2] ?? 2;
    const rawTen = line.material.tenacityHours;
    // Beperk extreme 400u strip-substantiviteit naar een realistische huid-halfwaardetijd
    const effHours =
      rawTen != null && rawTen > 0
        ? Math.min(48, Math.max(0.8, rawTen * 0.22))
        : pos
          ? Math.min(48, DEFAULT_TENACITY[pos] * (pos === 'base' ? 0.35 : pos === 'heart' ? 0.55 : 0.7))
          : 8;

    // Topnoten openen feller maar verdampen sneller; basisnoten bouwen rustig op
    const openBoost = pos === 'top' ? 1.85 : pos === 'heart' ? 1.05 : 0.85;
    const bloom =
      pos === 'base'
        ? 0.42 + 0.58 * (1 - Math.exp(-hours / 1.4))
        : pos === 'heart'
          ? 0.78 + 0.22 * (1 - Math.exp(-hours / 0.35))
          : 1;
    const decay = Math.exp((-Math.LN2 * hours) / effHours);
    return pg * strFactor * openBoost * bloom * decay;
  };

  const rawPoints = sampleHours.map((h) => {
    let top = 0;
    let heart = 0;
    let base = 0;
    let other = 0;
    for (const line of active) {
      const v = intensityAt(line, h);
      if (line.material.notePosition === 'top') top += v;
      else if (line.material.notePosition === 'heart') heart += v;
      else if (line.material.notePosition === 'base') base += v;
      else other += v;
    }
    // Ongeplaatste noten zacht meetellen in totaal (niet in piramidekleur forceren)
    return { hours: h, label: labelFor(h), top, heart, base, total: top + heart + base + other };
  });

  const peak = Math.max(...rawPoints.map((p) => p.total), 0.0001);
  const points: EvaporationPoint[] = rawPoints.map((p) => ({
    hours: p.hours,
    label: p.label,
    top: round((p.top / peak) * 100, 1),
    heart: round((p.heart / peak) * 100, 1),
    base: round((p.base / peak) * 100, 1),
    total: round((p.total / peak) * 100, 1),
  }));

  const milestoneDefs: { phase: 'opening' | 'heart' | 'drydown'; hours: number }[] = [
    { phase: 'opening', hours: 0.25 },
    { phase: 'heart', hours: 2 },
    { phase: 'drydown', hours: 8 },
  ];

  const milestones: EvaporationMilestone[] = milestoneDefs.map(({ phase, hours }) => {
    const scored = active
      .map((l) => ({
        key: l.key,
        name: l.material.name,
        position: l.material.notePosition,
        val: intensityAt(l, hours),
      }))
      .filter((x) => x.val > 0)
      .sort((a, b) => b.val - a.val);
    const sum = scored.reduce((s, x) => s + x.val, 0);
    return {
      phase,
      hours,
      leaders: scored.slice(0, 3).map((x) => ({
        key: x.key,
        name: x.name,
        position: x.position,
        share: Math.round((x.val / sum) * 100), // only positive values are kept, so sum > 0
      })),
    };
  });

  return { points, milestones, hasData: true };
}

export interface PairingCandidate {
  id: string;
  name: string;
  position: Tier | null;
  family: string | null;
  cas: string | null;
  isSolvent: boolean;
  stock: number | null;
  dilutionPct: number;
  odorDesc: string | null;
}

export interface PairingSuggestion {
  id: string;
  name: string;
  position: Tier | null;
  familyLabel: string;
  odorDesc: string | null;
  dilutionPct: number;
  reason: string;
  score: number;
}

/**
 * Zoekt best passende grondstoffen *uit de eigen kast* (die nog niet op de weegschaal staan)
 * op basis van klassieke CAS-partners, ontbrekende piramidelagen en geurfamilie-harmonie.
 */
export function suggestPairings(
  activeIds: ReadonlySet<string>,
  all: PairingCandidate[],
  nl: boolean,
  limit = 5,
): PairingSuggestion[] {
  const active = all.filter((m) => activeIds.has(m.id) && !m.isSolvent);
  if (!active.length) return [];

  const activeTiers = new Set<Tier>();
  const activeCasPartners = new Map<string, string[]>();
  const activeFamilies = new Set<string>();

  for (const m of active) {
    if (m.position) activeTiers.add(m.position);
    const fk = scentKey(m.family);
    if (fk) activeFamilies.add(fk);
    const k = lookupKnowledge(m.cas, m.name);
    if (k) {
      for (const partnerCas of k.pairsWith) {
        const list = activeCasPartners.get(partnerCas);
        if (list) list.push(m.name);
        else activeCasPartners.set(partnerCas, [m.name]);
      }
    }
  }

  const missingTiers = new Set<Tier>((['top', 'heart', 'base'] as Tier[]).filter((t) => !activeTiers.has(t)));
  const loc = nl ? 'nl' : 'en';
  const tierWord = (t: Tier) =>
    t === 'top' ? 'top' : t === 'heart' ? (nl ? 'hart' : 'heart') : nl ? 'basis' : 'base';

  const scored: PairingSuggestion[] = [];
  for (const cand of all) {
    if (activeIds.has(cand.id) || cand.isSolvent) continue;
    let score = 0;
    const directMatches = cand.cas ? (activeCasPartners.get(cand.cas.trim()) ?? []) : [];
    const candKnow = lookupKnowledge(cand.cas, cand.name);
    if (candKnow) {
      for (const a of active) {
        if (a.cas && candKnow.pairsWith.includes(a.cas.trim()) && !directMatches.includes(a.name)) {
          directMatches.push(a.name);
        }
      }
    }

    if (directMatches.length > 0) score += 10 * Math.min(3, directMatches.length);

    const fk = scentKey(cand.family);
    let famHits = 0;
    if (fk) {
      for (const af of activeFamilies) {
        if (FAMILY_PAIRINGS[af]?.includes(fk)) famHits += 1;
      }
      if (famHits > 0) score += Math.min(6, famHits * 2);
    }

    const fills = cand.position != null && missingTiers.has(cand.position) ? cand.position : null;
    if (fills) score += 5;

    // Lichte voorkeur voor grondstoffen die effectief op voorraad zijn & niet-spoor voor balans
    if (cand.stock != null && cand.stock > 0) score += 2;
    if (candKnow?.role === 'backbone') score += 1.5;

    if (score < 4) continue;

    let reason = '';
    if (directMatches.length > 0) {
      /* De naam tussen haakjes en het oplosmiddel van een verdunning maken de reden onleesbaar lang. */
      const names = directMatches.slice(0, 2).map((name) => name.replace(/\s*\([^)]*\)/g, '').replace(/(\d\s?%) in .+$/i, '$1')).join(' & ');
      reason = nl ? `Past bij ${names}` : `Pairs with ${names}`;
      if (fills) {
        reason += nl ? `, vult ${tierWord(fills)}` : `, adds ${tierWord(fills)}`;
      }
    } else if (fills) {
      reason = nl ? `Vult ontbrekende ${tierWord(fills)}noot` : `Fills missing ${tierWord(fills)} note`;
    } else {
      reason = nl ? 'Harmonieuze geurfamilie' : 'Harmonizing scent family';
    }

    scored.push({
      id: cand.id,
      name: cand.name,
      position: cand.position,
      familyLabel: scentLabel(cand.family, loc),
      odorDesc: cand.odorDesc,
      dilutionPct: cand.dilutionPct,
      reason,
      score,
    });
  }

  return scored
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit);
}
