// w49 Dutch for the Start tab on ONE frame (src/post-board.js emptyTop / topChart / startBoard): the empty board's top 15 (A to O) and the turn-time pick rows. [English, Dutch] pairs.
// w49 R6 the start sentence, every combination (src/post-tabs.js startSentence): built from the same parts in both languages
const SEN = [];
{ const S = { strong: [["Strong seat and good picks", "Sterke zitplaats en goede keuzes"], ["Strong seat, but ", "Sterke zitplaats, maar "]], fair: [["Ordinary seat and good picks", "Gewone zitplaats en goede keuzes"], ["Ordinary seat; ", "Gewone zitplaats; "]], weak: [["Weak seat, but good picks", "Zwakke zitplaats, maar goede keuzes"], ["Weak seat, and ", "Zwakke zitplaats, en "]] };
  const RG = [["", ""], ["; the rest of the set-up cost {r} pp", "; de rest van de opstelling kostte {r} pp"], ["; the rest of the set-up gave {r} pp back", "; de rest van de opstelling gaf {r} pp terug"]];
  const RC = [["", ""], [", the rest of the set-up another {r}", ", de rest van de opstelling nog eens {r}"], [", the rest of the set-up gave {r} back", ", de rest van de opstelling gaf {r} terug"]];
  const W = [["your picks", "je keuzes"], ["the picks", "de keuzes"]];
  Object.values(S).forEach(([g, c]) => { RG.forEach(([e, n]) => SEN.push([`${g[0]}${e}.`, `${g[1]}${n}.`])); W.forEach(([we, wn]) => RC.forEach(([e, n]) => SEN.push([`${c[0]}${we} cost {n} pp${e}.`, `${c[1]}${wn} kostten {n} pp${n}.`]))); }); }
