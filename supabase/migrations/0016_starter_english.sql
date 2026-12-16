-- Startgrondstoffen naar het Engels, met INCI voor oplosmiddelen en bekende allergenen. Additief en veilig om opnieuw te draaien.
-- Regels (managementbeslissing 7):
--   * naam alleen waar naam én CAS exact de Nederlandse startwaarde zijn, en alleen voor profielen met locale 'en';
--   * geurbeschrijving alleen waar die nog exact de Nederlandse startbeschrijving is (zelfde CAS, locale 'en');
--   * INCI alleen invullen waar die leeg is; allergenen alleen waar ze nog onbekend (null) zijn, en alleen voor
--     onaangeraakte startrijen (CAS klopt en de naam is de Nederlandse of Engelse startnaam).
-- De oude Nederlandse naam blijft vindbaar via de catalogus-aliassen en de zoekfunctie van de grondstoffenlijst.
-- IFRA wordt hier bewust niet ingevuld: dat komt uit de ingebouwde IFRA 51-referentie (src/lib/ifra/effective.ts).

drop table if exists pg_temp._starter_en;
create temporary table _starter_en (cas text, nl_name text, en_name text, nl_odor text, en_odor text, inci text, allergens jsonb);
insert into _starter_en (cas, nl_name, en_name, nl_odor, en_odor, inci, allergens) values
    ('64-17-5', 'Ethanol (parfumalcohol)', 'Ethanol (perfumer''s alcohol)', 'drager', 'carrier', 'ALCOHOL DENAT.', '[]'::jsonb),
    ('25265-71-8', 'Dipropyleenglycol (DPG)', 'Dipropylene glycol (DPG)', 'geurloze drager', 'odourless carrier', 'DIPROPYLENE GLYCOL', '[]'::jsonb),
    ('110-27-0', 'Isopropylmyristaat', 'Isopropyl myristate', 'geurloze drager', 'odourless carrier', 'ISOPROPYL MYRISTATE', '[]'::jsonb),
    ('77-93-0', 'Triethylcitraat', 'Triethyl citrate', 'geurloze drager en fixeerder', 'odourless carrier and fixative', 'TRIETHYL CITRATE', '[]'::jsonb),
    ('7732-18-5', 'Water', 'Water', 'drager', 'carrier', 'AQUA', '[]'::jsonb),
    ('138-86-3', 'Limoneen', 'Limonene', 'citrus, sinaasappelschil', 'citrus, orange peel', 'LIMONENE', '[{"cas":"138-86-3","name":"LIMONENE","pct":100}]'::jsonb),
    ('78-70-6', 'Linalool', 'Linalool', 'bloemig, lavendel, hout', 'floral, lavender, wood', 'LINALOOL', '[{"cas":"78-70-6","name":"LINALOOL","pct":100}]'::jsonb),
    ('115-95-7', 'Linalylacetaat', 'Linalyl acetate', 'bergamot, lavendel', 'bergamot, lavender', 'LINALYL ACETATE', '[{"cas":"115-95-7","name":"LINALYL ACETATE","pct":100}]'::jsonb),
    ('5392-40-5', 'Citral', 'Citral', 'sterke citroen', 'strong lemon', 'CITRAL', '[{"cas":"5392-40-5","name":"CITRAL","pct":100}]'::jsonb),
    ('18479-58-8', 'Dihydromyrcenol', 'Dihydromyrcenol', 'fris, citrus, limoen', 'fresh, citrus, lime', null, '[]'::jsonb),
    ('928-96-1', 'cis-3-Hexenol', 'cis-3-Hexenol', 'groen, versgemaaid gras', 'green, freshly cut grass', null, '[]'::jsonb),
    ('140-11-4', 'Benzylacetaat', 'Benzyl acetate', 'jasmijn, fruitig', 'jasmine, fruity', null, '[]'::jsonb),
    ('100-51-6', 'Benzylalcohol', 'Benzyl alcohol', 'zwak bloemig', 'faintly floral', 'BENZYL ALCOHOL', '[{"cas":"100-51-6","name":"BENZYL ALCOHOL","pct":100}]'::jsonb),
    ('28940-11-6', 'Calone', 'Calone', 'zeewind, watermeloen', 'sea breeze, watermelon', null, '[]'::jsonb),
    ('106-22-9', 'Citronellol', 'Citronellol', 'roos, citrus', 'rose, citrus', 'CITRONELLOL', '[{"cas":"106-22-9","name":"CITRONELLOL","pct":100}]'::jsonb),
    ('106-24-1', 'Geraniol', 'Geraniol', 'roos, geranium', 'rose, geranium', 'GERANIOL', '[{"cas":"106-24-1","name":"GERANIOL","pct":100}]'::jsonb),
    ('107-75-5', 'Hydroxycitronellal', 'Hydroxycitronellal', 'lelietje-van-dalen', 'lily of the valley', 'HYDROXYCITRONELLAL', '[{"cas":"107-75-5","name":"HYDROXYCITRONELLAL","pct":100}]'::jsonb),
    ('60-12-8', 'Fenylethylalcohol', 'Phenylethyl alcohol', 'roos, honing', 'rose, honey', null, '[]'::jsonb),
    ('24851-98-7', 'Hedione (methyldihydrojasmonaat)', 'Hedione (methyl dihydrojasmonate)', 'transparante jasmijn', 'transparent jasmine', null, '[]'::jsonb),
    ('101-86-0', 'Hexylcinnamal', 'Hexyl cinnamal', 'jasmijn, kamille', 'jasmine, chamomile', 'HEXYL CINNAMAL', '[{"cas":"101-86-0","name":"HEXYL CINNAMAL","pct":100}]'::jsonb),
    ('122-40-7', 'Amylcinnamal', 'Amyl cinnamal', 'jasmijn', 'jasmine', 'AMYL CINNAMAL', '[{"cas":"122-40-7","name":"AMYL CINNAMAL","pct":100}]'::jsonb),
    ('127-51-5', 'alfa-Isomethylionon', 'alpha-Isomethyl ionone', 'viooltje, poederig', 'violet, powdery', 'ALPHA-ISOMETHYL IONONE', '[{"cas":"127-51-5","name":"ALPHA-ISOMETHYL IONONE","pct":100}]'::jsonb),
    ('97-53-0', 'Eugenol', 'Eugenol', 'kruidnagel', 'clove', 'EUGENOL', '[{"cas":"97-53-0","name":"EUGENOL","pct":100}]'::jsonb),
    ('97-54-1', 'Isoeugenol', 'Isoeugenol', 'kruidnagel, anjer', 'clove, carnation', 'ISOEUGENOL', '[{"cas":"97-54-1","name":"ISOEUGENOL","pct":100}]'::jsonb),
    ('104-54-1', 'Kaneelalcohol', 'Cinnamyl alcohol', 'balsamico, hyacint', 'balsamic, hyacinth', 'CINNAMYL ALCOHOL', '[{"cas":"104-54-1","name":"CINNAMYL ALCOHOL","pct":100}]'::jsonb),
    ('4602-84-0', 'Farnesol', 'Farnesol', 'linde, lelie', 'linden, lily', 'FARNESOL', '[{"cas":"4602-84-0","name":"FARNESOL","pct":100}]'::jsonb),
    ('134-20-3', 'Methylanthranilaat', 'Methyl anthranilate', 'oranjebloesem, druif', 'orange blossom, grape', null, '[]'::jsonb),
    ('104-67-6', 'gamma-Undecalacton', 'gamma-Undecalactone', 'perzik, romig', 'peach, creamy', null, '[]'::jsonb),
    ('2050-08-0', 'Amylsalicylaat', 'Amyl salicylate', 'orchidee, klaver', 'orchid, clover', 'AMYL SALICYLATE', '[{"cas":"2050-08-0","name":"AMYL SALICYLATE","pct":100}]'::jsonb),
    ('6259-76-3', 'Hexylsalicylaat', 'Hexyl salicylate', 'bloemig, groen', 'floral, green', null, '[]'::jsonb),
    ('118-58-1', 'Benzylsalicylaat', 'Benzyl salicylate', 'zacht bloemig', 'soft floral', 'BENZYL SALICYLATE', '[{"cas":"118-58-1","name":"BENZYL SALICYLATE","pct":100}]'::jsonb),
    ('120-51-4', 'Benzylbenzoaat', 'Benzyl benzoate', 'zacht balsamico', 'soft balsamic', 'BENZYL BENZOATE', '[{"cas":"120-51-4","name":"BENZYL BENZOATE","pct":100}]'::jsonb),
    ('91-64-5', 'Coumarine', 'Coumarin', 'hooi, tonka', 'hay, tonka', 'COUMARIN', '[{"cas":"91-64-5","name":"COUMARIN","pct":100}]'::jsonb),
    ('121-33-5', 'Vanilline', 'Vanillin', 'vanille', 'vanilla', 'VANILLIN', '[{"cas":"121-33-5","name":"VANILLIN","pct":100}]'::jsonb),
    ('121-32-4', 'Ethylvanilline', 'Ethyl vanillin', 'sterke vanille', 'strong vanilla', null, '[]'::jsonb),
    ('118-71-8', 'Maltol', 'Maltol', 'karamel, suikerspin', 'caramel, candyfloss', null, '[]'::jsonb),
    ('4940-11-8', 'Ethylmaltol', 'Ethyl maltol', 'suikerspin, fruitig', 'candyfloss, fruity', null, '[]'::jsonb),
    ('54464-57-2', 'Iso E Super (OTNE)', 'Iso E Super (OTNE)', 'cederhout, fluweelzacht', 'cedarwood, velvety', 'TETRAMETHYL ACETYLOCTAHYDRONAPHTHALENES', '[{"cas":"54464-57-2","name":"TETRAMETHYL ACETYLOCTAHYDRONAPHTHALENES","pct":100}]'::jsonb),
    ('33704-61-9', 'Cashmeran', 'Cashmeran', 'kruidig hout, muskus', 'spicy wood, musk', null, '[]'::jsonb),
    ('77-53-2', 'Cedrol', 'Cedrol', 'droog cederhout', 'dry cedarwood', null, '[]'::jsonb),
    ('117-98-6', 'Vetiverylacetaat', 'Vetiveryl acetate', 'vetiver, droog hout', 'vetiver, dry wood', null, '[]'::jsonb),
    ('6790-58-5', 'Ambroxan', 'Ambroxan', 'amber, huidachtig', 'amber, skin-like', null, '[]'::jsonb),
    ('105-95-3', 'Ethyleenbrassylaat', 'Ethylene brassylate', 'zoete, poederige muskus', 'sweet, powdery musk', null, '[]'::jsonb),
    ('8007-75-8', 'Bergamotolie', 'Bergamot oil', 'bergamot', 'bergamot', null, null),
    ('8008-56-8', 'Citroenolie', 'Lemon oil', 'citroen', 'lemon', null, null),
    ('8008-57-9', 'Zoete sinaasappelolie', 'Sweet orange oil', 'sinaasappel', 'orange', null, null),
    ('8000-28-0', 'Lavendelolie', 'Lavender oil', 'lavendel', 'lavender', null, null),
    ('8000-46-2', 'Geraniumolie', 'Geranium oil', 'geranium, roos, groen', 'geranium, rose, green', null, null),
    ('8006-81-3', 'Ylang-ylangolie', 'Ylang-ylang oil', 'romige, zoete bloem', 'creamy, sweet flower', null, null),
    ('8022-96-6', 'Jasmijnabsolue', 'Jasmine absolute', 'rijke jasmijn', 'rich jasmine', null, null),
    ('8000-27-9', 'Cederhoutolie (Virginia)', 'Cedarwood oil (Virginia)', 'potlood, cederhout', 'pencil, cedarwood', null, null),
    ('8016-96-4', 'Vetiverolie', 'Vetiver oil', 'aards, rokerig hout', 'earthy, smoky wood', null, null),
    ('8014-09-3', 'Patchouliolie', 'Patchouli oil', 'aards, donker hout', 'earthy, dark wood', null, null);

