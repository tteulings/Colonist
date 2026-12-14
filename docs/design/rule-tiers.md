# Regel-niveaus (rule tiers): Basis, Gevorderd, Expert

w55. Eén gedeelde ladder van menselijke regels voor de basis-mechanieken. De code staat in `src/rule-tiers.js` (puur, geen DOM). Drie dingen lezen hem:

- de moeilijkheid van de puzzels (`src/puzzle.js` findOf / difficultyOf);
- de regel in de onthulling (`src/puzzle-ui.js` ruleHtml);
- de lessen (`src/lessons-data.js`: elke categorie krijgt `tiers`; de weergave gebruikt ze nog niet).

Elk niveau is gebouwd uit de knoppen van een bestaand botniveau (`src/sim/bots/registry.js`). De scores zijn die van de bots zelf, waar een puzzel ze kan lezen. Het botgedrag is niet veranderd; golden blijft MATCH.

| Niveau | Bot (pagina Bots) | placement | expansion | trading | devCards | awareness |
|---|---|---|---|---|---|---|
| Basis | Basis (`beginner`) | simple | simple | conservative | reactive | none |
| Gevorderd | Gevorderd (`intermediate`) | medium | medium | balanced | reactive | basic |
| Expert | Expert (`expert`, de referentiespeler van de review) | complex | complex | expert | strategic | advanced |

Een puzzel is zo moeilijk als het laagste niveau waarvan de regels de beste zet van de engine al vinden:

- Basis is Makkelijk, Gevorderd is Gemiddeld, Expert is Moeilijk.
- Een gelijke stand bovenaan telt niet als gevonden.
- Vindt geen enkel niveau de zet ("alleen de engine", niveau 0), dan is de puzzel Moeilijk. De onthulling zegt dan dat geen vaste regel hem vindt.
- Een voorsprong onder 5 punten maakt een puzzel één stap moeilijker.
- De regels voor 3 en 5 opties vervallen. De voorsprong van 10+ punten maakt een puzzel niet meer vanzelf Makkelijk.

Gelijke stand bovenaan (w55): eerst de volgende term van hetzelfde niveau. Bij een zet naar of op een plek is dat de plekscore van dat niveau (Gevorderd zonder contest). Bij een kaart in je hand tegenover een kaart kopen: speel eerst wat je hebt. Blijft het gelijk, dan probeert het volgende niveau het.

### Dagwandeling (w55)

Vanaf 17 december 2026 (dag 351, `cut`) loopt de dag door een gebalanceerde lijst: elke cyclus alle Makkelijke en Gemiddelde puzzels in bankvolgorde, met de Moeilijke ertussen gespreid (eerst h, dan de engine-only z). Hoogstens één Moeilijke per twee andere: nooit twee Moeilijke dagen op rij, hoogstens 10 in 30 dagen. Moeilijke puzzels die niet passen, blijven in de oefenpuzzels. De dagen vóór de cut houden hun puzzel.

