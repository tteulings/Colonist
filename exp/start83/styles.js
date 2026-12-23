// w83 mockup: the same drawing (variant A) in the five board styles: only the colours, houses and boat come from the style.
import { THEMES } from "../../src/themes/manager.js";
import { thumbA } from "./thumbs-a.js";
const mix = (a, b, k) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("");
const tri = (c) => [c, mix(c, "#1C2A2A", 0.26), mix(c, "#FFFFFF", 0.36)];
const S = THEMES.A, pal = (wood, sheep, wheat, brick, ore, desert, sea, sand) => ({ ...S.palette, forest: tri(wood), cypress: tri(mix(wood, "#1C2A2A", 0.12)), olive: tri(mix(wood, sheep, 0.4)), pasture: tri(sheep), wheat: tri(wheat), terra: tri(brick), slate: tri(ore), desert: tri(desert), sea0: mix(sea, "#0A2A3A", 0.2), sea1: sea, sea2: mix(sea, "#FFFFFF", 0.18), sand });
const COL = {
  A: null, B: pal("#5E9F58", "#B3D671", "#F2C552", "#E27F57", "#94A5C0", "#F1DCA6", "#4FA3B5", "#E6D8B8"), C: pal("#77B347", "#B7D257", "#F5C02E", "#C8502A", "#8FA3B4", "#F1D6A4", "#2E9FAC", "#FBF1DC"),
  classic: pal("#4A7C3F", "#7EC850", "#D9BC52", "#C66536", "#8B96A8", "#D6C28E", "#2A6A88", "#D8C38C"), paper: pal("#3F7A48", "#A9CD6A", "#EFBE45", "#D4734E", "#929DB1", "#E7CD97", "#52AFC0", "#E9CC8F"),
};
export const STYLES = [["A", "Zonnig eiland"], ["paper", "Papier"], ["B", "Houten bordspel"], ["C", "Silhouet"], ["classic", "Klassiek"]];
export function styled(id, map) {
  const T = THEMES[id]; return thumbA(map, { palette: COL[id] || S.palette, pieces: T.pieces?.settlement ? T.pieces : S.pieces, pc: id === "classic" ? S.pc : T.pc, seatKeys: S.seatKeys, sea: { ship: (T.sea?.ship || S.sea.ship) } }, { uid: id });
}