-- 1. Namen en geurbeschrijving (alleen Engelstalige profielen).
update public.materials m
set name = case when m.name = s.nl_name then s.en_name else m.name end,
    odor_desc = case when m.odor_desc = s.nl_odor then s.en_odor else m.odor_desc end
from _starter_en s, public.profiles p
where p.id = m.user_id
  and p.locale = 'en'
  and m.cas = s.cas
  and (m.name = s.nl_name or m.odor_desc = s.nl_odor)
  and (m.name is distinct from s.en_name or m.odor_desc is distinct from s.en_odor);

-- 2. INCI voor oplosmiddelen en allergenen waar die nog leeg is.
update public.materials m
set inci = s.inci
from _starter_en s
where m.cas = s.cas
  and s.inci is not null
  and (m.inci is null or m.inci = '')
  and m.name in (s.nl_name, s.en_name);

-- 3. Allergenen: enkelvoudige allergenen zijn zelf het allergeen, andere enkelvoudige stoffen krijgen [] (bekend: geen).
--    Natuurlijke oliën blijven onbekend (null); hun samenstelling komt uit de IFRA-annex of de SDS.
update public.materials m
set allergens = s.allergens
from _starter_en s
where m.cas = s.cas
  and s.allergens is not null
  and m.allergens is null
  and m.name in (s.nl_name, s.en_name);

drop table if exists pg_temp._starter_en;
