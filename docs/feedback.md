# Meldingen (feedback) uit de app (w70)

Spelers melden een probleem vanuit de app: tekst, een **screenshot** van het scherm zoals het was toen ze het formulier openden, context
(versie, scherm, bord, modus, schermmaat, thema, taal) en, in een potje, de **stand van het potje** met de **laatste beurten**. In
"Mijn meldingen" zien ze per melding de status en ons antwoord. Code: `api/src/lib/feedback.js` (server), `api/scripts/feedback-admin.mjs`
(beheer, lokaal), `src/feedback.js` + `src/feedback-shot.js` + `themes/feedback.css` (app). Tests: `api/test/feedback.test.js`,
`tests/feedback-w70.js`.

## In de app

- **Ingangen**: in een potje het ☰-menu, rij "Probleem melden" (onder Instellingen); in Instellingen de groep "Hulp" met "Probleem melden"
  en "Mijn meldingen". Alles is uit (en onzichtbaar) zolang `lbApi()` leeg is, zoals de ranglijsten.
- **Formulier** (bottom sheet): categorie Fout / Idee / Bots / Anders, tekst (2-2000 tekens), het screenshot als miniatuur met een x om het
  weg te halen, en als het maken mislukt: "Plaatje toevoegen" (bestand, wordt ook verkleind). In een potje: "Stuur de stand van het potje mee"
  (standaard aan) met direct eronder, ingesprongen, een **tijdlijn** "Nu · 1 beurt terug · 2 beurten terug …" (één beurt = de beurt van één speler; uitgevinkt blijft hij staan maar is hij uit), een regel "Blauw aan zet · 2 beurten terug · <laatste logregel>" en het bord van dat moment (de bordtekening van de review,
  `src/post-map.js boardMap`, stukken uit `g.stats.ev` tot dat moment). De speler kiest het moment waarop het misging; dat wordt `state`,
  alle momenten gaan mee als `hist`. Daarna de samenvatting (wat er verstuurd wordt, geen naam, geen e-mail). In de vaste voet, direct boven
  Versturen: "Je melding, screenshot en spelstand worden bekeken om het probleem op te lossen, ook met hulp van AI." Het screenshot staat als
  miniatuur (96 px) naast zijn label met de knop "Plaatje weghalen".
- **Momenten**: zolang een potje loopt, bewaart de app van elke spelersbeurt (ronde + speler aan zet) de laatste opgeslagen stand (`saveToStorage` schrijft hem toch al)
  **alleen in het geheugen**: hoogstens 20 beurten en 2 MB tekens; een nieuw potje begint opnieuw. Ze worden nooit opgeslagen en alleen met
  een melding verstuurd (tot ~1,15 MB; de oudste vallen eerst af).
- **Screenshot** zonder bibliotheek en zonder netwerk: de zichtbare DOM wordt gekloond met elke berekende stijl inline (alleen wat afwijkt van
  de standaard en van de ouder), canvassen (het bord is een `<canvas>`) worden plaatjes van zichzelf, `<img>`/`url()` en de gebruikte
  webfonts worden data-URL's, en het geheel gaat als SVG `<foreignObject>` via een `<img>` op een canvas → JPEG (max 1080 px hoog, ≤ 300 KB,
  kwaliteit omlaag en dan kleiner tot het past). Het formulier, het ☰-menu en Instellingen zelf vallen weg, zodat het scherm eronder te zien
  is. De DOM wordt synchroon gelezen voordat het formulier verschijnt; het tekenen loopt daarna (ca. 1-3 s; "Plaatje van het scherm maken…").
  Elke fout of meer dan 8 s → geen plaatje, het formulier werkt gewoon. Getest in Playwright Chromium (360×780 en 412×923).
- **Offline**: status 0 of 5xx → de melding wacht in `localStorage` (`colonist.fb.v1`, max 5, zonder `hist`; past het niet, dan zonder
  plaatje, dan zonder stand) en gaat bij het `online`-event of de volgende start. "Mijn meldingen" toont hem als "Wacht op verzenden".
- **Mijn meldingen**: datum, categorie, eerste regel, statuschip (Nieuw / Bekeken / Opgelost / Wordt niet opgelost), "Ons antwoord" en,
  zolang er nog geen antwoord is, apart en gelabeld "Suggestie (AI)" ("Gemaakt door AI, nog niet nagekeken. Ons eigen antwoord volgt.");
  zodra er een antwoord is, ingeklapt tot een tikbare regel "AI-suggestie (ouder)". Ongelezen = een stip bij de datum. Een nieuw antwoord of een nieuwe suggestie: een badge op de
  rij "Mijn meldingen" en een stip op het tandwiel, tot de lijst geopend is. De app kijkt hoogstens elke 6 uur (en alleen als deze telefoon
  ooit iets meldde), en altijd bij het openen van de lijst.

## API (zelfde Function App)