export const NL_W49 = [
  ["The board after the set-up with the 15 best spots of the empty board, A to O", "Het bord na de opstelling met de 15 beste plekken van het lege bord, A tot O"],
  ["The top 15 of the empty board: not checked for this game.", "De top 15 van het lege bord: niet gemeten voor dit spel."],
  ["The top 15 of the empty board follows when the check is done.", "De top 15 van het lege bord volgt als de meting klaar is."],
  ["on your turn: {x}", "op jouw beurt: {x}"], ["on {y}’s turn: {x}", "op de beurt van {y}: {x}"],
  ["your pick {n}", "jouw keuze {n}"], ["best free spot", "beste vrije plek"], ["Best free spot", "Beste vrije plek"],
  ["Best free spot: not checked for this pick", "Beste vrije plek: niet gemeten voor deze keuze"], ["Best free spot: still being checked", "Beste vrije plek: wordt nog gemeten"],
  ["Your picks, on your turn", "Jouw keuzes, op jouw beurt"], ["{x}’s picks, on their turn", "Keuzes van {x}, op hun beurt"],
  ["Win chance at the moment of each pick, against the best spot still free then.", "Winkans op het moment van elke keuze, tegen de beste plek die toen vrij was."],
  ["Tile numbers are dice numbers. Dots = how often that number rolls (more dots, more income). Win chance also counts the resource mix and room to expand, not only dots.", "Getallen op de tegels zijn dobbelgetallen. Stippen = hoe vaak dat getal valt (meer stippen, meer inkomen). Winkans telt ook de mix van grondstoffen en ruimte om uit te breiden mee, niet alleen stippen."],
  ["A to O: the 15 best spots of the empty board (A = the best). Ring: who took it.", "A tot O: de 15 beste plekken van het lege bord (A = de beste). Ring: wie deze nam."],
  ["the empty board, top 15", "het lege bord, top 15"], ["Top {n} spots of the empty board", "Top {n} plekken van het lege bord"],
  ["Before anyone placed: the win chance of a first settlement on each spot, played out for you (you picked first).", "Voordat iemand iets plaatste: de winkans van een eerste dorp op elke plek, doorgerekend voor jou (jij koos als eerste)."],
  ["Before anyone placed: the win chance of a first settlement on each spot, played out for {x} (who picked first).", "Voordat iemand iets plaatste: de winkans van een eerste dorp op elke plek, doorgerekend voor {x} (die als eerste koos)."],
  ["Striped: the model’s estimate.", "Gestreept: de schatting van het model."],
  ["gold: nobody took it", "goud: niemand nam deze"], ["colour: who took it (1 = their first pick, 2 = their second)", "kleur: wie deze nam (1 = hun eerste keuze, 2 = hun tweede)"],
  ["Where everyone started", "Waar iedereen begon"], ["outside top {n}", "buiten top {n}"], ["nobody took it", "niemand nam deze"],
  ["One frame for the whole card: the empty board before anyone placed. The letters A to O are the same on the board, on the columns and in the chips.", "Eén kader voor de hele kaart: het lege bord voordat iemand iets plaatste. De letters A tot O zijn dezelfde op het bord, bij de staven en in de knoppen."],
  ["Gold: played out many times. Striped: the model’s quick estimate, a few points either way.", "Goud: vaak doorgerekend. Gestreept: de snelle schatting van het model, een paar punten meer of minder."],
  ["Slide along the columns to see each spot on the board; tap the board or a chip to find a spot.", "Schuif langs de staven om elke plek op het bord te zien; tik op het bord of een knop om een plek te vinden."],
  ["free spot {n} on that turn", "vrije plek {n} op die beurt"],
  ["Top 5 free spots on your turn", "Beste 5 vrije plekken op jouw beurt"], ["Top 5 free spots on that turn", "Beste 5 vrije plekken op die beurt"],
  // w49 R2
  ["Seat &amp; board", "Startpositie"], ["Seat & board", "Startpositie"], ["How does this add up", "Hoe is dit berekend"],
  ["After set-up: once everyone has placed. Both compared with an equal chance of {b}.", "Na opstelling: als iedereen geplaatst heeft. Beide vergeleken met een gelijke kans van {b}."],
  ["Best free:", "Beste vrije plek:"],
  // w49 R3
  ["Start position", "Startpositie"], ["on your turn", "op jouw beurt"], ["on their turn", "op hun beurt"],
  ["Start position: your win chance on your turn, just before your first pick.", "Startpositie: je winkans op jouw beurt, vlak voor je eerste keuze."],
  ["Start position: the win chance on their turn, just before the first pick.", "Startpositie: de winkans op hun beurt, vlak voor de eerste keuze."],
  ["Picks: points of win chance (pp) lost on your turn, against the best free spot.", "Keuzes: procentpunten winkans (pp) verloren op jouw beurt, vergeleken met de beste vrije plek."],
  ["Picks: points of win chance (pp) lost on their turn, against the best free spot.", "Keuzes: procentpunten winkans (pp) verloren op hun beurt, vergeleken met de beste vrije plek."],
  ["Strong seat, but your picks cost {n} points of win chance.", "Sterke zitplaats, maar je keuzes kostten {n} procentpunten winkans."], ["Strong seat, but the picks cost {n} points of win chance.", "Sterke zitplaats, maar de keuzes kostten {n} procentpunten winkans."],
  ["Ordinary seat; your picks cost {n} points of win chance.", "Gewone zitplaats; je keuzes kostten {n} procentpunten winkans."], ["Ordinary seat; the picks cost {n} points of win chance.", "Gewone zitplaats; de keuzes kostten {n} procentpunten winkans."],
  ["Weak seat, and your picks cost {n} points of win chance.", "Zwakke zitplaats, en je keuzes kostten {n} procentpunten winkans."], ["Weak seat, and the picks cost {n} points of win chance.", "Zwakke zitplaats, en de keuzes kostten {n} procentpunten winkans."],
  ["{x}: {a} on the empty board, {b} on your turn", "{x}: {a} op het lege bord, {b} op jouw beurt"], ["{x}: {a} on the empty board, {b} on {y}’s turn", "{x}: {a} op het lege bord, {b} op de beurt van {y}"],
  ["{x}: {a} on the empty board and on your turn", "{x}: {a} op het lege bord en op jouw beurt"], ["{x}: {a} on the empty board and on {y}’s turn", "{x}: {a} op het lege bord en op de beurt van {y}"],
  ["Others had already built.", "Anderen hadden al gebouwd."], ["Where everyone started, on the empty board", "Waar iedereen begon, op het lege bord"],
  ["Top 5", "Beste 5 plekken"], ["Top 5 spots for pick {n}", "Beste 5 plekken voor keuze {n}"],
  // w49 R4
  ["outside top {n}, win chance {n2}%", "buiten top {n}, winkans {n2}%"], ["Win chance of a first settlement per spot.", "Winkans van een eerste dorp per plek."],
  ["Empty board: {x} {a}, {y} {b}.", "Leeg bord: {x} {a}, {y} {b}."], ["Empty board: {x} {a}.", "Leeg bord: {x} {a}."],
  ["The same on your turn.", "Hetzelfde op jouw beurt."], ["The same on their turn.", "Hetzelfde op hun beurt."],
  ["The same on your turn: nobody had built yet.", "Hetzelfde op jouw beurt: nog niemand had gebouwd."], ["The same on their turn: nobody had built yet.", "Hetzelfde op hun beurt: nog niemand had gebouwd."],
  ["Outside top {n}", "Buiten top {n}"],
  // w49 R5
  ["Rest of set-up", "Rest van de opstelling"],
  ["Rest of set-up: the others’ picks, a re-check of your pick 2, estimate drift.", "Rest van de opstelling: de keuzes van anderen, een hercontrole van je keuze 2, schattingsverschil."],
  ["Rest of set-up: the other picks, a re-check of pick 2, estimate drift.", "Rest van de opstelling: de andere keuzes, een hercontrole van keuze 2, schattingsverschil."],
  ["After set-up: once everyone has placed. An equal chance is {b}.", "Na opstelling: als iedereen geplaatst heeft. Een gelijke kans is {b}."],
  ["Close to best", "Dicht bij de beste"], ["Weaker pick", "Zwakkere keuze"],
  ["Higher on your turn than on the empty board: others’ settlements changed the board.", "Hoger op jouw beurt dan op het lege bord: de dorpen van anderen veranderden het bord."],
  ["Higher on their turn than on the empty board: others’ settlements changed the board.", "Hoger op hun beurt dan op het lege bord: de dorpen van anderen veranderden het bord."],
  ["Lower on your turn than on the empty board: others’ settlements changed the board.", "Lager op jouw beurt dan op het lege bord: de dorpen van anderen veranderden het bord."],
  ["Lower on their turn than on the empty board: others’ settlements changed the board.", "Lager op hun beurt dan op het lege bord: de dorpen van anderen veranderden het bord."],
  ["Different on your turn than on the empty board: others’ settlements changed the board.", "Anders op jouw beurt dan op het lege bord: de dorpen van anderen veranderden het bord."],
  ["Different on their turn than on the empty board: others’ settlements changed the board.", "Anders op hun beurt dan op het lege bord: de dorpen van anderen veranderden het bord."],
  ["Gold: free · colour: taken (1st or 2nd pick)", "Goud: vrij · kleur: genomen (1e of 2e keuze)"],
  // w49 R6
  ["Best 5 spots", "Beste 5 plekken"], ["Best 5 spots for pick {n}", "Beste 5 plekken voor keuze {n}"], ["How is this worked out", "Hoe is dit berekend"],
  ["Best 5 free spots on your turn", "Beste 5 vrije plekken op jouw beurt"], ["Best 5 free spots on that turn", "Beste 5 vrije plekken op die beurt"],
  ["Already taken or next to a settlement: {x}.", "Al bezet of naast een dorp: {x}."],
  ["Still free, but worth less on your turn:", "Nog vrij, maar minder waard op jouw beurt:"], ["Still free, but worth less on their turn:", "Nog vrij, maar minder waard op hun beurt:"],
  ["The rest of the set-up cost {r} pp.", "De rest van de opstelling kostte {r} pp."], ["The rest of the set-up cost another {r} pp.", "De rest van de opstelling kostte nog eens {r} pp."],
  ["The rest of the set-up gave {r} pp back.", "De rest van de opstelling gaf {r} pp terug."],
  ...SEN,
];