De letters per puzzel zijn bevroren: `api/levels.json` (server) en `src/puzzles/levels.js` (app), allebei geschreven door `api/scripts/build-levels.mjs`. Een latere wijziging van de niveaus verandert de wandeling dus niet. Past de bank niet meer bij de letters (aantal of puzzel-id's), dan vallen beide kanten terug op de oude wandeling.

## Per mechaniek

### Startplek

Bron: `getNodeProductionScore`, met de termen van AI Lab `_treeSpotTerms` en `_nodeDims`. Het niveau rekent met de placement-knop van zijn bot.

- **Basis** (placement simple, BASIS): alleen de getallen (stippen); bij een gelijke stand de plek met meer soorten grondstof.
- **Gevorderd** (placement medium) voegt toe:
  - variatie;
  - schaarste (wat je nog niet maakt);
  - een haven die past.

  De contest-term van placement medium (een tegenstander bouwt al naar de plek) telt hier niet mee: Gevorderd rekent met de medium-score min die term.
- **Expert** (placement complex) voegt toe:
  - sets (erts + graan, hout + steen);
  - de contest-term: een tegenstander bouwt al naar de plek (besluit van de gebruiker, w55);
  - de rovermagneet (6 en 8);
  - schaarste op het hele bord en wat je nog mist;
  - een 2:1-haven voor wat je maakt.

De onthulling noemt de term die de beste plek voorbij de sterkste rivaal brengt, bijvoorbeeld "Gevorderd: meer soorten grondstof".

### Rover

Bron: `_aiRobberCandidates`, met de awareness van elk niveau. Dit is exact de botscore.

- **Basis** (BASIS, de regel van beide basisbots): het vak van de leider met de meeste stippen (een stad telt dubbel), nooit je eigen.
- **Gevorderd** (basic): weegt wie voorstaat zwaarder en telt een diefstal uit een grote hand.
- **Expert** (advanced): jaagt op de leider, het hardst vlak voor het eind.

### Bouwkeuze, ruil, ontwikkelkaarten

Puzzels van het type build, trade, dev en end. Bijna elke optie in de bank is een hele zet: één bouw of kaart, eventueel voorafgegaan door een ruil.

De bots kiezen een bouw met een plan over meerdere beurten (`_aiPlan`: waarde per verwachte beurt). Daar zijn de hele hand en de inkomsten voor nodig. Daarom is elk niveau hier een regel op de tekst van de optie, die zegt wat dat botniveau weegt:

- **Basis** (expansion simple, BASIS): de vaste volgorde van beide basisbots: stad, dorp, weg, ontwikkelkaart.
  - Binnen één soort gaan meer stippen voor.
  - Een ruil telt als de bouw die hij afmaakt (trading conservative), net na diezelfde bouw zonder ruil.
  - Beurt klaar komt als laatste.
- **Gevorderd** (expansion medium): punten en productie nu.

  | Optie | Score |
  |---|---|
  | Stad of dorp | 10 + stippen |
  | Ontwikkelkaart | 4 |
  | Weg | 1 + een kwart van de stippen waar hij heen gaat |
  | Losse bankruil | 0,5 |
  | Beurt klaar | 0 |
  | Ruil vooraf | 0,5 minder |

- **Expert** (expansion complex, dev cards strategic): als Gevorderd, plus de races:
  - een weg die de langste weg pakt is 2 punten waard (20);
  - een ontwikkelkaart is 5 waard (de grootste riddermacht).

De onthulling noemt de regel van de mechaniek waar de beste zet onder valt: build, trade of dev.

De scores hierboven zijn alleen de rekenregel. De onthulling zegt ze in woorden, nooit als formule (w55 r3): "C (+1 punt en 11 stippen) weegt zwaarder dan B (nu niets) of D (een ontwikkelkaart, kans op een punt, maar kost een ruil)". De andere opties staan in de volgorde van de simulatie, dus de nummer twee van de simulatie eerst. Vindt geen regel de beste, dan zegt de onthulling wat de vuistregel kiest en wat de opties uit elkaar houdt: wie een roverplek raakt, of waar een weg heen gaat (een grondstof die je nog niet maakt, zwakke getallen 2, 3, 11, 12, een 6 of 8). Een Waarom staat er alleen als er een concrete reden is; de winkansen uit de tabel worden niet herhaald.

## Waar bots en niveaus nu verschillen

Deze voorstellen zijn voor later. In deze branch is aan geen enkele bot iets veranderd.

1. **Opgelost in w55-basis (goedgekeurd voorstel 1):** de Simple-bot en de Basis-bot hebben één Basis-regelset (`src/sim/bots/basis.js` BASIS). Per verschil gemeten met 2000 partijen per variant tegen het veld Basis, Simple, Gevorderd en Expert (seed 7):
   - **Gelijke stand bij een startplek:** de keuze is meer soorten grondstof. Basis wint 12,6% [11,2–14,1], zonder die regel 10,7% [9,4–12,1]. Simple wint 3,3% tegen 3,9%; het verschil valt binnen de ruis.
   - **Bouwvolgorde:** de keuze is stad vóór dorp. Basis wint 12,6% tegen 12,6% bij dorp eerst; Simple 3,3% tegen 3,1%. Dat is gelijk, en "een stad eerst" is regel 1 van de regelbot en de lessen.
   - **Rover:** de keuze is het vak van de leider met de meeste stippen. Basis wint 12,6% tegen 12,3% bij het drukste vak van tegenstanders; Simple 3,3% tegen 3,6%. Ook dat is gelijk, en de regel is eenvoudiger uit te leggen.
   - Ter vergelijking, de oude stand: Basis 10,9% [9,7–12,4] en Simple 3,6%.
   - Wat blijft verschillen: Basis steelt willekeurig en Simple van de leider. Verder blijven de eigen keuzes van elke bot zoals ze waren: Basis speelt met zijn knoppen (weg naar de dichtstbijzijnde plek, ruilen conservative), Simple met zijn checklist.
2. **De contest-term: bekend verschil tussen niveau en bot.** Besluit van de gebruiker (w55): contest ("een tegenstander bouwt hierheen") is een Expert-regel. De niveaus volgen dat: Gevorderd rekent zonder contest, Expert met. De bots met placement medium (Gevorderd, Trader, Shark) wegen contest nog wel; die bots zijn bewust niet veranderd. In de huidige banken verandert dit geen puzzel: geen enkele startplek-optie in de dagbank (47) of de Starttrainer (197) heeft een tegenstanderweg die op de plek eindigt.
3. **Bouwkeuze heeft geen score per optie.** Basis, Gevorderd en Expert zijn hier tekstregels die de knop beschrijven, niet de score van de bot zelf. Voorstel: `_aiPlan` per optie beschikbaar maken voor een stand uit de bank. Daarvoor moeten de handen van de tegenstanders meegaan; de bank bewaart nu alleen hun aantal kaarten.
4. **Ruilen: Expert heeft een eigen niveau (w55, trading expert).** Gevorderd ruilt balanced. Expert biedt elke kaart voor elke kaart aan en kiest de ruil die zijn hele plan het meest helpt (tot 6 aanbiedingen), ruilt na het bouwen nog tot 2 keer met de bots, en betaalt 2-voor-1 om meteen af te bouwen als de bank 3 of meer vraagt, alleen aan een speler die niet voor staat. Gemeten tegen dezelfde Expert met balanced, gepaard (zelfde borden en dobbelstenen, elke stoel), op 2000 nieuwe borden (24.000 partijen): +4,1 procentpunt winst [±0,8]; veld A (Expert, Gevorderd, Trader) +3,6 [±1,3], veld B (Shark, Builder, Gevorderd) +4,6 [±1,2], veld C (3 Expert) +4,2 [±1,4]. De regels "geef een rivaal nooit de kaart die hij mist" en "vraag meer van wie voor staat" zijn ook gemeten en weggelaten: ze kostten winst.
5. **Ontwikkelkaarten: Basis en Gevorderd staan allebei op reactive.** Het verschil tussen Basis en Gevorderd komt hier uit expansion (simple of medium), niet uit de devCards-knop.
6. **Lessen.** Elke categorie in `CATS` heeft één regeltekst. De niveaus hangen nu als data aan de categorie (`tiers`). Voorstel: de lessen tonen per categorie de drie niveaus, en een fout krijgt het niveau van de regel die hem had voorkomen.
7. **Coachregels** (`src/review/coach-rules.js`) zijn per fase ingedeeld, niet per niveau. Ze staan hier los van.
8. **"Alleen de engine"** is veel voor startplekken: 12 van 47 in de dagbank en 73 van 197 in de Starttrainer. Voor ontwikkelkaarten is het 21 van 27. Daar ziet de simulatie dus duidelijk meer dan de bots tellen. Dat zijn kandidaten om de botregels bij te stellen.

## Alle bots op de ladder

Per knop: welk niveau die knop volgt. Waar één bot knoppen van verschillende niveaus heeft, is hij een mix. De bouwkeuze en ontwikkelkaarten volgen vooral expansion (zie hierboven); de devCards-knop zegt alleen of een bot op de grootste riddermacht jaagt (strategic).

| Bot | placement (startplek) | expansion (bouw) | trading (ruil) | devCards | awareness (rover) | Samengevat |
|---|---|---|---|---|---|---|
| Basis (`beginner`) | simple: Basis | simple: Basis | conservative: Basis | reactive: Basis/Gevorderd | none: Basis | Basis |
| Simple (`simple`, regelbot) | eigen checklist: Basis | eigen checklist: Basis | alleen om af te maken: Basis | eigen checklist | leider: Basis | Basis (eigen regels, `src/sim/bots/ai-rules.js`) |
| Gevorderd (`intermediate`) | medium: Gevorderd (+ contest, Expert) | medium: Gevorderd | balanced: Gevorderd | reactive: Basis/Gevorderd | basic: Gevorderd | Gevorderd; weegt contest al mee |
| Trader (`trader`) | medium: Gevorderd (+ contest, Expert) | medium: Gevorderd | aggressive: buiten de ladder (ruilt meer dan Expert) | reactive: Basis/Gevorderd | basic: Gevorderd | Gevorderd met een eigen ruilstijl |
| Builder (`builder`) | complex: Expert | complex: Expert | balanced: Gevorderd | reactive: Basis/Gevorderd | basic: Gevorderd | Mix: Expert bouwen en plekken, Gevorderd rover en kaarten |
| Shark (`shark`) | medium: Gevorderd (+ contest, Expert) | medium: Gevorderd | balanced: Gevorderd | strategic: Expert | advanced: Expert | Mix: Gevorderd plekken en bouw, Expert rover en kaarten |
| Expert (`expert`) | complex: Expert | complex: Expert | expert: Expert | strategic: Expert | advanced: Expert | Expert (de referentie) |
| Master, Super Expert, Super Expert+, Grandmaster | Expert-knoppen + zoeken | idem | idem | idem | idem | Voorbij de niveaus: de Expert-regels zijn alleen hun startpunt. Ze zoeken vooruit met simulaties (Master; Super met 10x meer denken; Super+ met een geleerd waardemodel; Grandmaster op alle kernen). Dat is de kant van de engine: wat in de puzzels "alleen de simulatie" heet. |

Korte versie voor de gebruiker:

| Bot | Niveau |
|---|---|
| Basis, Simple | Basis |
| Gevorderd, Trader | Gevorderd (Trader ruilt agressiever; beide wegen contest al mee, een Expert-regel) |
| Builder | Expert in plekken en bouwen, Gevorderd in rover en kaarten |
| Shark | Gevorderd in plekken en bouwen, Expert in rover en kaarten |
| Expert | Expert |
| Master, Super Expert, Super Expert+, Grandmaster | Voorbij Expert: de engine |

## Plan: een Expert-regel voor ontwikkelkaarten (later)

Probleem: 18 van de 27 dev-puzzels in de dagbank zijn "alleen de simulatie" (na de tie-break "speel eerst de kaart die je hebt": was 21). De Expert-regel voor kaarten is nu een vaste score (kaart = 5). De Expert-bot (devCards strategic) weegt een kaart per stand, in `_aiDevValue` (`src/sim/rules/game-core.js`):

- basis 0,85 VP, strategic +0,25;
- de grootste riddermacht: nog 2 ridders of minder nodig: +0,6; nog 3: +0,25; heb je hem en zit een rivaal op 1 ridder: +0,35;
- 2 punten of minder van de winst: +0,2 (een puntkaart kan winnen).

Voorstel, in stappen:

1. **Expert-score per stand.** `moveScore` krijgt voor de Expert-kaart de stand mee (ridders van jou en van de houder, je punten). De score wordt 4 + 10 × (wat strategic bovenop reactive optelt): ongeveer 6,5 met de riddermacht in bereik, 6 vlak voor de winst, anders 4,25. Zo blijft hij op dezelfde schaal als "stad = 10 + stippen".
2. **De reveal zegt het concreet.** "Expertregel: jaag op de grootste riddermacht: kaart = 4 + 6 (nog 1 ridder tot de riddermacht), meer dan weg (1 + 7/4)". De feiten staan al in de puzzel (`kp`, `la`, `vp`). De reveal gebruikt ze nu al als "wat de simulatie ziet" bij dev-puzzels die geen regel vindt.
3. **Meten vóór het aanzetten.** Herbereken de verdeling (de dev-puzzels met een feit: 8 van de 18 noemen nu de riddermacht of een puntkaart). Controleer dat geen puzzel waarvan de engine iets anders kiest nu ineens "gevonden" lijkt: de score moet de beste optie strikt bovenaan zetten.
4. **Bevriezen.** De dagwandeling gebruikt bevroren letters (`api/levels.json`). Een nieuwe Expert-regel verandert de wandeling dus niet. Pas bij een nieuwe bank (of een bewuste nieuwe build van de letters, met een nieuwe cut-over-dag) telt hij mee.

Ook later: de Gevorderd-kaart (4) is nu niet van de stand afhankelijk. Reactive heeft geen standafhankelijke waarde; dat blijft zo.