| endpoint | wat |
|---|---|
| `POST /api/feedback` (header `X-Device-Id`) `{text, cat?, ctx?, shot?, state?, hist?}` | `{id}`. `cat` ∈ bug/idea/bots/other; `ctx` object (≤ 6000 tekens JSON); `shot` = `data:image/jpeg\|webp\|png;base64,…` ≤ 300 KB; `state` JSON ≤ 600 000 tekens; `hist` JSON-array (≤ 24) ≤ 1 200 000 tekens. Dezelfde tekst binnen 10 min = dezelfde melding (`dup`). |
| `GET /api/feedback/mine` (header `X-Device-Id`) | `{items: [{id, cat, text, at, st, ans, ansAt, aiSug, aiAt, upd, shot, state}]}`: alleen de eigen meldingen van dit toestel, nieuwste eerst, max 50 |

- **Identiteit**: dezelfde toestel-id als de ranglijsten; de server bewaart alleen `hashOf(PEPPER, id)`. Geen IP (ook niet in de limieten
  van deze routes), geen naam. "Mijn meldingen" is per toestel (een tweede telefoon van dezelfde ranglijst-identiteit ziet ze niet).
- **Limieten**: 10 meldingen per toestel per 24 uur, geteld in de tabel (geldt dus over instances heen), plus een geheugenlimiet van 500 per
  dag per instance voor alle toestellen samen (tegen massaal nieuwe id's). Body max ≈ 2,2 M tekens (alleen deze route; de andere routes
  houden 4000/40000). Lezen: 120 per 10 min per toestel.
- **Opslag, gekozen: tabellen, geen blob.** Geen nieuwe dependency (`@azure/storage-blob`), geen container, geen SAS, dezelfde
  connection string en hetzelfde store-interface (dus dezelfde memstore in de tests en hetzelfde beheerscript). Met 300 KB per plaatje en
  een handvol meldingen per dag is dat ruim genoeg; Table Storage kost hiervoor vrijwel niets.
  - `Feedback`: PK = toestel-hash, RK = melding-id (`<tijd base36 9><6 hex>`): `cat, text, ctx, st, ans, ansAt, aiSug, aiAt, at, upd,
    shot (bytes), shotT, state (tekens), hist (tekens)`.
  - `FeedbackFiles`: PK = melding-id, RK = `shot.<n>` / `state.<n>` / `hist.<n>`: de tekst in delen; per rij max 8 eigenschappen van 30 000
    tekens (een eigenschap mag 64 KiB = 32K UTF-16-tekens, een entiteit 1 MiB; 8 × 60 KB = 480 KB). Een plaatje van 300 KB = 2 rijen.
  - Beide tabellen worden vanzelf aangemaakt (zoals de andere).
- **AI-suggestie**: de velden `aiSug` / `aiAt` zijn er al. Er wordt nergens een AI aangeroepen en er staan geen sleutels in de repo; voor
  nu zet alleen het beheerscript ze (`--suggest`). Een suggestie overschrijft nooit de tekst van de speler of ons antwoord.
- **Geen admin-endpoint**: beheren kan alleen lokaal met de connection string.

## Beheren (lokaal)

```bash
cd api && npm ci
export TABLES_CONNECTION="$(az storage account show-connection-string -n $ST -g $RG --query connectionString -o tsv)"   # nooit committen
node scripts/feedback-admin.mjs list                    # de nieuwe meldingen (ook: --all, --status seen|fixed|wont)
node scripts/feedback-admin.mjs get <id> --out ~/katan-feedback   # report.json, screenshot.jpg, state.json, history.json; nieuw → "Bekeken" (--keep: niet)
node scripts/feedback-admin.mjs answer <id> --status fixed --text "Opgelost in 2.0.75: ..."
node scripts/feedback-admin.mjs answer <id> --status wont --text "Zo werkt de regel: ..."
node scripts/feedback-admin.mjs answer <id> --suggest "Mogelijke oorzaak: ..."    # Suggestie (AI); --suggest "" haalt hem weg
```

`feedback-out/` staat in `api/.gitignore`. Status: `new` (Nieuw), `seen` (Bekeken), `fixed` (Opgelost), `wont` (Wordt niet opgelost).
Een potje naspelen: `state.json` is precies wat `serializeState()` geeft (de save van `colonist_save_v3`); `history.json` is
`[{k (spelersbeurten terug), turn (ronde), cp (speler aan zet), at, ev, state}]`, nieuwste eerst.

## Deploy

1. API deployen zoals altijd (de workflow, of `func azure functionapp publish`). Geen nieuwe app settings, geen nieuwe dependencies;
   de tabellen `Feedback` en `FeedbackFiles` maakt de code zelf aan.
2. Controleer: `curl -s -H "X-Device-Id: 00000000-0000-4000-8000-000000000000" https://<host>/api/feedback/mine` → `{"items":[]}`.
3. Pas daarna de app releasen (versie ophogen): een app op een oude API krijgt 404 en bewaart de melding tot hij lukt.
4. Terugdraaien: de app-rij verdwijnt met `LB_API = ""` (ook de ranglijsten); alleen de meldingen uitzetten kan door de twee routes uit
   `api/src/lib/http.js` te halen (de app toont dan bij versturen "niet aangenomen").
