# Regel-niveaus (rule tiers): Basis, Gevorderd, Expert

w55. Eén gedeelde ladder van menselijke regels voor de basis-mechanieken. De code staat in `src/rule-tiers.js` (puur, geen DOM). Drie dingen lezen hem:

- de moeilijkheid van de puzzels (`src/puzzle.js` findOf / difficultyOf);
- de regel in de onthulling (`src/puzzle-ui.js` ruleHtml);
- de lessen (`src/lessons-data.js`: elke categorie krijgt `tiers`; de weergave gebruikt ze nog niet).

Elk niveau is gebouwd uit de knoppen van een bestaand botniveau (`src/sim/bots/registry.js`). De scores zijn die van de bots zelf, waar een puzzel ze kan lezen. Het botgedrag is niet veranderd; golden blijft MATCH.

| Niveau | Bot (pagina Bots) | placement | expansion | trading | devCards | awareness |
|---|---|---|---|---|---|---|
| Basis | Easy (`beginner`) | simple | simple | conservative | reactive | none |
| Gevorderd | Medium (`intermediate`) | medium | medium | balanced | reactive | basic |
| Expert | Hard (`expert`, de referentiespeler van de review) | complex | complex | balanced | strategic | advanced |

Een puzzel is zo moeilijk als het laagste niveau waarvan de regels de beste zet van de engine al vinden:

- Basis is Makkelijk, Gevorderd is Gemiddeld, Expert is Moeilijk.
- Een gelijke stand bovenaan telt niet als gevonden.
- Vindt geen enkel niveau de zet ("alleen de engine", niveau 0), dan is de puzzel Moeilijk. De onthulling zegt dan dat geen vaste regel hem vindt.
- Een voorsprong onder 5 punten maakt een puzzel één stap moeilijker.
- De regels voor 3 en 5 opties vervallen. De voorsprong van 10+ punten maakt een puzzel niet meer vanzelf Makkelijk.

## Per mechaniek

### Startplek

Bron: `getNodeProductionScore`, met de termen van AI Lab `_treeSpotTerms` en `_nodeDims`. Het niveau rekent met de placement-knop van zijn bot.

- **Basis** (placement simple, BASIS): alleen de getallen (stippen); bij een gelijke stand de plek met meer soorten grondstof.
- **Gevorderd** (placement medium) voegt toe:
  - variatie;
  - schaarste (wat je nog niet maakt);
  - een haven die past;
  - de contest-term: een tegenstander bouwt al naar de plek.
- **Expert** (placement complex) voegt toe:
  - sets (erts + graan, hout + steen);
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

## Waar bots en niveaus nu verschillen

Deze voorstellen zijn voor later. In deze branch is aan geen enkele bot iets veranderd.

1. **Opgelost in w55-basis (goedgekeurd voorstel 1):** de Simple-bot en de Easy-bot hebben één Basis-regelset (`src/sim/bots/basis.js` BASIS). Per verschil gemeten met 2000 partijen per variant tegen het veld Easy, Simple, Medium en Hard (seed 7):
   - **Gelijke stand bij een startplek:** de keuze is meer soorten grondstof. Easy wint 12,6% [11,2–14,1], zonder die regel 10,7% [9,4–12,1]. Simple wint 3,3% tegen 3,9%; het verschil valt binnen de ruis.
   - **Bouwvolgorde:** de keuze is stad vóór dorp. Easy wint 12,6% tegen 12,6% bij dorp eerst; Simple 3,3% tegen 3,1%. Dat is gelijk, en "een stad eerst" is regel 1 van de regelbot en de lessen.
   - **Rover:** de keuze is het vak van de leider met de meeste stippen. Easy wint 12,6% tegen 12,3% bij het drukste vak van tegenstanders; Simple 3,3% tegen 3,6%. Ook dat is gelijk, en de regel is eenvoudiger uit te leggen.
   - Ter vergelijking, de oude stand: Easy 10,9% [9,7–12,4] en Simple 3,6%.
   - Wat blijft verschillen: Easy steelt willekeurig en Simple van de leider. Verder blijven de eigen keuzes van elke bot zoals ze waren: Easy speelt met zijn knoppen (weg naar de dichtstbijzijnde plek, ruilen conservative), Simple met zijn checklist.
2. **De contest-term zit in placement medium.** Gevorderd telt nu dus "een tegenstander bouwt hierheen" mee. Als les is dat eerder een awareness- of Expert-idee. Voorstel: contest naar complex, of aan awareness koppelen.
3. **Bouwkeuze heeft geen score per optie.** Basis, Gevorderd en Expert zijn hier tekstregels die de knop beschrijven, niet de score van de bot zelf. Voorstel: `_aiPlan` per optie beschikbaar maken voor een stand uit de bank. Daarvoor moeten de handen van de tegenstanders meegaan; de bank bewaart nu alleen hun aantal kaarten.
4. **Ruilen: Medium en Hard staan allebei op balanced.** Tussen Gevorderd en Expert zit voor ruil dus geen verschil in de bots. De Expert-ruilregel ("een ruil die een race wint") komt uit expansion complex.
5. **Ontwikkelkaarten: Easy en Medium staan allebei op reactive.** Het verschil tussen Basis en Gevorderd komt hier uit expansion (simple of medium), niet uit de devCards-knop.
6. **Lessen.** Elke categorie in `CATS` heeft één regeltekst. De niveaus hangen nu als data aan de categorie (`tiers`). Voorstel: de lessen tonen per categorie de drie niveaus, en een fout krijgt het niveau van de regel die hem had voorkomen.
7. **Coachregels** (`src/review/coach-rules.js`) zijn per fase ingedeeld, niet per niveau. Ze staan hier los van.
8. **"Alleen de engine"** is veel voor startplekken: 12 van 47 in de dagbank en 73 van 197 in de Starttrainer. Voor ontwikkelkaarten is het 21 van 27. Daar ziet de simulatie dus duidelijk meer dan de bots tellen. Dat zijn kandidaten om de botregels bij te stellen.
