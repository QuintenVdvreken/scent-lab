# Geurlab / Scent Lab (fase 1 en 2)

Next.js 15 op Vercel, Supabase voor inloggen en database (Postgres met rij-beveiliging per gebruiker). Nederlands en Engels. Alles werkt op gratis lagen.

**Fase 2 (nieuw):** collectie in de cloud (toevoegen, aanpassen, verwijderen met ongedaan maken, zoeken in de 10ML-databank), het mixlab (flesjesrek met slepen, beaker, werkblad, noten per laag met herkomst, sterkte, mixen bewaren), het logboek en JARVIS (de AI past mixen en parfumgegevens aan, alles terug te draaien). Het ontwerp is opnieuw gedaan: zie `DESIGN.md`.

**Fase 1 bevat:** startpagina met interactieve demo, inloggen, registreren, wachtwoord vergeten, instellingen (taal, thema, wegen, IFRA-categorie, batchformaat, AI), import van je oude data, export, account verwijderen, een publieke batchpagina voor QR-codes (`/b/<token>`, toont nooit de formule) en het volledige databaseschema voor alle volgende fases. De rekenlogica (mixen, formules, schalen, IFRA, allergenen, batchnummers) is al klaar en getest: `npm test`.

## 1. Supabase instellen (gratis)

1. Maak een project op https://supabase.com.
2. Open **SQL Editor**, plak de inhoud van `supabase/migrations/0001_init.sql` en voer uit.
3. **Authentication > URL Configuration:** zet *Site URL* op je Vercel-adres en voeg onder *Redirect URLs* toe: `https://<jouw-app>.vercel.app/auth/callback` en `http://localhost:3000/auth/callback`.
4. **Project Settings > API:** kopieer de URL en de anon (of publishable) sleutel, en de service_role sleutel.

## 2. Lokaal draaien

```bash
cp .env.example .env.local   # vul de waarden in
npm install
npm run dev                  # http://localhost:3000
npm test                     # rekenlogica
```

Zonder Supabase-sleutels werkt de startpagina met demo al; inloggen vraagt de sleutels.

## 3. Publiceren op Vercel

1. Zet de map op GitHub en kies in Vercel **Add New > Project** en importeer de repo.
2. Voeg onder *Environment Variables* toe: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (alleen server, nodig voor "account verwijderen") en een zelfgekozen `CRON_SECRET`. Je kunt ook de Supabase-integratie uit de Vercel Marketplace gebruiken; die zet de variabelen voor je.
3. Deploy. Je krijgt een `.vercel.app` adres.

**Let op:**
- Het gratis Vercel Hobby-plan is bedoeld voor persoonlijk, niet-commercieel gebruik. Ga je de app voor je bedrijf gebruiken, controleer dan hun voorwaarden.
- Een gratis Supabase-project pauzeert na een week zonder activiteit. `vercel.json` plant daarom elke dag een ping naar `/api/keepalive`.
- Zet je Supabase service_role sleutel en de Gemini-sleutel nooit in de browsercode of in een chat.

## JARVIS aanzetten

Maak een **nieuwe** sleutel op https://aistudio.google.com/apikey en zet die als `GEMINI_API_KEY` in Vercel (Settings > Environment Variables), daarna opnieuw deployen. De sleutel blijft op de server. JARVIS valt zelf terug op een ander Gemini-model als het gratis model overbelast is, en is begrensd tot 10 vragen per minuut per gebruiker.

## 4. Je oude data overzetten

Open de oude Geurlab, druk F12, ga naar Console en typ `copy(localStorage.getItem("geurlab.v2"))`. Plak het resultaat bij **Instellingen > Importeer uit de oude versie**. Doe dit eenmalig, op een lege collectie.

## 5. Wat nog komt

2. Nog te doen uit fase 2: aanpasbaar paneel met widgets
3. Atelier (grondstoffen, formules met versies, live IFRA-controle, allergenenlijst). De tabellen `ifra_standards` en `eu_allergens` zijn bewust leeg: laad daar alleen gecontroleerde data in uit de officiële bronnen.
4. Productie (batches, wegmodus, rijpingskalender als `.ics`-feed, etiketten met QR, voorraad, kosten)
5. Geurdagboek, export als PDF, PWA

De compliancefuncties zijn een hulpmiddel. Ze vervangen geen juridisch of veiligheidsadvies.
