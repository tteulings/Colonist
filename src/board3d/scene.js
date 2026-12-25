// w81 3D board: the board you can turn and zoom. createBoard3D(canvas, options) draws a position (set) and keeps nothing of the game: it only reads the
// plain object it gets. Few draw calls: what stands still is one mesh, what repeats is instanced. A new position rebuilds only the tiles it touches.
//   position: { key, hexes: [{ id, x, z, resource, number, lake, nodes, edges }], nodes: [{ id, x, z, owner, structure, neighbors, adjacentHexes }],
//               edges: [{ id, nodes, hexIds, owner, ship }], ports: [{ edgeId, type }], robber, pirate, seats: [{ base, dark, light, line }] }  (hex size = 1)
//   options:  { yaw, calm(), onTap({ x, z }), onMove(), onSlow(), onLost(), pad: { x, top, bottom } or a function (css px kept free round the island), manual, traffic(t, dt) }
//   style (optional): "world" = a realistic landscape seen from the air (./world.js) instead of the living island; level: "full" or "light".
//   style (optional): "table" = cardboard and wood on a table instead of the living island. Needs kit: the module ./table.js, tiles: its painted prints (loadTiles), avoid(): boxes of
//     the page where no dice may lie, level: "full" | "light" | a number of exposures, onLight(): this phone turned out to need the lighter level.
//   traffic (optional) drives the wagons and boats from outside, e.g. the living board's own simulation: { wagons: [{ seat, x, z, ang, s }], boats: [{ x, z, ang, seat }] }.
import { WebGLRenderer, Scene, PerspectiveCamera, Color, Mesh, InstancedMesh, MeshBasicMaterial, ShaderMaterial, DirectionalLight, HemisphereLight, PCFShadowMap, SRGBColorSpace, NoToneMapping, Vector3, Matrix4, Vector4, CircleGeometry, AdditiveBlending, Raycaster, Plane, Vector2, PlaneGeometry, BufferGeometry, Float32BufferAttribute } from "../vendor/three-board3d.js";
import { Batch, M, rng, col, mixc, box, cyl, gable, joined, outlineGeo, SEAT, WINDOW, LAMP, robberGeo, wagonGeo, wheelGeo, legGeo, WHEELS, LEGS, WHEEL_R, barrel, crate, boatGeo, sheepGeo, pineGeo, treeGeo, grainGeo, grainFarGeo, wakeGeo, dolphinGeo, splashGeo, birdGeo } from "./geo.js";
import { placeGeos, layoutPlace, sideAngles, flagAt, RADIUS, hillY, villagerGeo, henGeo, sailGeo, headWheelGeo, flagGeo } from "./places.js";
import { makeTerrain, isLand, clamp, smooth, TOP } from "./terrain.js";
import { U, boardMaterial, outlineMaterial } from "./material.js";
import { makeWorld } from "./world.js";
import { makeFireworks } from "./fireworks.js"; // w106 New Year's Eve: now and then a burst over the sea
import { look as seasonLook } from "../themes/season.js";
import { plant, berth } from "./world-land.js";
import { townGeos, layoutTown, flagTop, roadGeos, pine, leaf, bush, rock, bale, nugget } from "./world-town.js";
import { hullGeo, sailOf, YARD } from "./world-ships.js";
import { makeSea, openBand } from "./sea.js";
import { makeHerd, makeBirds, makeTrips, openPart, scare, carry, smoking } from "./herd.js";
import { cardMaterial, cardGeo, makeAtlas, glowTexture } from "./labels.js";
import { TAKES, FADE, wallsOf, roofOf, roundOf, scaffold, slot, house as built, rises, leaves, flagUp, stretches, lands, sailsIn } from "./raise.js";

const TAU = Math.PI * 2, PUFF = 6, ROAD = 0.07, IVORY = 0.9375, RIM = new Color().setRGB(0.95, 0.95, 0.95) /* the ring round his ships */; // IVORY: the white player in the world look (see world.js, piece())
export function createBoard3D(canvas, opt = {}) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }); // throws when there is no WebGL
  let dpr = Math.min(devicePixelRatio || 1, opt.level === "light" ? 1.5 : 2), W = 1, H = 1, night = false, dirty = true, clock = 3, dead = false;
  const calm = opt.calm || (() => false), scene = new Scene(), u = U(), HOME = { yaw: opt.yaw ?? 0, el: 0.84 }, off = new AbortController(), trash = [], own = (o) => { trash.push(o); return o; };
  renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap; renderer.shadowMap.autoUpdate = false; // shadows are baked when the position changes; what moves has a soft blob
  const born = { value: new Vector4(0, 0, 0, 1) }, RISING = "if (uBorn.z > 0. && distance(position.xz, uBorn.xy) < uBorn.z && position.y > .165) transformed.y = mix(.15, position.y, uBorn.w);";
  const sun = new DirectionalLight("#fff", 1), sky = new HemisphereLight("#fff", "#fff", 1);
  const world = opt.style === "world" ? makeWorld(renderer, { own, level: opt.level, home: HOME, sun }) : null, dress = (extra = "", o) => (world ? world.piece(u.uFar, u.uNight, extra, o) : own(boardMaterial(u, extra)));
  const mat = dress(), decorMat = dress(RISING), line = own(outlineMaterial(u));
  if (world) { decorMat.uniforms.uBorn = born; decorMat.vertexShader = "uniform vec4 uBorn;\n" + decorMat.vertexShader; } else { const f = decorMat.onBeforeCompile; decorMat.onBeforeCompile = (s) => { f(s); s.uniforms.uBorn = born; s.vertexShader = "uniform vec4 uBorn;\n" + s.vertexShader; }; decorMat.customProgramCacheKey = () => "b3d-decor"; }
  const flagMat = dress("float fw = position.x * 7.; transformed.z += sin(position.x * 48. - uT * 6. + instanceMatrix[3].x) * .016 * fw; transformed.y -= position.x * .12 + sin(position.x * 30. - uT * 5.) * .004 * fw;"); if (!world) { flagMat.customProgramCacheKey = () => "b3d-flag"; mat.customProgramCacheKey = () => "b3d"; } line.customProgramCacheKey = () => "b3d-line";
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 2.5; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.025; scene.add(sun, sky);
  const sea = own(world ? world.sea : makeSea()); sea.mesh.renderOrder = 0.5; /* after the land, so that the water under the island costs nothing; before the light rims, which write no depth */ scene.add(sea.mesh);
  const landMat = own(boardMaterial(u)); { const f = landMat.onBeforeCompile; landMat.onBeforeCompile = (s) => { f(s); sea.onSand(s); }; landMat.customProgramCacheKey = () => "b3d-land"; }

  // ── pools: one shape, any number of instances ──
  const white = new Color(1, 1, 1), hidden = new Matrix4().makeScale(0, 0, 0), INK = new Color("#4A4234"), rimOf = (c) => (c && c.r > 0.99 && c.g > 0.99 && c.b > 0.99 ? INK : white); // w104 living island: the light line round the pieces is dark round the white player's
  function pool(geo, m = mat, { cast = false, order = 0, shadow = true } = {}) {
    own(geo); let mesh = null, cap = 0; const P = {
      get mesh() { return mesh; }, on: true, n: 0,
      size(n) { if (n > cap || !mesh) { if (mesh) { scene.remove(mesh); mesh.dispose(); } cap = Math.max(4, Math.ceil(n * 1.4)); mesh = new InstancedMesh(geo, m, cap); mesh.frustumCulled = false; mesh.castShadow = cast; mesh.receiveShadow = shadow; mesh.renderOrder = order; if (m !== line || !world) mesh.setColorAt(0, white); scene.add(mesh); } P.n = mesh.count = n; P.show(); },
      show() { if (mesh) mesh.visible = P.on && P.n > 0; }, at(i, mm, c) { mesh.setMatrixAt(i, mm); if (c && mesh.instanceColor) mesh.setColorAt(i, c); }, done(c) { mesh.instanceMatrix.needsUpdate = true; if (c && mesh.instanceColor) mesh.instanceColor.needsUpdate = true; },
      fill(list) { P.size(list.length); list.forEach((o, i) => P.at(i, o.m, m === line && !world ? rimOf(o.c) : o.c || white)); P.done(true); }, free() { if (mesh) mesh.dispose(); },
    }; pools.push(P); return P;
  }
  const pools = [], G = world ? townGeos() : placeGeos(), near = {}, far = {}, both = {}, rims = {}, detail = {};
  const LINE = { order: 1, shadow: false }, OVER = { order: 2, cast: true };
  Object.entries(G.near).forEach(([k, g]) => { near[k] = pool(g, mat, OVER); far[k] = pool(G.far[k], mat, OVER); rims[k] = pool(outlineGeo(G.far[k]), line, LINE); });
  Object.entries(G.both).forEach(([k, g]) => { both[k] = pool(g, mat, OVER); rims[k] = pool(outlineGeo(g), line, LINE); });
  Object.entries(G.detail).forEach(([k, g]) => { detail[k] = pool(g, mat, { order: 2 }); });
  // while something is built (./raise.js): the walls, roofs and wood of its houses, and the city wall as it closes; empty, so free of cost, the rest of the time
  const site = world && !world.L.lean ? (() => { const o = { order: 2, cast: true }, W = {}, R = {}, order = roundOf(G.far.wall); ["h0", "h1", "h2", "tower", "hall"].forEach((k) => { W[k] = pool(wallsOf(G.far[k]), mat, o); R[k] = pool(roofOf(G.far[k]), mat, o); }); W.wall = pool(order, mat, o); return { walls: W, roof: R, order, wood: pool(scaffold(), mat, { order: 2 }) }; })() : null;
  const cottages = [pool(G.near.h1.clone(), mat, { cast: true }), pool(G.far.h1.clone(), mat, { cast: true })];
  const paved = world && roadGeos(), DECK = world ? 0.014 : 0.062, roadGeo = paved ? paved[0] : (() => { const b = new Batch(), w = ROAD, t = 0.062, q = 0.05, f = (a, c, d, e, s) => b.quad(a, c, d, e, col("#fff").clone().multiplyScalar(s), SEAT); f([-0.5, t, q], [0.5, t, q], [0.5, t, -q], [-0.5, t, -q], 1); [1, -1].forEach((s) => { const A = [-0.5 * s, 0, s * w], B = [0.5 * s, 0, s * w], C = [0.5 * s, t, s * q], D = [-0.5 * s, t, s * q]; f(A, B, C, D, 0.72); const E = [-0.5 * s, -0.09, s * w], F = [0.5 * s, -0.09, s * w]; f(E, F, B, A, 0.6); }); return b.build(); })();
  const jointGeo = paved ? paved[1] : (() => { const b = new Batch(); b.add(cyl(0.05, ROAD, 0.062, 12), M(0, 0.031, 0), (x, y) => (y > 0.03 ? 1 : 0.72), SEAT); b.add(cyl(ROAD, ROAD, 0.09, 12), M(0, -0.045, 0), 0.6, SEAT); return b.build(); })();
  const roadMat = world ? dress("", { paved: true }) : mat, roads = pool(roadGeo, roadMat, OVER), joints = pool(jointGeo, roadMat, OVER), tips = world && pool(paved[2], roadMat, OVER), roadRim = pool(outlineGeo(roadGeo), line, LINE), jointRim = pool(outlineGeo(jointGeo), line, LINE);
  let marks = null; const thief = pool(robberGeo(), mat, OVER), rimGrow = { value: 0.02 }, rimLine = world ? own(outlineMaterial({ ...u, uGrow: rimGrow })) : line, thiefRim = pool(outlineGeo(robberGeo()), rimLine, LINE); rimLine.customProgramCacheKey = line.customProgramCacheKey;
  const P = { pines: pool(pineGeo(), mat, { cast: true }), trees: pool(treeGeo(), mat, { cast: true }), grain: pool(grainGeo()), grainFar: pool(grainFarGeo()), sheep: pool(sheepGeo(), world ? dress("", { cold: true }) : mat), sails: pool(sailGeo()), wheels: pool(headWheelGeo()), flags: pool(flagGeo(), flagMat), folk: pool(villagerGeo()), hens: pool(henGeo()), wagons: pool(wagonGeo()), wagonWheels: pool(wheelGeo()), legs: pool(legGeo()), boats: pool(boatGeo()) }, fleet = world ? { hull: pool(hullGeo(), mat, { order: 2 }), sail: pool(sailOf(false), dress("if (mk > .5 && mk < 1.5 && abs(tn.r - .9375) + abs(tn.b - .9375) < .003) vC = vec3(1.22, 1.22, 1.24); /* the white player: really white cloth */"), { order: 2 }), black: pool(sailOf(true), mat, { order: 2 }) } : null;
  const birdMat = dress("transformed.y += abs(position.z) * sin(uT * 12. + instanceMatrix[3].x * 7.) * .75;"); if (!world) birdMat.customProgramCacheKey = () => "b3d-bird"; P.birds = pool(birdGeo(), birdMat, { shadow: false });
  const SWAY = "vec3 lp = position * 62. + instanceMatrix[3].xyz * 41.; transformed += normalize(vec3(position.x, .02, position.z) + 1e-5) * (sin(lp.x + 1.7 * sin(lp.z)) * sin(lp.y * 1.2 + lp.z) + .6 * sin(lp.z * 1.9 + lp.y)) * .0068; float sw = position.y * position.y; transformed.x += sin(uT * 1.3 + instanceMatrix[3].x * 3. + instanceMatrix[3].z * 2.) * .16 * sw; transformed.z += cos(uT * 1.1 + instanceMatrix[3].x * 2.) * .10 * sw;", lean = !!world?.L.lean, leafy = world && dress(SWAY, { leafy: true }), needles = world && dress(SWAY.replace(".0068", ".0030"), { leafy: true, whole: true }), halos = world && pool(new CircleGeometry(1, 28).rotateX(-Math.PI / 2), world.haloMat, { order: 0.8, shadow: false }), wild = world ? { pine: pool(pine(true), needles, { cast: true }), leaf: pool(leaf(true), leafy, { cast: true }), bush: pool(bush(), leafy, { cast: true }), rock: pool(rock(), dress("vec3 lp = position * 70. + instanceMatrix[3].xyz * 41.; transformed += normalize(position + 1e-5) * sin(lp.x + 1.6 * sin(lp.y)) * sin(lp.z * 1.3 + lp.y) * .0055;", { cold: true, rocky: true }), { cast: true }), bale: pool(bale(), mat), gold: pool(nugget(), dress("", { cold: true, gold: true }) /* no candlelight on it at night */, { cast: true }) } : null;
  const rich = world && !lean ? { pine: pool(pine(false), needles, { cast: true }), leaf: pool(leaf(false), leafy, { cast: true }) } : null, woods = {}; // full trees: close up, on the tiles in sight
  const foliage = (ids) => { if (rich) Object.keys(rich).forEach((k) => { const x = [], y = []; (woods[k] || []).forEach((o) => (ids?.has(o.h) && !world.lite ? x : y).push(o)); rich[k].fill(x); wild[k].fill(y); }); };
  if (world) [...Object.values(rims), roadRim, jointRim, thiefRim].forEach((p) => { p.on = p === thiefRim || (!lean && (p === roadRim || p === jointRim)); });
  const herd = makeHerd((h, x, z) => T.roam(h, x, z)), birds = makeBirds(), trips = makeTrips(); let since = 9, later = []; // seconds since something last set off by itself; answers that wait until the board is in sight
  const tone = (o, n) => { const e = o.m.elements, w = Math.sin(e[12] * 47.3 + e[14] * 31.7) * 0.5 + Math.sin(e[12] * 2.3 - e[14] * 1.9) * 0.5, k = n === "leaf" ? 0.24 : n === "rock" || n === "bale" ? 0.05 : n === "gold" ? 0.02 : 0.12; const t = o.t * (o.h === B.robber ? 0.5 : 1); return new Color(t * (1 + k * w), t, t * (1 - k * 0.6 * w)); }; // no two trees of one green
  const GAP = 1.6, soon = (f, s) => { if (s > 0 && !calm()) later.push({ s, f }); else f(); };
  const blobGeo = new CircleGeometry(1, 12); blobGeo.rotateX(-Math.PI / 2); const blobMat = own(new MeshBasicMaterial({ color: "#0F2A2A", transparent: true, opacity: 0.24, depthWrite: false })), blobs = pool(blobGeo, blobMat, { order: 3, shadow: false });
  const wakeMat = own(new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: sea.u.uT, uDark: sea.u.uDark }, vertexShader: "varying vec2 vUv; varying vec3 vP; void main(){ vUv = vec2(1. - uv.x, uv.y * 2. - 1.); vP = (instanceMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }", fragmentShader: `varying vec2 vUv; varying vec3 vP; uniform float uT, uDark;
    void main(){ float u = vUv.x, v = abs(vUv.y), arm = .06 + .86 * pow(u, .72), k = v - arm, // two arms that open and thin out, short cross waves between them, broken foam behind the stern
        line = smoothstep(-.1, -.02, k) * (1. - smoothstep(0., .05, k)) * smoothstep(.05, .22, u) * (.55 + .45 * sin(u * 34. + sin(vP.x * 23.) * 1.5)),
        cross_ = smoothstep(.55, .95, sin(u * 40. - v * v * 9. - uT * 3.)) * (1. - smoothstep(arm - .12, arm, v)) * smoothstep(.08, .3, u) * .42,
        churn = (1. - smoothstep(.03, .11, v)) * (1. - smoothstep(.05, .34, u)) * (.55 + .45 * sin(vP.x * 60. + sin(vP.z * 71.) * 2.));
      gl_FragColor = vec4(vec3(.93, .99, .97) * mix(.55, 1., uDark), clamp(line * .85 + cross_ * .5 + churn * .8, 0., 1.) * pow(1. - u, 1.1) * smoothstep(0., .04, u)); }` })), wakes = pool(wakeGeo(), wakeMat, { order: 1, shadow: false });
  const ringMat = own(new MeshBasicMaterial({ color: "#F2FCF8", transparent: true, opacity: 0, depthWrite: false })), rings = pool(splashGeo(), ringMat, { order: 1, shadow: false }), dolphins = pool(dolphinGeo());
  const puffTex = own(glowTexture([[0, "rgba(255,255,255,.75)"], [0.5, "rgba(255,255,255,.34)"], [1, "rgba(255,255,255,0)"]])), smokeU = { map: { value: puffTex }, uC: { value: new Color("#fff") }, uA: { value: 0.7 } };
  const smoke = pool(new PlaneGeometry(1, 1), own(new ShaderMaterial({ transparent: true, depthWrite: false, uniforms: smokeU, vertexShader: "varying vec2 vUv; varying float vA; void main(){ vUv = uv; vA = instanceMatrix[0][1]; vec4 p = viewMatrix * vec4(instanceMatrix[3].xyz, 1.); p.xy += position.xy * instanceMatrix[0][0]; gl_Position = projectionMatrix * p; }", fragmentShader: "varying vec2 vUv; varying float vA; uniform sampler2D map; uniform vec3 uC; uniform float uA; void main(){ float a = texture2D(map, vUv).a * vA * uA; gl_FragColor = vec4(uC, a);\n#include <colorspace_fragment>\n}" })), { order: 6, shadow: false });
  const fixed = {}, still = (name, geo, m, o = {}) => { let e = fixed[name]; if (!e) { e = fixed[name] = new Mesh(geo, m); e.castShadow = e.receiveShadow = !o.flat; e.renderOrder = o.order || 0; e.frustumCulled = false; scene.add(e); } else { e.geometry.dispose(); e.geometry = geo; } e.visible = !!geo.attributes.position && geo.attributes.position.count > 0; return e; };
  const cards = { lift: { value: 0.3 }, scr: { value: new Vector2(1, 1) }, dim: { value: 1 } }, atlas = makeAtlas(!!world); own(atlas.tex);
  const fw = makeFireworks(scene, { own, order: 8 }); // under the numbers and signs (order 10)
  const labelMat = own(cardMaterial(atlas.tex, cards)), glowTex = own(glowTexture([[0, "rgba(255,196,110,.85)"], [0.35, "rgba(255,170,80,.32)"], [1, "rgba(255,150,60,0)"]])), glowDim = { value: 0.5 }, glowMat = own(cardMaterial(glowTex, { lift: { value: 0 }, scr: cards.scr, dim: glowDim }, { blending: AdditiveBlending, depthTest: true, defines: { PULL: 1 } }));

  const table = opt.style === "table" ? opt.kit.makeTable(renderer, { tiles: opt.tiles, level: opt.level, own, onCost: (ms) => grade(ms) }) : null; if (table) sea.mesh.visible = false;

  // ── the position ──
  let B = null, T = null, tiles = new Map(), S = { sheep: [], chimneys: [], people: [], hens: [], walks: [], signs: [], sails: [], wheels: [], places: [], roads: [] }, extent = 5.2, jobs = [], pawnOn = null, pulse = 0; // pulse: how long the last pictures took (ms); jobs: what is being built right now
  const LILAC = { "#6A3AA8": "#A070DC" }; /* purple at night: on the dark land of the world look nearer to the lilac of the day */ const seatCol = (o) => (B.tint[o] || (B.tint[o] = ((c) => (world && Math.min(c.r, c.g, c.b) > 0.8 ? new Color().setRGB(IVORY, IVORY, IVORY) : c))(col((world && LILAC[B.seats[o].base.toUpperCase()]) || B.seats[o].base)))), roadPts = [];
  /** Shows a position; what changed since the last one is worked out here. */
  function set(p, delay = 0) {
    const fresh = !B || B.key !== p.key; if (fresh) { herd.clear(); birds.clear(); trips.clear(); later = []; S.walks = []; jobs = []; born.value.z = 0; if (B) light([]); } const robberWas = fresh ? null : B.robber, before = fresh ? null : { at: new Map(B.nodes.map((n) => [n.id, n.structure])), road: new Set(B.edges.filter((e) => e.owner != null && (world || !e.ship)).map((e) => e.id + (e.ship ? "s" : ""))), robber: B.robber };
    const shape = p.hexes.map((h) => (h.resource === "sea" ? 0 : h.resource === "fog" ? 2 : 1)).join(""), reshaped = fresh || shape !== B.shape;
    B = Object.assign(fresh ? {} : B, { key: p.key, mist: !!p.mist, robber: p.robber, pirate: p.pirate, bonus: p.bonus || [], seats: p.seats, ports: p.ports, tint: [], shape, seat: (o) => B.seats[o] });
    if (fresh) { B.hexes = p.hexes.map((h) => ({ ...h })); B.nodes = p.nodes.map((n) => ({ ...n })); B.edges = p.edges.map((e) => ({ ...e })); B.big = world && B.hexes.filter(isLand).length > 19 ? 1.15 : 1; /* on the island for 5 and 6 players a village is a little larger */ T = makeTerrain(B, HOME, world && { get land() { return world.land; }, plant: (h, ok) => plant(world.land, h, ok, lean) }); } else { p.hexes.forEach((h, i) => Object.assign(B.hexes[i], { resource: h.resource, number: h.number, lake: h.lake })); p.nodes.forEach((n, i) => Object.assign(B.nodes[i], { owner: n.owner, structure: n.structure })); p.edges.forEach((e, i) => Object.assign(B.edges[i], { owner: e.owner, ship: e.ship })); }
    if (reshaped) { tiles = new Map(); const L = B.hexes.filter((h) => h.resource !== "sea" || B.mist /* one frame all game */), solid = B.hexes.filter((h) => isLand(h) || h.lake); extent = Math.max(3, ...L.map((h) => Math.hypot(h.x, h.z) + 1)); if (!table && seasonLook()?.fireworks && !calm()) fw.warm(renderer, cam); sea.set(solid, extent + 3.6); const e = extent + 1.1; aim(); Object.assign(sun.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 0.5, far: 22 * e / 6.4 }); sun.shadow.camera.updateProjectionMatrix(); }
    if (table) { table.set(B, HOME.yaw, reshaped); S.signs = table.ports.map((q) => ({ type: q.type, x: q.x, z: q.z, x0: q.x, z0: q.z })); S.places = B.nodes.filter((n) => n.structure); renderer.shadowMap.needsUpdate = true; dirty = true; if (fresh) { tween = null; fit(); Object.assign(v, HOME, { d: fitD, ...mid0 }); } return; }
    if (!world) { build(fresh, before, robberWas, reshaped, delay); return; }
    if (fresh) owed = true; world.want(B, extent, ON, !!opt.manual, !fresh && !calm() && (robberWas !== B.robber || !!jobOf("robber")) /* the tile gets dark as the robber lands */); if (!owed && !(opt.manual && reshaped)) build(false, before, robberWas, reshaped, delay);
  }
  let owed = false; // the world look: this board has no land yet (the flat board shows until world.ready)
  const ON = {
    land(all) { still("land", world.mesh, world.landMat); if (B.mist && world.mist.geo !== fixed.mist?.geometry) still("mist", world.mist.geo, world.mist.mat, { flat: true, order: 0.8 }); if (fixed.mist && !B.mist) fixed.mist.visible = false; if (owed) { owed = false; build(true, null, null, true, 0); } else { tiles = new Map(); build(false, null, B.robber, true, 0); } },
    compile: () => { if (opt.manual) return { done: true }; resize(); return world.settle(renderer.compileAsync(scene, cam)); }, warm() { if (!opt.manual) { resize(); life(clock, 0); draw(); } }, ready() { const hid = world.mist.hidden; world.mist.open(calm()); if (hid && !world.mist.hidden) labels(); opt.onReady?.(); dirty = true; ahead(); },
  };
  /** Once, when the board has been up for a moment: the programs for what is not on the table yet (dust, a building site, a city) are made beside the game, so that the first road does not wait for them. */
  let early = false; const ahead = () => { if (early || opt.manual) return; early = true; setTimeout(() => { if (dead) return; pools.forEach((q) => { if (!q.mesh) q.size(0); }); renderer.compileAsync(scene, cam).then(() => { if (!dead) renderer.info.programs?.forEach((q) => q.getUniforms?.()); /* the first look at a program is a wait too */ }, () => 0); }, 1200); };
  /** Everything that stands on the island. */
  function build(fresh, before, robberWas, reshaped, delay) {
    // tiles
    let land = reshaped; const skin = B.seats.map((s) => s.base).join(); B.hexes.forEach((h) => { const k = T.key(h) + skin; if (tiles.get(h.id)?.k !== k) { tiles.set(h.id, { k, ...T.buildTile(h) }); land = true; } });
    const all = [...tiles.values()], gather = (n) => all.flatMap((t) => t[n] || []);
    if (land) {
      if (!world) still("land", joined(all.filter((t) => t.frozen).map((t) => t.frozen[0])), landMat); else Object.keys(wild).forEach((n) => { woods[n] = gather(n).map((o) => ({ m: o.m, h: o.h, c: tone(o, n) })); wild[n].fill(woods[n]); }); still("decor", joined(all.filter((t) => t.frozen).map((t) => t.frozen[1])), decorMat);
      ["pines", "trees", "grain"].forEach((n) => { const l = gather(n).map((o) => ({ m: o.m, h: o.h, c: new Color(o.tint, o.tint, o.tint) })); if (n === "grain") S.grain = l; else P[n].fill(l); });
      S.sheep = gather("sheep"); S.sails = gather("sails"); S.wheels = gather("wheels"); P.sheep.fill(S.sheep.map(() => ({ m: hidden }))); herd.set(S.sheep); P.sails.fill(S.sails.map((m) => ({ m }))); P.wheels.fill(S.wheels.map((m) => ({ m })));
      S.huts = gather("houses");
    }
    if (before) grown(before); if (world && !jobOf("robber")) world.recolour(B); ports(); pieces();
    birds.set(B.hexes.filter((h) => h.resource === "wood" && h.id !== B.robber), S.places); live(); if (!fresh && robberWas !== B.robber) soon(() => robberCame(robberWas), delay); labels(); lod.near = null; renderer.shadowMap.needsUpdate = true; dirty = true;
    if (fresh) { tween = null; kept0 = null; fit(); Object.assign(v, HOME, { d: fitD, ...mid0 }); }
  }
  // ── what lives here answers to the game (never with reduced motion) ──
  const back = () => { const c = 1 / Math.tan(HOME.el); return [Math.sin(HOME.yaw) * c, Math.cos(HOME.yaw) * c]; }; // per unit of height, how much nearer to you something in the air is than the ground it is seen over
  function robberCame(was) {
    herd.calmDown(was); const h = B.hexes[B.robber]; if (calm()) { S.walks.forEach((w) => { w.d = clamp(w.d, w.lo, w.hi); }); return; } if (!h || !isLand(h)) return;
    const x = h.x + T.ROB.x, z = h.z + T.ROB.z; B.hexes.forEach((o) => { if (o.resource === "sheep" && Math.hypot(o.x - h.x, o.z - h.z) < 1.8) herd.flee(o.id, x, z, o === h); }); if (h.resource === "wood") birds.fly(h, x, z, 11, back()); S.walks.forEach(scare); since = -3; dirty = true;
  }
  /** A 7: the sheep run this way and that, the birds go up. */
  function seven(delay = 0) { if (!B || calm() || table) return; soon(() => { herd.scatter(); birds.startle(back()); since = -3; dirty = true; }, delay); }
  /** What is new since the last position gets built before your eyes (./raise.js): at most a few at once, a board that changed more than that is simply there. */
  function grown(before) {
    const quiet = calm(), add = (kind, id, who, o) => { const T = quiet ? FADE : TAKES[kind] * (opt.tempo?.(who ?? null) ?? 1); jobs = jobs.filter((j) => j.key !== o.key); jobs.push({ kind, id, t: 0, T, quiet, over: false, ...o }); }, nodes = B.nodes.filter((q) => q.structure && before.at.get(q.id) !== q.structure), edges = B.edges.filter((e) => e.owner != null && (world || !e.ship) && !before.road.has(e.id + (e.ship ? "s" : "")));
    jobs = jobs.filter((j) => (j.kind === "road" || j.kind === "ship" ? B.edges[j.id].owner != null && !!B.edges[j.id].ship === (j.kind === "ship") : j.kind === "robber" ? j.id === B.robber : B.nodes[j.id].structure === j.kind)); if (nodes.length + edges.length > 6) return;
    nodes.forEach((n) => add(n.structure, n.id, n.owner, { key: `n${n.id}`, was: before.at.get(n.id) }));
    edges.forEach((e) => { const mine = (i) => (B.nodes[i].structure && B.nodes[i].owner === e.owner) || B.edges.some((q) => q !== e && q.owner === e.owner && !q.ship && q.nodes.includes(i) && !edges.includes(q)); add(e.ship ? "ship" : "road", e.id, e.owner, { key: `e${e.id}`, from: !mine(e.nodes[0]) && mine(e.nodes[1]) ? 1 : 0 }); });
    const h = B.hexes[B.robber]; if (before.robber !== B.robber && h && isLand(h) && !quiet) { add("robber", h.id, null, { key: "robber" }); const j = jobs.at(-1); if (pawnOn === h.id) j.t = j.T * 0.52; /* you already saw it there while you chose */ }
  }
  const slim = () => !site || world.lite, jobOf = (key) => jobs.find((j) => j.key === key && !j.over);
  /** A step of the building; when a piece is done its real shape takes over and the shadows are drawn once more. */
  function advance(dt) {
    let done = false, places = false, streets = false, thiefs = false; jobs.forEach((j) => { const was = j.t / j.T, step = j.quiet || j.kind === "road" || j.kind === "ship" ? 0 : j.kind === "robber" ? 1 : pulse > 40 || tween?.swing ? 0 : slim() ? 1 : 2; j.t += dt; if (step && Math.floor(was * step + 0.48) !== Math.floor(j.t / j.T * step + 0.48)) done = true; /* the shadows grow along: three times in all, twice on a light board, only at the end when the pictures come slowly */ if (j.kind === "road") streets = true; else if (j.kind === "robber") thiefs = true; else if (j.kind !== "ship") places = true; if (j.t >= j.T) { j.over = true; if (j.kind !== "ship") done = true; } });
    const n = jobs.findLast((j) => !j.over && !j.quiet && (j.kind === "settlement" || j.kind === "city")), q = n && B.nodes[n.id]; if (q) born.value.set(q.x, q.z, 0.72, smooth(0.15, 1, n.t / n.T)); else born.value.z = 0;
    jobs = jobs.filter((j) => !j.over); if (done) renderer.shadowMap.needsUpdate = true; if (places) refill(); if (streets) lay(); if (thiefs) pawn(); if (!(jobOf("robber")?.t < 0.5 * jobOf("robber")?.T)) world?.recolour(B); dirty = true;
  }
  /** Everything stands, now: the turn went on. */
  function finish() { if (world?.mist.lifting) { world.mist.open(true); labels(); dirty = true; } if (!jobs.length || !B) return; jobs = []; born.value.z = 0; world?.recolour(B); refill(); lay(); pawn(); renderer.shadowMap.needsUpdate = true; dirty = true; }

  function pieces() {
    const L = Object.fromEntries(Object.keys(rims).map((k) => [k, []])), D = { yard: [], market: [] }, view = Math.PI / 2 - HOME.yaw; S.places = B.nodes.filter((n) => n.structure); S.chimneys = []; const flags = [];
    S.places.forEach((n) => {
      n.dirs = sideAngles(n, B.nodes); const parts = (world ? layoutTown : layoutPlace)(n, n.dirs, view, TOP, B.big), base = seatCol(n.owner), roof = [];
      parts.forEach((o) => { const c = base.clone(); if (base.r === IVORY && base.b === IVORY) { /* white stays the one white the material knows */ } else if (o.s > 0) c.lerp(white, o.s * 0.5); else c.multiplyScalar(1 + o.s); (D[o.g] || L[o.g]).push({ m: o.m, c, n: n.id, t: o.t }); if (o.g === "h1" || o.g === "h2") roof.push(o.m); });
      roof.filter((_, i) => i % 3 === n.id % 3).slice(0, n.structure === "city" ? 3 : 1).forEach((m) => { const e = m.elements; S.chimneys.push({ p: S.places.indexOf(n), x: e[12], y: e[13] + 0.18 * e[5], z: e[14] }); });
      if (n.structure === "city") { const f = (world ? flagTop : flagAt)(n, n.dirs, view, TOP); flags.push({ m: M(f[0], f[1], f[2], HOME.yaw + 0.25, 0.9), c: base, n: n.id }); }
    });
    S.parts = { ...L, ...D }; S.now = {}; S.flags = flags; jobs.forEach((j) => (j.kind === "road" || j.kind === "ship" || j.kind === "robber" ? 0 : plans(j))); S.halo = S.places.map((n) => { const k = n.structure === "city" ? 0.47 : 0.38 * B.big; return { m: M(n.x, TOP + 0.004, n.z, n.id, [k, 1, k]), c: seatCol(n.owner) }; }); refill(); smoke.size(S.chimneys.length * PUFF);
    // roads: up to the yard at a place, on to each other at a corner; where two players meet the one who passes through keeps the corner
    const R = [], J = [], E = [], own = B.edges.filter((e) => e.owner != null && !e.ship), at = new Map(); own.forEach((e) => e.nodes.forEach((i) => at.set(i, [...(at.get(i) || []), e.owner]))); roadPts.length = 0;
    const thru = (i, o) => { const l = at.get(i), mine = l.filter((k) => k === o).length; return l.length === mine || mine > 1; };
    own.forEach((e) => {
      const [A, C] = e.nodes.map((i) => B.nodes[i]), dx = C.x - A.x, dz = C.z - A.z, len = Math.hypot(dx, dz), c = seatCol(e.owner), end = (n) => (n.structure ? RADIUS[n.structure] * (n.structure === "city" ? 1 : B.big) - (n.owner === e.owner ? 0.015 : -0.02) : thru(n.id, e.owner) ? 0 : 0.14), a = end(A), b = len - end(C), pt = (d) => [A.x + dx * d / len, A.z + dz * d / len], [mx, mz] = pt((a + b) / 2);
      R.push({ m: M(mx, TOP, mz, -Math.atan2(dz, dx), [b - a, 1, 1]), c, e: e.id, p0: pt(a), p1: pt(b), yaw: -Math.atan2(dz, dx), L: b - a }); [[A, a], [C, b]].forEach(([n, d]) => { if (!n.structure) { const [x, z] = pt(d); if (tips && !thru(n.id, e.owner)) E.push({ m: M(x, TOP, z, -Math.atan2(n.z - z, n.x - x)), c, e: e.id, n: n.id }); else J.push({ m: M(x, TOP - 0.0005, z), c, e: e.id, n: n.id }); } }); [0.1, 0.3, 0.5, 0.7, 0.9].forEach((t) => roadPts.push(pt(t * len)));
    });
    S.roads = R; S.joints = J; S.tips = E; jobs.forEach((j) => { const r = j.kind === "road" && R.find((o) => o.e === j.id); if (r) { j.n = Math.max(3, Math.round(r.L / 0.15)); const [p, q] = j.from ? [r.p1, r.p0] : [r.p0, r.p1]; } }); lay();
    const harbour = new Set(B.ports.map((p) => p.edgeId)), ships = B.edges.filter((e) => e.owner != null && e.ship).map((e) => { const [A, C] = e.nodes.map((i) => B.nodes[i]); let x = (A.x + C.x) / 2, z = (A.z + C.z) / 2; const l = e.hexIds.map((i) => B.hexes[i]).filter((h) => h.resource !== "sea"), yaw = -Math.atan2(C.z - A.z, C.x - A.x) + (A.x > C.x ? Math.PI : 0); if (l.length === 1) { const d = Math.hypot(x - l[0].x, z - l[0].z), o = world ? berth(harbour.has(e.id)) : 0.36; x += (x - l[0].x) / d * o; z += (z - l[0].z) / d * o; } let s = 1.25, near = false; const port = world && l.length === 1 && harbour.has(e.id); if (port) s = 0.86; /* between the two jetties, off the planks and off both corners */ else if (world && l.length === 1) e.nodes.forEach((i, k) => { const bay = e.hexIds.find((q) => B.hexes[q].resource === "sea"); if (B.ports.some((p) => { const o = B.edges[p.edgeId]; return o.nodes.includes(i) && o.hexIds.includes(bay); })) { const o = k ? A : C, n = k ? C : A; x += (o.x - n.x) * 0.13; z += (o.z - n.z) * 0.13; s = 1; near = true; } }); /* a jetty starts at this corner, in the same water: aside */
      return { m: M(x, -0.005, z, yaw, s), x, z, yaw, e: e.id, s, port, near, c: seatCol(e.owner) }; });
    if (B.pirate != null) { const h = { ...B.hexes[B.pirate] }; if (world) B.ports.forEach((p) => { const e = B.edges[p.edgeId], [A, C] = e.nodes.map((i) => B.nodes[i]); if (e.hexIds.includes(B.pirate)) { h.x += (h.x - (A.x + C.x) / 2) * 0.5; h.z += (h.z - (A.z + C.z) / 2) * 0.5; } }); /* off the landing in his waters */ ships.push({ m: M(h.x, -0.005, h.z, 0.4, 1.9), x: h.x, z: h.z, yaw: 0.4, s: 1.7, black: true, c: col(world ? "#17151C" : "#2A2530") }); } S.ships = ships;
    pawn();
  }
  /** The robber: on its tile, or, while the game still asks you to go on, on the tile you chose (there in front of the trees and mountains, which make room for it once it is really there). */
  function pawn() {
    if (table) { table.pieces(B, HOME.yaw, marks?.chosen?.hex ? marks.chosen.id : null); return; }
    const to = marks?.chosen?.hex ? marks.chosen.id : null, h = B.hexes[to ?? B.robber], at = h && isLand(h) ? [{ m: M(h.x + T.ROB.x, T.ground(h, T.ROB.x, T.ROB.z) - 0.01, h.z + T.ROB.z, 0.15, world ? 0.88 : 0.6) }] : [], ahead = to != null && to !== B.robber, gl = renderer.getContext(), job = !ahead && at.length && jobOf("robber"), f = job && lands(job.t / job.T), foot = at.map((o) => o.m.clone()); pawnOn = at.length ? h.id : null;
    if (f) { at[0].m.multiply(lifted.makeScale(1, f.squash, 1)); at[0].m.elements[13] += f.up; }
    if (world) { const l = ahead || !at.length || f?.rim === 0 ? [] : [{ m: M(h.x, TOP + 0.05, h.z, 0, f ? [f.rim, 1, f.rim] : 1) }]; banEdge.fill(l); banRim.fill(l); halos.fill([...(S.halo || []), ...(S.ships || []).map((o) => ({ m: M(o.x, 0.012, o.z, o.yaw, [0.40 * o.s, 1, 0.21 * o.s]), c: o.black ? white : o.c.r === IVORY && o.c.b === IVORY ? RIM : o.c })), ...foot.map((o) => ({ m: M(o.elements[12], o.elements[13] + 0.022, o.elements[14], 0, [0.2, 1, 0.2]), c: white }))]); }
    [thief, thiefRim].forEach((p) => { p.fill(at); if (p.mesh) { p.mesh.onBeforeRender = ahead || world /* nothing breaks its rim */ ? () => gl.depthRange(0, 0.5) : () => {}; p.mesh.onAfterRender = ahead || world ? () => gl.depthRange(0, 1) : () => {}; } });
  }
  /** The order in which one place goes up, and the houses that make way for a city. */
  function plans(j) {
    const n = B.nodes[j.id], city = n.structure === "city", own = Object.entries(S.parts).flatMap(([g, l]) => l.filter((o) => o.n === n.id).map((o) => { o.g = g; return o; })), homes = own.filter((o) => /^h\d$/.test(o.g)); if (city) homes.sort((a, b) => Math.hypot(a.m.elements[12] - n.x, a.m.elements[14] - n.z) - Math.hypot(b.m.elements[12] - n.x, b.m.elements[14] - n.z)); else homes.sort((a, b) => Math.atan2(a.m.elements[14] - n.z, a.m.elements[12] - n.x) - Math.atan2(b.m.elements[14] - n.z, b.m.elements[12] - n.x));
    own.forEach((o) => { o.slot = slot(o, homes.indexOf(o), homes.length, city); }); if (j.quiet) return;
    j.old = city && j.was ? (world ? layoutTown : layoutPlace)({ ...n, structure: "settlement" }, n.dirs, Math.PI / 2 - HOME.yaw, TOP, B.big).filter((o) => /^h\d$/.test(o.g)).map((o) => ({ g: o.g, m: o.m, n: n.id, c: seatCol(n.owner).clone().multiplyScalar(o.s > 0 ? 1 : 1 + o.s) })) : [];
  }
  /** The houses of all places; the ones being built come up piece by piece, or, on a light board, simply rise. */
  const lifted = new Matrix4(), high = (m, y, up = 0) => { const r = m.clone(); if (up) r.multiply(lifted.makeTranslation(0, up, 0)); return r.multiply(lifted.makeScale(1, Math.max(0.001, y), 1)); };
  function refill() {
    const busy = new Map(jobs.filter((j) => !j.over && j.kind !== "road" && j.kind !== "ship" && j.kind !== "robber").map((j) => [j.id, j])), rich = site && !world.lite, W = {}, wood = [], turning = [...busy.values()].findLast((j) => j.kind === "city" && !j.quiet); let round = 1;
    const put = (g, kind, o) => { ((W[g] ||= { walls: [], roof: [] })[kind]).push(o); };
    const list = (k, l) => (busy.size ? l.flatMap((o) => {
      const j = busy.get(o.n), u = j && j.t / j.T; if (!j) return [o]; if (j.quiet) return [{ ...o, c: white.clone().lerp(o.c, u) }]; if (u >= o.slot[1]) return [o];
      if (k === "wall" && rich && j === turning) { round = clamp((u - o.slot[0]) / (o.slot[1] - o.slot[0]), 0, 1); put(k, "walls", o); return []; }
      if (!rich || !site.walls[k]) { if (/^h\d$/.test(k) && j.kind === "settlement") return [{ ...o, m: high(o.m, 0.3 + 0.7 * rises(u, o.slot)) }]; /* the roofs, and with them the colour, are there at once */ return u <= o.slot[0] && o.slot[0] > 0 ? [] : [{ ...o, m: high(o.m, k === "village" || k === "city" ? 0.35 + 0.65 * rises(u, o.slot) : rises(u, o.slot)) }]; }
      const b = built(u, o.slot, k === "tower" || k === "hall"); if (!b.wood && b.p <= 0) return []; const w = b.p >= 1 ? 0 : b.wood; if (w > 0) wood.push({ m: (k === "tower" || k === "hall" ? o.m.clone().multiply(lifted.makeScale(1.55, 2.1 * b.wood, 1.2)) : high(o.m, b.wood)), c: o.c }); if (b.walls > 0) put(k, "walls", { ...o, m: high(o.m, b.walls) }); if (b.roof > 0) put(k, "roof", { ...o, m: high(o.m, b.roof, b.drop) }); return [];
    }) : l);
    const old = [...busy.values()].flatMap((j) => { const y = j.old?.length ? leaves(j.t / j.T) : 0; return y > 0 ? j.old.map((o) => ({ ...o, m: high(o.m, y) })) : []; });
    Object.entries(S.parts).forEach(([k, l]) => { const a = list(k, l); if (old.length) old.forEach((o) => { if (o.g === k) a.push(o); }); if (rims[k]) rims[k].fill(a); if (both[k]) both[k].fill(a); else S.now[k] = a; });
    P.flags.fill(busy.size ? S.flags.flatMap((f) => { const j = busy.get(f.n), k = j && !j.quiet ? flagUp(j.t / j.T) : 1; return k <= 0 ? [] : [k < 1 ? { ...f, m: f.m.clone().multiply(lifted.makeScale(k, k, k)) } : f]; }) : S.flags); lod.near = null;
    if (site) { site.wood.fill(wood); Object.keys(site.walls).forEach((k) => { site.walls[k].fill(W[k]?.walls || []); site.roof[k]?.fill(W[k]?.roof || []); }); site.order.setDrawRange(0, Math.floor(site.order.attributes.position.count / 3 * round) * 3); }
  }
  /** The roads; a new one is laid stretch by stretch from the end that was already yours. */
  function lay() {
    const at = new Map(jobs.filter((j) => j.kind === "road" && !j.over).map((j) => [j.id, j])), tint = (o) => { const j = at.get(o.e); return j?.quiet ? [{ ...o, c: white.clone().lerp(o.c, j.t / j.T) }] : null; }, ends = (l) => (at.size ? l.flatMap((o) => { const j = at.get(o.e); return tint(o) || (j && B.edges[o.e].nodes[j.from] !== o.n ? [] : [o]); }) : l);
    const R = at.size ? S.roads.flatMap((r) => { const j = at.get(r.e); if (!j) return [r]; if (j.quiet) return tint(r); const [p, q] = j.from ? [r.p1, r.p0] : [r.p0, r.p1], k = stretches(j.t / j.T, j.n), bit = (a, b, y) => { const t = (a + b) / 2 / j.n; return { m: M(p[0] + (q[0] - p[0]) * t, TOP + y, p[1] + (q[1] - p[1]) * t, r.yaw, [r.L * (b - a) / j.n, 1, 1]), c: r.c }; }; return [...(k.done ? [bit(0, k.done, 0)] : []), ...k.air.map(([i, y]) => bit(i, i + 1, y))]; }) : S.roads, J = ends(S.joints);
    roads.fill(R); roadRim.fill(R); joints.fill(J); jointRim.fill(J); tips?.fill(ends(S.tips));
  }

  // ── harbours: two jetties to a landing; a place on the harbour adds warehouses on the quay ──
  function ports() {
    const sig = B.ports.map((p) => p.edgeId + p.type + B.edges[p.edgeId].nodes.map((i) => (B.nodes[i].structure || "") + (B.nodes[i].owner ?? "")).join()).join("|") + B.shape + B.seats[0].base; if (sig === B.portSig) return; B.portSig = sig; S.signs = [];
    const b = new Batch(), plank = (A, C) => { const dx = C[0] - A[0], dz = C[1] - A[1], L = Math.hypot(dx, dz), n = Math.round(L / 0.075), y = -Math.atan2(dz, dx); for (let i = 0; i <= n; i += 1) b.add(box(0.06, 0.022, 0.11), M(A[0] + dx * i / n, 0.125, A[1] + dz * i / n, y), i % 2 ? "#B08A5C" : "#9C7850"); [0.35, 0.68, 1].forEach((t) => [-1, 1].forEach((s) => b.add(cyl(0.015, 0.018, 0.22, 5), M(A[0] + dx * t - (dz / L) * s * 0.06, 0.07, A[1] + dz * t + (dx / L) * s * 0.06), "#6E5238"))); };
    // the world look: a light boardwalk from the landing all the way to each corner the harbour serves, over beach and grass, and a round plate on the corner
    const walk = (n, C) => { const dx = C[0] - n.x, dz = C[1] - n.z, L = Math.hypot(dx, dz), r = n.structure ? 0.27 * B.big : 0, k = Math.round((L - r) / 0.07), y = -Math.atan2(dz, dx); for (let i = 0; i <= k; i += 1) { const t = (r + (L - r) * i / k) / L, x = n.x + dx * t, z = n.z + dz * t, g = world.land.at(x, z), up = Math.max(0.128, g + 0.018); b.add(box(0.074, 0.02, 0.112), M(x, up - 0.012, z, y), "#4B3A28"); b.add(box(0.056, 0.02, 0.08), M(x, up, z, y), i % 2 ? "#E4CFA0" : "#D0B584"); if (g < 0.04 && i % 2) [-1, 1].forEach((s) => b.add(cyl(0.015, 0.018, 0.24, 5), M(x - (dz / L) * s * 0.066, 0.05, z + (dx / L) * s * 0.066), "#6E5238")); if (i % 3 === 0) S.ways.push([x, z]); } if (!n.structure) { b.add(cyl(0.094, 0.098, 0.02, 14), M(n.x, TOP + 0.010, n.z), "#3A2D20"); b.add(cyl(0.070, 0.072, 0.02, 14), M(n.x, TOP + 0.016, n.z), "#B48A57"); } };
    S.ways = []; B.ports.forEach((p, q) => {
      const e = B.edges[p.edgeId], [A, C] = e.nodes.map((i) => B.nodes[i]), h = B.hexes[e.hexIds.find((i) => isLand(B.hexes[i])) ?? e.hexIds[0]], mx = (A.x + C.x) / 2, mz = (A.z + C.z) / 2, L = Math.hypot(mx - h.x, mz - h.z), nx = (mx - h.x) / L, nz = (mz - h.z) / L, ex = mx + nx * 0.66, ez = mz + nz * 0.66, rot = -Math.atan2(nx, -nz);
      [A, C].forEach((n) => { if (world) { walk(n, [ex + (n.x - mx) * 0.2, ez + (n.z - mz) * 0.2]); return; } const r = n.structure ? 0.3 : 0.12; plank([n.x + nx * r + (mx - n.x) * 0.08, n.z + nz * r + (mz - n.z) * 0.08], [ex + (n.x - mx) * 0.2, ez + (n.z - mz) * 0.2]); });
      const X = ex + nx * 0.02, Z = ez + nz * 0.02; for (let i = -2; i <= 2; i += 1) b.add(box(0.075, 0.024, 0.2), M(X - nz * i * 0.08, 0.128, Z + nx * i * 0.08, rot), i % 2 ? "#B08A5C" : "#9C7850"); (q % 2 ? barrel : crate)(b, M(X - nz * 0.13, 0.14, Z + nx * 0.13, 0.4), 0.7); crate(b, M(X + nz * 0.12, 0.14, Z - nx * 0.12, 0.8), 0.62);
      [A, C].forEach((n) => { if (!n.structure) return; const roof = mixc("#7E5238", B.seats[n.owner].base, 0.12); [0, 1].slice(0, n.structure === "city" ? 2 : 1).forEach((k) => { const x = n.x + (mx - n.x) * (0.3 + k * 0.34) + nx * 0.36, z = n.z + (mz - n.z) * (0.3 + k * 0.34) + nz * 0.36; b.add(box(0.13, 0.16, 0.1), M(x, 0.1, z, rot), "#B98F66"); b.add(gable(0.115, 0.006, 0.06, 0.145), M(x, 0.178, z, rot + Math.PI / 2), roof); [-1, 1].forEach((f) => b.add(box(0.03, 0.045, 0.104), M(x + Math.cos(rot) * f * 0.03, 0.115, z - Math.sin(rot) * f * 0.03, rot), "#2A2420", WINDOW)); }); });
      b.add(box(0.014, 0.018, 0.014), M(X, 0.2, Z), "#FFE7A6", LAMP); b.add(cyl(0.004, 0.005, 0.07, 4), M(X, 0.165, Z), "#3A4046"); const out = world ? 1.0 : 0.78; S.signs.push({ type: p.type, x: mx + nx * out, z: mz + nz * out, x0: mx + nx * out, z0: mz + nz * out, pier: [ex + nx * 0.02, ez + nz * 0.02], end: [ex + nx * 0.13, ez + nz * 0.13] });
    });
    still("ports", b.build(), decorMat);
  }

  function labels() {
    const list = [...S.signs.map((s) => ({ x: s.x, y: 0.2, z: s.z, w: 0, h: 0, up: 0, u: atlas.at("pany").map((a, i, l) => (i > 1 ? 0 : a + l[i + 2] * (i ? 0.5 : 0.24))) /* one light spot of a sign: the line to a jetty, see clearSigns() */ })), ...S.signs.map((s) => ({ x: s.x, y: 0.22, z: s.z, w: 0.56, h: 0.28, up: 0.25, lim: [0.19, 7.4, 17, 1], u: atlas.at(`p${s.type}`) })), ...B.hexes.filter((h) => h.number && h.resource !== "sea" && h.resource !== "fog" && !(B.mist && world?.mist.waits(h.id))).map((h) => ({ x: h.x, y: TOP + 0.05, z: h.z, w: 0.375, h: 0.375, lim: [0.3, 9.6, 23, 0], u: atlas.at((h.id === B.robber ? "x" : "n") + h.number) })), ...B.bonus.map((i) => { const n = B.nodes[i]; return { x: n.x + 0.2, y: TOP + 0.1, z: n.z + 0.12, w: 0.17, h: 0.17, up: 0.3, lim: [0.13, 7, 12, 0], u: atlas.at("bonus") }; })];
    still("labels", cardGeo(list), labelMat, { flat: true, order: 10 });
    const g = still("glow", cardGeo([...S.places.map((n) => { const c = n.structure === "city"; return { x: n.x, y: TOP + (world && c ? 0.03 : 0.2), z: n.z, w: c ? (world ? 0.72 : 0.95) : 0.55, h: c ? (world ? 0.30 : 0.7) : 0.5, /* in the world look below the castle, so that its light walls stay clear */ up: 0, u: [0, 0, 1, 1] }; }), ...S.signs.map((s) => ({ x: s.x, y: 0.15, z: s.z, w: 0.5, h: 0.4, up: 0, u: [0, 0, 1, 1] }))]), glowMat, { flat: true, order: 5 }); g.visible = night && g.visible; if (W > 1) clearSigns();
  }

  // ── the rolled number: a light rim and a little more light on the tiles that pay, as long as on the flat board ──
  const LIT = 2500, litMat = own(new MeshBasicMaterial({ color: "#FFF7DE", transparent: true, opacity: 0, depthWrite: false })), litFill = own(new MeshBasicMaterial({ color: "#FFF3C4", transparent: true, opacity: 0, depthWrite: false, depthTest: false })); let lit = null; // from: when it was first in sight (a slow phone may need a second for that frame, and the light must not be over by then)
  const hexGeo = (r0, r1, y) => { const p = [], at = (r, i) => { const a = (60 * i - 30) * Math.PI / 180; return [Math.cos(a) * r, y, Math.sin(a) * r]; }; for (let i = 0; i < 6; i += 1) { p.push(...at(r1, i), ...at(r0, i + 1), ...at(r1, i + 1)); if (r0) p.push(...at(r1, i), ...at(r0, i), ...at(r0, i + 1)); } const g = new BufferGeometry(); g.setAttribute("position", new Float32BufferAttribute(p, 3)); return g; };
  litMat.side = litFill.side = 2 /* both sides */; const litRim = pool(hexGeo(0.84, 0.95, 0), litMat, { order: 4, shadow: false }), litTop = pool(hexGeo(0, 0.95, 0), litFill, { order: 3, shadow: false });
  /** ids: the tiles; age: how much of the light is already over (ms). */
  function light(ids, age = 0) { if (!B) return; const l = ids.map((i) => B.hexes[i]).filter((h) => h && isLand(h)).map((h) => ({ m: M(h.x, TOP + 0.07, h.z) })), had = dirty; lit = l.length && age < LIT ? { ids: [...ids], from: null, age } : null; if (lit && age < 700 && !calm()) herd.hop(lit.ids); litRim.fill(lit ? l : []); litTop.fill(lit ? l : []); glowLit(); dirty = had || again(); }
  function glowLit() { if (!lit) return; const e = lit.from == null ? lit.age : performance.now() - lit.from, a = e >= LIT ? 0 : calm() ? 1 : (table ? 1 : Math.min(1, e / 300)) * (1 - clamp((e - 1900) / 600, 0, 1)); litMat.opacity = 0.95 * a; litFill.opacity = 0.2 * a; if (e >= LIT) { lit = null; litRim.fill([]); litTop.fill([]); dirty = again() || dirty; } }

  // ── life ──
  function live() {
    S.people = S.places.flatMap((n) => Array.from({ length: n.structure === "city" ? 6 : 3 }, (_, i) => ({ n, i, k: i * 0.37 + rng(n.id * 9)() }))); S.hens = S.places.filter((n) => n.structure !== "city").flatMap((n) => [0, 1].map((i) => ({ n, i, k: rng(n.id * 5 + i)() })));
    P.folk.fill(S.people.map((o) => ({ m: hidden, c: col(["#FFD9A0", "#BFE3F2", "#F6B8B0", "#D9F0B4", "#E3CCF5"][o.i % 5]) }))); P.hens.fill(S.hens.map((o) => ({ m: hidden, c: col(o.k > 0.5 ? "#FFFFFF" : "#D99A5E") })));
    const old = new Map((S.walks || []).map((w) => [w.seat, w])); S.walks = opt.traffic ? [] : walks().map((w) => carry(old.get(w.seat), w)); S.big = B.seats.length > 4 || B.hexes.filter((h) => h.resource !== "sea").length > 27 /* five or six players, or a big board */; S.walks.forEach((w) => { [w.lo, w.hi] = openPart(w); });
    S.sails0 = opt.traffic ? [] : /* two boats, half a circle apart, the same way round at the same speed: they never meet */ [[null, 0.68, 0.5, 0.045], [0, 0.68, 0.5 + Math.PI, 0.045]].map(([o, r, a, k]) => ({ r: extent + r, a, v: k * 5.2 / extent, c: o == null || !B.seats[o] ? col("#F6F1E4") : seatCol(o) })); /* (the boat of nobody: not quite white, so its sail has no dark edge) */
  }
  function walks() { // town to town over one player's roads, the longest such way (own passes: it ends at the first own place)
    const out = []; B.seats.forEach((_, seat) => {
      const adj = new Map(); B.edges.forEach((e) => { if (e.owner === seat && !e.ship) { const [a, b] = e.nodes; adj.set(a, [...(adj.get(a) || []), b]); adj.set(b, [...(adj.get(b) || []), a]); } }); let best = null, left = 3000; const mine = (i) => B.nodes[i].structure && B.nodes[i].owner === seat;
      const go = (path) => { if ((left -= 1) < 0) return; const l = path[path.length - 1]; if (path.length > 1 && mine(l)) { if (!best || path.length > best.length) best = path; return; } if (B.nodes[l].structure && !mine(l)) return; (adj.get(l) || []).forEach((n) => { if (!path.includes(n)) go([...path, n]); }); }; [...adj.keys()].filter(mine).forEach((i) => go([i])); if (!best) return;
      const pts = best.map((i) => [B.nodes[i].x, B.nodes[i].z]), cum = [0]; for (let i = 1; i < pts.length; i += 1) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const shut = best.slice(1).map((n, i) => B.edges.some((e) => e.nodes.includes(n) && e.nodes.includes(best[i]) && e.hexIds.includes(B.robber))); out.push({ seat, pts, cum, L: cum[cum.length - 1], shut });
    }); return out;
  }
  const along = (w, d) => { d = clamp(d, 0, w.L); let i = 0; while (i < w.cum.length - 2 && w.cum[i + 1] < d) i += 1; const t = (d - w.cum[i]) / (w.cum[i + 1] - w.cum[i]), A = w.pts[i], C = w.pts[i + 1]; return [A[0] + (C[0] - A[0]) * t, A[1] + (C[1] - A[1]) * t]; }, mm = new Matrix4();
  /** On the swell: up and down, and rolling and pitching about its own middle. */
  const wind = new Vector3(), afloat = (m, t, i, k = 1) => m.clone().multiply(M(0, (Math.sin(t * 1.25 + i * 2.1) * 0.02 - 0.004) * k, 0, [Math.sin(t * 1.1 + i * 1.7) * 0.15 * k, 0, Math.sin(t * 1.45 + i) * 0.075 * k]));
  // ── now and then a dolphin or a fish jumps in open water you can see (own numbers from the clock, never near a sign, a ship or a tile, hidden ones included) ──
  const JUMP = 19, luck = (n) => { const q = Math.sin(n * 91.7 + 3.1) * 43758.5; return q - Math.floor(q); }; let jump = null;
  function surprise(t, boats) {
    const s = Math.floor((t - 10) / JUMP), e = t - 10 - s * JUMP;
    if (s < 0 || e > 3.4 || calm()) { if (jump) { jump.at = null; dolphins.fill([]); rings.fill([]); } if (s >= 0 && jump?.s !== s) jump = { s, at: null }; return; }
    if (jump?.s !== s) { jump = { s, at: null }; if (e < 0.5) { const P0 = pads(), seas = B.hexes.filter((h) => h.resource === "sea"); for (let k = 0; k < 24 && !jump.at; k += 1) { const a = luck(s * 31 + k) * TAU, r = extent + 0.7 + luck(s * 17 + k * 3) * 1.5, at = k % 2 && seas.length ? seas[Math.floor(luck(s * 13 + k) * seas.length)] : { x: Math.cos(a) * r, z: Math.sin(a) * r }, { x, z } = at; if (openSea(x, z, P0, boats)) jump.at = { x, z, yaw: luck(s + k) * TAU, fish: luck(s * 7) < 0.45 }; } } }
    if (!jump.at) return; const { x, z, yaw, fish } = jump.at, size = fish ? 0.55 : 1.25, len = fish ? 0.34 : 0.8, high = fish ? 0.3 : 0.42, two = fish ? [[0, 0.85]] : [[0, 1.25], [1.45, 1.25]], D = [], R = []; let o = 0;
    two.forEach(([from, dur], n) => { const q = (e - from) / dur, X = x + Math.cos(yaw) * len * n * 1.15, Z = z - Math.sin(yaw) * len * n * 1.15; if (q > 0 && q < 1) { const p = q * 2 - 1; D.push({ m: M(X + Math.cos(yaw) * p * len / 2, (1 - p * p) * high - 0.1, Z - Math.sin(yaw) * p * len / 2, yaw, size).multiply(M(0, 0, 0, [0, 0, -Math.atan(p * high * 4 / len) * 0.8])), c: white }); } [0.08, 0.94].forEach((w, i) => { const g = (q - w) * dur / 0.9; if (g > 0 && g < 1) { R.push({ m: M(X + (i ? 0.5 : -0.5) * Math.cos(yaw) * len, 0.004, Z - (i ? 0.5 : -0.5) * Math.sin(yaw) * len, 0, (0.06 + 0.2 * Math.sqrt(g)) * (fish ? 0.7 : 1)) }); o = Math.max(o, 1 - g); } }); });
    dolphins.fill(D); rings.fill(R); ringMat.opacity = 0.85 * o * (night ? 0.5 : 1);
  }
  function openSea(x, z, p, boats) { const q = new Vector3(x, 0, z).project(cam), X = (q.x + 1) * W / 2, Y = (1 - q.y) * H / 2, far_ = (l, r) => l.every((o) => Math.hypot(o.x - x, o.z - z) > r); return X > 34 && X < W - 34 && Y > p.top + 6 && Y < H - p.bottom - 20 && far_(B.hexes.filter((h) => h.resource !== "sea"), 1.72) && far_(S.signs, 0.95) && far_(boats.map((s) => ({ x: s.m.elements[12], z: s.m.elements[14] })), 1.1); }
  /** w106 where a burst of fireworks may stand now: over the open sea (out of the land and the mist), by preference behind the island at the top of the
   *  screen; whole on the screen, off the bars and buttons, and not over a tile, a harbour sign, a boat or another burst as you see it. The best first. */
  let boatsAt = [];
  function burstSpots(others = []) {
    const solid = B.hexes.filter((h) => h.resource !== "sea"), R = Math.max(2, ...solid.map((h) => Math.hypot(h.x, h.z))), p = pads(), cv = canvas.getBoundingClientRect(), avoid = [...(opt.avoid?.() || [])].map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left - cv.left - 10, r.top - cv.top - 10, r.right - cv.left + 10, r.bottom - cv.top + 10]);
    const hexes = solid.map((h) => { const c = seen(h.x, TOP, h.z), e = seen(h.x + 0.95, TOP, h.z); return [c[0], c[1], Math.hypot(e[0] - c[0], e[1] - c[1])]; }), signs = S.signs.map((q) => seen(q.x, 0.2, q.z)), boats = boatsAt.map(([x, z]) => seen(x, 0.1, z));
    const was = others.map((b) => { const c = seen(b.x, b.y, b.z), t = seen(b.x, b.y + b.r, b.z); return [c[0], c[1], Math.hypot(t[0] - c[0], t[1] - c[1])]; });
    const toward = Math.atan2(-cam.position.z, -cam.position.x), out = [];
    for (const k of [1, 0.8]) { const r = (night ? 1 : 0.74) * k;
      for (let i = -9; i <= 9; i += 1) for (let rr = R + 0.9; rr <= R + 5; rr += 0.45) {
        const a = toward + i * 0.17, x = Math.cos(a) * rr, z = Math.sin(a) * rr, y = TOP + 0.35 + r;
        if (solid.some((h) => Math.hypot(h.x - x, h.z - z) < 0.9 + r * 0.6)) continue;
        const c = seen(x, y, z), t = seen(x, y + r, z), rp = Math.hypot(t[0] - c[0], t[1] - c[1]); if (!(rp > 8)) continue;
        if (c[0] < rp + 8 || c[0] > W - rp - 8 || c[1] < p.top + rp + 6 || c[1] > H - p.bottom - rp - 6) continue;
        if (avoid.some(([x0, y0, x1, y1]) => c[0] + rp > x0 && c[0] - rp < x1 && c[1] + rp > y0 && c[1] - rp < y1)) continue;
        if (hexes.some(([X, Y, hr]) => Math.hypot(X - c[0], Y - c[1]) < rp * 0.75 + hr * 0.85) || signs.some((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) < rp + 30) || boats.some((q) => Math.hypot(q[0] - c[0], q[1] - c[1]) < rp + 30) || was.some(([X, Y, wr]) => Math.hypot(X - c[0], Y - c[1]) < rp + wr + 12)) continue;
        out.push({ x, y, z, r, py: c[1] + rr * 0.01 });
      }
      if (out.length) break;
    }
    return out.sort((a, b) => a.py - b.py);
  }
  function life(t, dt, real = dt) {
    if (!B || table) return; const close = lod.close; // people, hens and wheels are only worth their triangles close up
    if (jobs.length) advance(real); if (world?.mist.lifting) { const m = world.mist, hid = m.hidden; m.pass(real / (opt.tempo?.(null) ?? 1)); if (hid && !m.hidden) labels(); dirty = true; }
    if (typeof window !== "undefined" && window.__colonistFireworks) { fw.force(window.__colonistFireworks); window.__colonistFireworks = null; }
    fw.step(dt, { real, off: calm() || !seasonLook()?.fireworks, busy: !!(marks && (marks.nodes?.length || marks.edges?.length || marks.hexes?.length || marks.cities?.length)), night, cam: cam.position, sea: world ? 0 : -0.02, spots: burstSpots, quiet: typeof window !== "undefined" && !!window.__colonistFireworksQuiet, hold: typeof window !== "undefined" ? window.__colonistFireworksHold ?? null : null });
    if (later.length && dt > 0) { const l = later; later = []; l.forEach((q) => { if ((q.s -= dt) <= 0) q.f(); else later.push(q); }); } since += dt;
    const blob = [], shade = (x, y, z, r, s) => blob.push(M(x, y, z, r, [s, 1, s * 0.62])), down = jobOf("robber"); if (down) { const h = B.hexes[down.id], f = lands(down.t / down.T); if (f.up > 0) blob.push(M(h.x + T.ROB.x * (1.2 - f.shade), TOP + 0.045, h.z + T.ROB.z * (1.2 - f.shade), 0, f.shade)); }
    if (calm()) herd.still(); else herd.step(dt); herd.list.forEach((q, i) => { const y = T.ground(q.h, q.x, q.z), k = q.size * (world ? 0.38 + 0.26 * lod.far : 0.54 + 0.5 * lod.far), X = q.h.x + q.x, Z = q.h.z + q.z;
      P.sheep.at(i, M(X, y + herd.up(q), Z, q.yaw, k)); shade(X + 0.02, y + 0.02, Z, q.yaw, 0.09 * k);
    }); if (S.sheep.length) P.sheep.done();
    const wing = [], up = birds.step(dt, (x, y, z, yaw, k) => { k *= (1.05 + 0.75 * lod.far) * (world ? 0.6 : 1); wing.push({ m: M(x, y, z, yaw, Math.max(0.001, k)) }); if (y < 1.7) shade(x + 0.1, TOP + 0.13, z + 0.08, yaw, 0.045 * k); }, back(), since >= GAP); if (up) since = 0; P.birds.fill(wing);
    if (close) {
      S.people.forEach((o, i) => { const q = (t * 0.045 + o.k) % 1, go = q < 0.5 ? smooth(0.06, 0.44, q) : 1 - smooth(0.56, 0.94, q), city = o.n.structure === "city", a = o.n.dirs[o.i % 3] + (o.i > 2 ? 0.09 : -0.07), r = city ? 0.13 + go * 0.21 : 0.06 + go * 0.17, X = o.n.x + Math.cos(a) * r, Z = o.n.z + Math.sin(a) * r, step = go > 0.01 && go < 0.99 ? Math.abs(Math.sin(t * 9 + o.k * 9)) * 0.004 : 0; P.folk.at(i, M(X, TOP + (city ? hillY(r) : 0.012) + step, Z, -a + (q > 0.5 ? Math.PI : 0), world ? 0.36 : 0.75)); shade(X, TOP + (city ? hillY(r) : 0.012) + 0.003, Z, 0, 0.016); }); if (S.people.length) P.folk.done();
      S.hens.forEach((o, i) => { const q = t * 0.3 + o.k * 9, sg = Math.floor(q), f = smooth(0.75, 1, q - sg), w = (n) => [0.03 + o.i * 0.03 + Math.sin(n * 7.1 + o.i) * 0.03, 0.09 + Math.cos(n * 4.3 + o.i * 2) * 0.03], A = w(sg), C = w(sg + 1), x = A[0] + (C[0] - A[0]) * f, z = A[1] + (C[1] - A[1]) * f, c = Math.cos(HOME.yaw), s = Math.sin(HOME.yaw); P.hens.at(i, M(o.n.x + x * c + z * s, TOP + 0.012, o.n.z - x * s + z * c, [0, sg * 2.4 + o.i, q - sg < 0.6 && Math.sin(t * 11 + o.i) > 0.3 ? -0.5 : 0], world ? 0.4 : 0.75)); }); if (S.hens.length) P.hens.done();
    }
    S.sails.forEach((m, i) => P.sails.at(i, mm.copy(m).multiply(M(0, 0, 0, [0, 0, -t * 0.7 - i], 1 + 0.35 * lod.far)))); if (S.sails.length) P.sails.done(); S.wheels.forEach((m, i) => P.wheels.at(i, mm.copy(m).multiply(M(0, 0, 0, [0, 0, Math.sin(t * 0.35 + i) * 5], 1.25 + 0.35 * lod.far)))); if (S.wheels.length) P.wheels.done(); u.uT.value = t;
    // wagons and boats
    const big = (world ? 0.34 : 0.44) + 0.5 * lod.far, ext = opt.traffic?.(t, dt); let carts, boats;
    if (ext) { carts = ext.wagons.map((w) => ({ x: w.x, z: w.z, yaw: -w.ang, s: (w.s ?? 1) * big, roll: t * 0.13, seat: w.seat })); boats = ext.boats.map((b, i) => ({ m: afloat(M(b.x, 0, b.z, -b.ang, 1.1), t, i), c: b.seat == null ? col("#FCF8EE") : seatCol(b.seat) })); } else {
      if (trips.step(dt, S.walks, S.big ? 2 : 1, since >= GAP)) since = 0; carts = S.walks.filter((w) => w.on).map((w) => { const p = along(w, w.d), q = along(w, w.d + 0.09), o = along(w, w.d - 0.09); return { x: p[0], z: p[1], yaw: -Math.atan2((q[1] - o[1]) * w.dir, (q[0] - o[0]) * w.dir) + Math.PI * smooth(0, 1, w.turn || 0), up: w.jolt > 0 ? Math.abs(Math.sin((0.75 - w.jolt) / 0.375 * Math.PI)) * 0.07 : 0, s: smooth(0.3, 0.46, Math.min(w.d, w.L - w.d)) * big, roll: w.roll, seat: w.seat, way: w }; });
      boats = (B.hexes.some((h) => h.resource === "sea" || h.resource === "fog") ? [] /* ships are pieces there */ : S.sails0).map((w, i) => { const a = w.a + t * w.v * 0.5, r = w.r + Math.sin(a * 6) * 0.1, x = Math.cos(a) * r, z = Math.sin(a) * r; return { m: afloat(M(x, 0, z, -a - (w.v > 0 ? 1 : -1) * Math.PI / 2, 1.1), t, i), c: w.c }; });
    }
    wakes.fill(boats.map((b) => { const e = b.m.elements; return { m: M(e[12], 0.002, e[14], Math.atan2(-e[2], e[0])) }; })); const lying = world ? S.ships.map((o, i) => { const j = jobOf(`e${o.e}`), u = j ? j.t / j.T : 1, k = !j || j.quiet ? null : sailsIn(u), f = k ? k.far * (o.port || o.near ? 0.3 : 1) : 0; return { ...o, k, c: j?.quiet ? white.clone().lerp(o.c, u) : o.c, m: afloat(M(o.x - Math.cos(o.yaw) * f, 0, o.z + Math.sin(o.yaw) * f, o.yaw, o.s * (k ? k.size : 1)), t, i + 9, 0.4) }; }) : S.ships.map((s, i) => ({ m: afloat(s.m, t, i + 9, 0.55), c: s.c }));
    boatsAt = boats.map((b) => [b.m.elements[12], b.m.elements[14]]).concat(lying.map((b) => [b.m.elements[12], b.m.elements[14]])); S.lying = lying; if (!world) boats.push(...lying); P.boats.fill(boats); if (world) { boats.push(...lying); fleet.hull.fill(lying); const hung = (l) => l.map((o) => { const p = wind.set(YARD[0], YARD[1] * (o.black ? 1.15 : 1), 0).applyMatrix4(o.m), s = o.s * (o.k ? o.k.size : 1) * (o.black ? 1.25 : 1); return { c: o.c, m: M(p.x, p.y, p.z, HOME.yaw, [s, s * (o.k ? o.k.sail : o.black ? 1.25 : 1), s]) }; }); fleet.sail.fill(hung(lying.filter((o) => !o.black))); fleet.black.fill(hung(lying.filter((o) => o.black)).map((o) => ({ m: o.m }))); } surprise(t, boats); boats.forEach((o) => shade(o.m.elements[12] + 0.04, 0.012, o.m.elements[14], Math.atan2(-o.m.elements[2], o.m.elements[0]), 0.26)); P.wagons.fill(carts.map((c) => { shade(c.x, TOP + DECK + 0.002, c.z, c.yaw, 0.12 * c.s); return { m: M(c.x, TOP + DECK + (c.up || 0), c.z, c.yaw, Math.max(0.01, c.s)), c: seatCol(c.seat) }; })); P.wagonWheels.size(carts.length * 4); P.legs.size(carts.length * 4);
    carts.forEach((c, i) => { const base = M(c.x, TOP + DECK + (c.up || 0), c.z, c.yaw, Math.max(0.01, c.s)); WHEELS.forEach(([x, y, z], k) => P.wagonWheels.at(i * 4 + k, mm.copy(base).multiply(M(x, y, z, [0, 0, -c.roll / WHEEL_R / c.s || 0])))); LEGS.forEach(([x, y, z, ph], k) => P.legs.at(i * 4 + k, mm.copy(base).multiply(M(x, y, z, [0, 0, Math.sin(c.roll * 60 + ph) * 0.42])))); }); if (carts.length) { P.wagonWheels.done(); P.legs.done(); } S.carts = carts;
    blobs.size(blob.length); blob.forEach((m, i) => blobs.at(i, m)); if (blob.length) blobs.done();
    S.chimneys.forEach((c, i) => { const thick = jobOf(`n${S.places[c.p]?.id}`) ? 0 : smoking(t, c.p, S.places.length); for (let k = 0; k < PUFF; k += 1) { const q = (t * 0.17 + k / PUFF + i * 0.37) % 1, E = mm.identity().elements; E[0] = 0.03 + q * 0.13; E[1] = smooth(0, 0.1, q) * (1 - smooth(0.35, 1, q)) * 0.55 * thick; E[12] = c.x + q * q * 0.22 + Math.sin(q * 5 + i) * 0.015; E[13] = c.y + q * 0.4; E[14] = c.z - q * q * 0.06; smoke.at(i * PUFF + k, mm); } }); if (S.chimneys.length) smoke.done();
  }

  // ── camera: a turntable round a point on the board ──
  const cam = new PerspectiveCamera(46, 1, 0.3, 140), EL = [0.56, 1.45], v = { ...HOME, d: 20, x: 0, z: 0 }, lod = { near: null, close: false, far: 1 }; let vel = { yaw: 0, el: 0 }, fitD = 20, tween = null; const mid0 = { x: 0, z: 0 }; // the middle of the island as you see it in the starting view
  const place = (o = v) => { const c = Math.cos(o.el); cam.position.set(o.x + Math.sin(o.yaw) * c * o.d, TOP + Math.sin(o.el) * o.d, o.z + Math.cos(o.yaw) * c * o.d); cam.lookAt(o.x, TOP, o.z); cam.updateMatrixWorld(); };
  let slid = null, slack = 0, kept0 = null /* the view from before a swing to the flat board */, lag = 0, cut = null;
  const DMIN = 2.4, EL0 = table ? 1.12 : 0.84, dMax = () => fitD * 1.3, ppu = (d = v.d) => H / (2 * Math.tan(cam.fov * Math.PI / 360) * d);
  function keep() { v.el = clamp(v.el, ...EL); v.d = clamp(v.d, DMIN, dMax()); const r = extent * 0.85 * clamp(1.15 - (v.d - DMIN) / Math.max(1, fitD - DMIN), 0.12, 1) + slack, dx = v.x - mid0.x, dz = v.z - mid0.z, l = Math.hypot(dx, dz); if (l > r) { v.x = mid0.x + dx * r / l; v.z = mid0.z + dz * r / l; } }
  const isHome = (o) => Math.abs(o.d - fitD) < 0.01 && Math.abs(o.el - HOME.el) < 1e-3 && Math.hypot(o.x - mid0.x, o.z - mid0.z) < 0.01;
  function fit() {
    if (!B) return; const goal = tween?.swing && !tween.leave && isHome(tween.to) ? tween.to : null, kept = kept0 && isHome(kept0) ? kept0 : null; B.framed ||= new Set(); B.hexes.forEach((h, i) => { if (h.resource !== "sea") B.framed.add(i); }); // the frame is the same all game: no building, and no fog that turns out to be sea, moves the island
    const COAST = world && W < H && extent > 4.6 ? 1.2 : 0.96 /* a big island fills the width: its beach too stays on the screen */, pts = B.hexes.filter((_, i) => B.framed.has(i)).flatMap((h) => [0, 1, 2, 3, 4, 5].map((i) => { const a = (60 * i - 30) * Math.PI / 180; return [h.x + Math.cos(a) * COAST, TOP, h.z + Math.sin(a) * COAST]; })).map((p) => new Vector3(...p)), P0 = pads(), mid = (P0.bottom - P0.top) / H, midX = ((P0.left || 0) - (P0.right || 0)) / W, wide = W > H, keepOut = wide ? P0.keep || [] : [], SX = 2.55;
    // on a wide screen the harbour signs are part of the picture, and nothing may lie under the buttons in its corners
    const q = new Vector3(), box = (d) => { place({ ...HOME, ...mid0, d }); let l = 9, r = -9, t = 9, b = -9, hit = false; const take = (x, y, a, c) => { l = Math.min(l, x - a); r = Math.max(r, x + a); t = Math.min(t, y - c); b = Math.max(b, y + c); if (!hit && keepOut.length) { const X = (x + 1) * W / 2, Y = (1 - y) * H / 2, A = a * W / 2, C = c * H / 2; hit = keepOut.some((k) => X + A > k[0] && X - A < k[2] && Y + C > k[1] && Y - C < k[3]); } };
      pts.forEach((p) => { q.copy(p).project(cam); take(q.x, q.y, 0, 0); }); if (wide) S.signs.forEach((s) => { q.set(s.x0, 0.3, s.z0).applyMatrix4(cam.matrixWorldInverse); const h = clamp(0.19 * ppu(-q.z), 7.4, 17) + 1; q.applyMatrix4(cam.projectionMatrix); take(q.x, q.y, h * SX / (W / 2), h / (H / 2)); }); return [l - midX, r - midX, t - mid, b - mid, hit]; };
    const centre = (d) => { for (let i = 0; i < 6; i += 1) { const [l, r, t, b] = box(d), k = d * Math.tan(cam.fov * Math.PI / 360), s = (l + r) / 2 * k * cam.aspect, u = (t + b) / 2 * k / Math.sin(HOME.el), c = Math.cos(HOME.yaw), n = Math.sin(HOME.yaw); mid0.x += c * s - n * u; mid0.z += -n * s - c * u; } return box(d); };
    const fits = (d) => { const [l, r, t, b, hit] = centre(d), out = world && !wide && S.signs.some((s) => { q.set(s.end[0], 0.13, s.end[1]).project(cam); return Math.abs(q.x) > 1 - 10 / W; }) /* the landings stay on the screen */, X = 1 - (P0.x * 2 + (P0.left || 0) + (P0.right || 0)) / W, Y = 1 - (P0.top + P0.bottom) / H; return !hit && !out && l > -X && r < X && t > -Y && b < Y; }, old = { ...mid0 }; let b = 90; const solve = (el) => { HOME.el = el; let a = 5; b = 90; for (let i = 0; i < 18; i += 1) { const m = (a + b) / 2; mid0.x = mid0.z = 0; if (fits(m)) b = m; else a = m; } return b; };
    const was = HOME.el, upright = world && !wide && H > W * 1.25 && !steeper, d0 = solve(upright ? 1.14 /* an upright phone: a little more from above, so that the island fills the height too */ : steeper && !wide ? 1.15 : EL0); if (!upright && !(steeper && !wide) && !wide && ppu(d0) < 31) for (const el of [1.2, 1.1, 1, 0.92, EL0]) if (solve(el) <= d0 * 1.02) break; if (Math.abs(v.el - was) < 1e-3) v.el = HOME.el; mid0.x = mid0.z = 0; centre(b); v.x += mid0.x - old.x; v.z += mid0.z - old.z; fitD = b; [goal, kept].forEach((o) => { if (o) Object.assign(o, { el: HOME.el, d: fitD, ...mid0 }); }); /* a swing on its way to the starting view goes to the new one */ clearSigns(); hangMoon();
  }
  const pads = () => { const p = { x: 4, top: 20, bottom: 20, ...(typeof opt.pad === "function" ? opt.pad() : opt.pad) }; if (world && W < H) p.x += 8; /* room for the harbour signs beside the island */ return p; };
  let refW = 0, refH = 0, free = [0, 1e5], moon = null, moonNow = null, moonAt = 0, steeper = false; // free: from where to where (px from the bottom) no button or bar lies over the sea
  function resize() {
    const r = canvas.getBoundingClientRect(), home = Math.abs(v.d - fitD) < 0.01; if (r.width < 2 || r.height < 2) return; const as = [canvas.width, canvas.height, dirty, fitD, ...cam.projectionMatrix.elements, ...Object.values(v)].join(); W = r.width; H = r.height; if (!table || renderer.getPixelRatio() !== dpr || canvas.width !== Math.floor(W * dpr) || canvas.height !== Math.floor(H * dpr)) { renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); } /* setting the size wipes the picture */ cam.aspect = W / H;
    if (Math.abs(W - refW) > 1 || Math.abs(H - refH) > refH * 0.3) { refW = W; refH = H; } cam.fov = 2 * Math.atan(Math.tan(23 * Math.PI / 180) * H / refH) * 180 / Math.PI; // a bar below that grows or shrinks takes sea, not a different view of the island
    { const q = pads(); free = openBand(q, H); cam.setViewOffset(W, H, ((q.right || 0) - (q.left || 0)) / 2, (q.bottom - q.top) / 2, W, H); } fit(); if (home) v.d = fitD; keep(); if (!table || as !== [canvas.width, canvas.height, dirty, fitD, ...cam.projectionMatrix.elements, ...Object.values(v)].join()) dirty = true;
  }
  /** Where the harbour signs hang in the starting view: beside their own jetty, inside the screen, off the places, roads, numbers and corners there. Where there is no room within 12 px a thin line runs from the jetty to the sign. */
  function clearSigns() {
    const e0 = fixed.labels; if (!e0 || !S.signs.length) return; place({ ...HOME, ...mid0, d: fitD }); const Y = 0.22 + 0.25 * cards.lift.value, q = new Vector3(), at = (x, y, z) => { q.set(x, y, z).project(cam); return [q.x * W / 2, -q.y * H / 2]; }, k0 = ppu(fitD), hh = clamp(0.19 * k0, 7.4, 17), n = S.signs.length, wideOf = (s) => hh * (s.type === "any" ? 1.8 : 2.55), pier = k0 * 0.17, P0 = pads(), shut = (P0.keep || []).concat(P0.under || []).map(([a, b, c, d]) => [a - W / 2, b - H / 2, c - W / 2, d - H / 2]) /* the buttons */;
    const h0 = B.hexes[B.robber], piers = S.signs.map((s) => at(s.pier[0], 0.13, s.pier[1])), avoid = [...(h0 && isLand(h0) ? [[...at(h0.x + T.ROB.x, TOP + 0.2, h0.z + T.ROB.z), 16]] : []), ...roadPts.map(([x, z]) => [...at(x, TOP + 0.05, z), 5]), ...S.places.flatMap((p) => [[...at(p.x, 0.25, p.z), 14], [...at(p.x, 0.5, p.z), 9]]), ...B.hexes.filter((h) => h.number).map((h) => [...at(h.x, TOP + 0.2, h.z), 14, 6000]), ...(S.ways || []).map(([x, z]) => [...at(x, TOP, z), 3]), ...(S.ships || []).flatMap((o) => [0].map((f) => { const q = o.m.elements, k = f * (o.s || 1); return [...at(q[12] + Math.cos(o.yaw || 0) * k, 0.2, q[14] - Math.sin(o.yaw || 0) * k), 11, 900]; })), ...B.nodes.filter((p) => p.adjacentHexes.some((i) => B.hexes[i].resource !== "sea")).map((p) => [...at(p.x, TOP, p.z), 9]) /* no sign over a spot you may tap */, ...piers.map((p) => [...p, pier, 1200]), ...(B.mist && world ? B.hexes.filter((h) => h.resource === "fog").map((h) => [...at(h.x, TOP + 0.2, h.z), k0 * 0.62, 500]) : []) /* rather not on the mist */];
    const home0 = S.signs.map((s) => at(s.x0, Y, s.z0)), pos = [...home0], box = new Vector2(), down = new Plane(new Vector3(0, 1, 0), -Y), g = e0.geometry.attributes, P = g.position, glow = fixed.glow?.geometry.attributes.position, G0 = S.places.length * 4;
    for (const round of [0, 1]) S.signs.forEach((s, i) => {
      const hw = wideOf(s), e = W / 2 - hw - 2, [x0, y0] = home0[i], [lx, ly] = piers[i], near = avoid.filter(([a, b, r]) => Math.abs(a - lx) < 100 + hw + r && Math.abs(b - ly) < 88 + hh + r), sx = Math.sign(Math.trunc((at(s.x0, 0.13, s.z0)[0] - lx) / 5)), dist = (x, y, a, b) => Math.hypot(Math.max(0, Math.abs(a - x) - hw), Math.max(0, Math.abs(b - y) - hh)), gap = (x, y) => dist(x, y, lx, ly) - pier; let best = null, low = 1e9;
      const look = (x, y) => { // the nearness first: most tries end there
        if (Math.abs(x) > e || shut.some(([a, b, c, d]) => x + hw > a && x - hw < c && y + hh > b && y - hh < d)) return; let c = Math.hypot(x - x0, y - y0) + Math.max(0, gap(x, y) - 12) * 10 + Math.max(0, gap(x, y) - 20) * 95 /* a line is short */ + ((x - lx) * sx < -4 ? 12 : 0); if (c >= low) return;
        for (const [a, b, r, w = 1000] of near) { const u = Math.max(0, Math.abs(a - x) - hw), k = Math.max(0, Math.abs(b - y) - hh), d = u * u + k * k; if (d < r * r) { c += (1.15 - Math.sqrt(d) / r) * w; if (c >= low) return; } }
        for (let k = 0; k < n; k += 1) if (k !== i && Math.abs(pos[k][0] - x) < hw + wideOf(S.signs[k]) + 2 && Math.abs(pos[k][1] - y) < hh * 2 + 2) c += 2000; if (c < low) { low = c; best = [x, y]; } };
      look(x0, y0); for (const [R, step] of [[60, 3], [84, 4]]) if (low >= 400 || R < 80) for (let dx = -R; dx <= R; dx += step) for (let dy = -R; dy <= R; dy += step) look(clamp(lx, -e, e) + dx, ly + dy); /* further only where it must */ if (!best) best = [clamp(x0, -e, e), y0]; pos[i] = best; if (!round) return; /* once more, now that all of them have a place */
      ray.setFromCamera(box.set(best[0] / (W / 2), -best[1] / (H / 2)), cam); const w = ray.ray.intersectPlane(down, q); if (!w) return; s.x = w.x; s.z = w.z; s.gap = gap(...best); const j = (n + i) * 4; for (let k = 0; k < 4; k += 1) { P.setXYZ(j + k, s.x, 0.22, s.z); glow?.setXYZ(G0 + i * 4 + k, s.x, 0.15, s.z); }
      const [ax, az] = s.end, dx = s.x - ax, dz = s.z - az, L = Math.hypot(dx, dz) || 1, t = s.gap > 12 ? 0.75 / k0 : 0 /* half as wide: 1.5 px */, ox = -dz / L * t, oz = dx / L * t; [[ax - ox, 0.15, az - oz], [ax + ox, 0.15, az + oz], [s.x + ox, Y, s.z + oz], [s.x - ox, Y, s.z - oz]].forEach((c, k) => P.setXYZ(i * 4 + k, ...c));
    }); P.needsUpdate = true; if (glow) glow.needsUpdate = true;
  }
  const ray = new Raycaster(), flat = new Plane(new Vector3(0, 1, 0), -TOP), xy = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, onGround = (px, py) => { place(); ray.setFromCamera(new Vector2(px / W * 2 - 1, 1 - py / H * 2), cam); return ray.ray.intersectPlane(flat, new Vector3()); };
  const zoomAt = (k, x0, y0, x1 = x0, y1 = y0) => { const a = onGround(x0, y0); v.d = clamp(v.d * k, DMIN, dMax()); const b = onGround(x1, y1); if (a && b) { v.x += clamp(a.x - b.x, -2, 2); v.z += clamp(a.z - b.z, -2, 2); } keep(); dirty = true; };
  const fingers = new Map(), sig = { signal: off.signal }, on = (n, f, o) => canvas.addEventListener(n, f, { ...sig, ...o }), span = () => { const [a, b] = [...fingers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, l: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) }; }; let pinch = null, lastMove = 0, tap = null, first = null;
  on("pointerdown", (e) => { try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* a made-up pointer */ } const [x, y] = xy(e); 
    const old = asSeen(e.timeStamp), rest = tween ? tween.to : old && !vel.yaw && !vel.el ? { ...v } : null; if (old && !fingers.size) { Object.assign(v, old); dirty = true; } // you aimed at the picture you saw as the finger went down: the view stands still there, and goes on after your tap
    if (tween?.swing) cut = tween; /* a finger ends the swing: the picture stands still under it, and is in its place after the tap */
    tap = fingers.size || Math.abs(vel.yaw) + Math.abs(vel.el) > 0.01 /* it only stopped the island turning */ ? null : { x, y, t: performance.now(), ts: e.timeStamp, at: Math.min(e.timeStamp || Infinity, performance.now()), rest }; fingers.set(e.pointerId, { x, y, pan: e.button === 2 || e.shiftKey }); vel = { yaw: 0, el: 0 }; tween = null; pinch = fingers.size === 2 ? span() : null; });
  on("pointermove", (e) => {
    const f = fingers.get(e.pointerId); if (!f) return; const [x, y] = xy(e), dx = x - f.x, dy = y - f.y, ox = f.x, oy = f.y; if (tap) { if (Math.hypot(x - tap.x, y - tap.y) < 7) return; tap = null; } if (cut) { const c = cut; cut = null; if (c.leave) { c.done?.(); return; } } f.x = x; f.y = y; opt.onMove?.(); lastMove = performance.now();
    if (fingers.size === 2 && pinch) { const n = span(); zoomAt(pinch.l / n.l, pinch.x, pinch.y, n.x, n.y); pinch = n; return; } if (fingers.size > 2) return; if (f.pan) { zoomAt(1, ox, oy, x, y); return; }
    const k = 4.2 / Math.min(W, 620); v.yaw -= dx * k; v.el += dy * k * 0.8; vel = { yaw: vel.yaw * 0.5 - dx * k * 0.5, el: vel.el * 0.5 + dy * k * 0.4 }; keep(); dirty = true;
  });
  /** The view in the last picture before the moment t, if it is not the present one. A slow phone hears of a finger some pictures late. */
  const trail = [], asSeen = (t) => { const now = performance.now(), at = t > 0 && t <= now ? t : now, o = trail.findLast((q) => q.t <= at)?.v; return o && ["yaw", "el", "d", "x", "z"].some((k) => Math.abs(o[k] - v[k]) > 1e-6) ? o : null; }, keepTrail = () => { const t = performance.now(); first ??= t; trail.push({ t, v: { ...v } }); while (trail.length > 1 && trail[1].t < t - 1500) trail.shift(); };
  const up = (e) => { if (!fingers.delete(e.pointerId)) return; pinch = fingers.size === 2 ? span() : null; if (calm() || performance.now() - lastMove > 60 || fingers.size) vel = { yaw: 0, el: 0 }; if (tap && e.type === "pointerup" && (e.timeStamp > 0 && tap.ts > 0 ? e.timeStamp - tap.ts : performance.now() - tap.t) < 700 /* how long the finger was down, not how late a slow phone hears of it */) { if (tap.rest && !cut) tween = { from: { ...v }, to: tap.rest, t: 0 }; const g = onGround(tap.x, tap.y); opt.onTap?.({ x: g?.x, z: g?.z, px: tap.x, py: tap.y, at: tap.at }); } tap = null; if (cut && !fingers.size) { const c = cut; cut = null; if (!tween) { Object.assign(v, c.to); dirty = true; } c.done?.(); } };
  on("pointerup", up); on("pointercancel", up); on("contextmenu", (e) => e.preventDefault()); on("wheel", (e) => { e.preventDefault(); opt.onMove?.(); tween = null; zoomAt(Math.exp(clamp(e.deltaY, -80, 80) * 0.0022), ...xy(e)); }, { passive: false });
  on("keydown", (e) => { const k = { ArrowLeft: [0.12, 0], ArrowRight: [-0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key]; if (k) { v.yaw += k[0]; v.el += k[1]; keep(); dirty = true; e.preventDefault(); } else if (e.key === "+" || e.key === "=") zoomAt(0.88, W / 2, H / 2); else if (e.key === "-") zoomAt(1.14, W / 2, H / 2); else return; opt.onMove?.(); });
  ["gesturestart", "gesturechange"].forEach((n) => on(n, (e) => e.preventDefault(), { passive: false })); // iOS page zoom
  function home() { slid = null; slack = 0; vel = { yaw: 0, el: 0 }; const to = { ...HOME, yaw: Math.round((v.yaw - HOME.yaw) / TAU) * TAU + HOME.yaw, d: fitD, ...mid0 }; if (calm()) { Object.assign(v, to); dirty = true; } else tween = { from: { ...v }, to, t: 0 }; }

  /** Where the light comes from: by day over your left shoulder, at night from the moon, behind the island, on its own side. */
  function aim() { sun.position.set(...(table ? [-6, 8.6, -2.6] /* a lamp behind the table: the near sides are in the shade, so that you see how thick everything is */ : night ? [moon?.x > W / 2 ? 4.6 : -4.6, 9, -4.4] : world ? [-6.4, 5.4, -2.8] : [-3.4, 9, 5.4])).multiplyScalar((extent + 1.1) / 6.4); renderer.shadowMap.needsUpdate = true; }
  /** The moon stands where its mirror image, in the starting view, lies in the widest free water above the island (or beside it), off the buttons, bars and signs: at the upper right, where the flat board has it (moonAt, if the page knows the spot). From there on it is a true reflection. */
  function hangMoon() {
    if (!B || W < 2 || table) return; const P0 = pads(), key = [W, refH, P0.top, P0.moonAt, HOME.el, fitD.toFixed(1), extent, S.signs.length].join(); if (moon?.key === key) return; /* a bar that comes or goes does not move the moon */ const r = clamp(Math.min(W, H) * 0.04, 13, 21), keepOut = (P0.keep || []).concat(P0.moon || []); place({ ...HOME, ...mid0, d: fitD }); const q = new Vector3(), at = (x, y, z) => { q.set(x, y, z).project(cam); return [(q.x + 1) * W / 2, (1 - q.y) * H / 2]; }, k0 = ppu(fitD);
    const full = B.hexes.filter((h) => h.resource !== "sea").map((h) => [...at(h.x, TOP, h.z), k0 * 1.12]).concat(S.signs.map((s) => [...at(s.x, 0.3, s.z), k0 * 0.62])), top = Math.max(P0.top, 0), low = H - (P0.under ?? P0.bottom); let best = null;
    for (let y = top + r + 4; y < low - r; y += 4) for (let x = r * 1.6; x < W - r * 1.6; x += 4) {
      let room = Math.min(x, W - x, y - top + r) - r; for (const [a, b, m] of full) room = Math.min(room, Math.hypot(a - x, b - y) - m - r); for (const [a, b, c, e] of keepOut) room = Math.min(room, Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - y, 0, y - e)) - r);
      let tail = 9; for (const [a, b, m] of full) tail = Math.min(tail, (Math.hypot(a - x, b - y - r * 3) - m) / r); // room for the path of light
      const c = Math.min(room, r * 1.5) + Math.min(tail, 2) * r * 0.5 - (y > H * 0.45 ? r * 2 : 0) - Math.abs(x - W * 0.8) * 0.08; if (!best || c > best.c) best = { c, x, y, room };
    }
    if (P0.moonAt) { const [x, y] = P0.moonAt; best = { x, y, room: Math.min(...full.map(([a, b, m]) => Math.hypot(a - x, b - y) - m - r)) }; }
    if (!best) return; const ray3 = new Vector3(best.x / W * 2 - 1, 1 - best.y / H * 2, 0.5).unproject(cam).sub(cam.position).normalize(); const side = moon?.x > W / 2; moon = { key, x: best.x, y: best.y, r, room: best.room, dir: [ray3.x, -ray3.y, ray3.z] }; if (night && side !== moon.x > W / 2) aim();
  }
  /** Before every frame at night: where the moon's mirror image is seen now. It glides when its place changes. */
  function moonlight() {
    if (!moon || !night) { sea.u.uMoon.value = [0, 0, 0]; moonNow = null; return; } const now = performance.now(), k = moonNow ? 1 - Math.exp(-(now - moonAt) / 250) : 1, a = moonNow || moon.dir; moonAt = now; moonNow = moon.dir.map((q, i) => a[i] + (q - a[i]) * k);
    const p = new Vector3(moonNow[0], -moonNow[1], moonNow[2]).multiplyScalar(10).add(cam.position), ahead = p.clone().applyMatrix4(cam.matrixWorldInverse).z < 0; p.project(cam); sea.u.uMoon.value = ahead ? [(p.x + 1) / 2 * W * dpr, (p.y + 1) / 2 * H * dpr, moon.r * dpr] : [0, 0, 0];
  }
  /** While you choose spots all over the island (set-up) an upright phone looks down more steeply: the far rows lie further apart, for your finger. */
  function steep(on) { on = !!on; if (on === steeper) return; const home_ = !tween && Math.abs(v.d - fitD) < 0.01 && Math.abs(v.el - HOME.el) < 1e-3 && Math.abs(v.yaw - HOME.yaw) < 1e-3, was = { ...v }; steeper = on; if (!B) return; fit(); Object.assign(v, was); if (home_) home(); keep(); dirty = true; }

  // ── the spots you may choose: rings and dashes of the same size at every zoom, over everything that stands on the island ──
  const spotU = { uScr: cards.scr, uCol: { value: new Color("#fff") }, uPx: { value: 0.02 } };
  const nodeMarks = pool(new PlaneGeometry(2, 2), own(new ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: spotU, vertexShader: "varying vec2 vP; varying float vK; varying vec3 vT; uniform vec2 uScr; void main(){ vK = instanceMatrix[0][1]; vT = vec3(instanceMatrix[0][2], instanceMatrix[2][0], instanceMatrix[2][1]); vP = position.xy * 17.; vec4 c = projectionMatrix * viewMatrix * vec4(instanceMatrix[3].xyz, 1.); c.xy += vP / (uScr * .5) * c.w; gl_Position = c; }",
    fragmentShader: `varying vec2 vP; varying float vK; varying vec3 vT; uniform vec3 uCol; float ring(float r, float a, float w){ return 1. - smoothstep(w - .6, w + .6, abs(r - a)); }
    void main(){ float r = length(vP), R = vK > 1.5 ? 14. : vK > .5 ? 12. : 8., own_ = step(2.5, vK), dark = ring(r, R, 2.6 + own_ * .4) * .6, white = ring(r, R, 1.4 + own_ * .8), dot_ = vK > 1.5 ? 0. : 1. - smoothstep(-.6, .6, r - (vK > .5 ? 9.4 : 4.)), rim = vK > 1.5 ? 0. : 1. - smoothstep(-.6, .6, r - (vK > .5 ? 9.4 : 5.4)); // a city: the house stays clear
      vec3 c = mix(vec3(.06, .09, .11), vec3(1.), max(white, rim)); c = mix(c, uCol, dot_); c = mix(c, vT, own_ * ring(r, R, 1.)); /* whom you can rob: the ring in that player's colour, with a white edge */ float a = max(max(dark, white), rim); if (a < .01) discard; gl_FragColor = vec4(c, a);\n#include <colorspace_fragment>\n}` })), { order: 9, shadow: false });
  const edgeGeo = new PlaneGeometry(1, 2); edgeGeo.rotateX(-Math.PI / 2);
  const edgeMarks = pool(edgeGeo, own(new ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: spotU, vertexShader: "varying vec2 vP; varying float vK; uniform float uPx; void main(){ vK = instanceMatrix[1][1]; vP = vec2(position.x / uPx, position.z * 5.5); mat4 m = instanceMatrix; m[1][1] = 1.; gl_Position = projectionMatrix * viewMatrix * m * vec4(position.x * .6, 0., position.z * 5.5 * uPx, 1.); vP.x *= .6; }",
    fragmentShader: `varying vec2 vP; varying float vK; uniform vec3 uCol; uniform float uPx;
    void main(){ float half_ = .3 / uPx, n = vK > 1.5 ? 1. : 2., w = 2. * half_ / n, x = mod(vP.x + half_, w) - w * .5, dx = abs(x) - (w * .5 - 1.4), y = abs(vP.y), e = max(dx, y - 3.1), i = max(dx + 1.2, y - 1.9);
      float a = 1. - smoothstep(-.4, .6, e), k = 1. - smoothstep(-.5, .5, i); if (a < .01) discard; gl_FragColor = vec4(mix(vec3(1.), uCol, k), a);\n#include <colorspace_fragment>\n}` })), { order: 9, shadow: false });
  // the tiles for the robber: a rim inside each tile, clear of the roads on its sides (they are 0.07 wide at each side of the edge). The chosen one: a broad white rim with a dark edge over its trees and mountains, but under roads and places
  const tileMat = own(new MeshBasicMaterial({ color: "#FFFFFF", transparent: true, side: 2, depthWrite: false })), solid = (c) => own(new MeshBasicMaterial({ color: c, side: 2, depthWrite: false, depthTest: false })), pickFill = own(new MeshBasicMaterial({ color: "#FFFFFF", transparent: true, opacity: 0.16, side: 2, depthWrite: false })), tileMarks = pool(hexGeo(0.81, 0.87, 0), tileMat, { order: 3, shadow: false }), tileEdge = pool(hexGeo(0.69, 0.895, 0), solid("#17343C"), { order: 0.4, shadow: false }), tilePick = pool(hexGeo(0.72, 0.87, 0), solid("#FFFFFF"), { order: 0.5, shadow: false }), tileFill = pool(hexGeo(0, 0.69, 0), pickFill, { order: 3, shadow: false }), LIE = TOP + (table ? 0.056 : 0.05); if (table) [tileEdge, tilePick].forEach((p) => { p.size(0); p.mesh.material.depthTest = true; });
  const banEdge = world && pool(hexGeo(0.775, 0.915, 0), solid("#141A1E"), { order: 0.3, shadow: false }), banRim = world && pool(hexGeo(0.82, 0.87, 0), solid("#F3E7CB"), { order: 0.35, shadow: false }); // the tile the robber holds, over its trees and mountains
  const wp = new Vector3(), seen = (x, y, z) => { wp.set(x, y, z).project(cam); return [(wp.x + 1) * W / 2, (1 - wp.y) * H / 2]; }, SPOT_Y = TOP + 0.03, ends = (id, t = 0) => { const [a, b] = B.edges[id].nodes.map((i) => B.nodes[i]); return [[a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t], [b.x + (a.x - b.x) * t, b.z + (a.z - b.z) * t]]; };
  /** m: { nodes: [id], cities: [id], tints: { id: color } for rings in a colour of their own, or null, edges: [id], hexes: [id] or null, color, chosen: { edge, hex, id } } or null. */
  function spots(m) {
    const was = marks?.chosen?.hex ? marks.chosen.id : null, now = m?.chosen?.hex ? m.chosen.id : null; marks = m; if (B && was !== now) { pawn(); renderer.shadowMap.needsUpdate = true; } dirty = again() || dirty;
    if (!m || !B) { nodeMarks.size(0); edgeMarks.size(0); [tileMarks, tileEdge, tilePick, tileFill].forEach((p) => p.fill([])); return; } spotU.uCol.value.set(m.color); const c = m.chosen, up = new Set(m.cities || []), corner = c && !c.edge && !c.hex, tile = (id) => ({ m: M(B.hexes[id].x, LIE, B.hexes[id].z) }), one = now != null ? [tile(now)] : [];
    tileMat.opacity = now != null ? 0.28 : 0.9; tileMarks.fill((m.hexes || []).filter((id) => id !== now).map(tile)); [tileEdge, tilePick, tileFill].forEach((p) => p.fill(one));
    nodeMarks.fill([...new Set([...m.nodes, ...(table && c && !c.hex ? [] /* a spot is chosen: no rings round the villages you could make a city of; a tap on one still works */ : up), ...(corner ? [c.id] : [])])].map((id) => { const q = new Matrix4().makeTranslation(B.nodes[id].x, SPOT_Y, B.nodes[id].z); q.elements[1] = corner && c.id === id ? 1 : up.has(id) ? (m.tints?.[id] ? 3 : 2) : 0; if (q.elements[1] === 3) { const t = new Color(m.tints[id]); q.elements[2] = t.r; q.elements[8] = t.g; q.elements[9] = t.b; } return { m: q }; }));
    edgeMarks.fill([...new Set([...m.edges, ...(c?.edge ? [c.id] : [])])].map((id) => { const [a, b] = ends(id), q = M((a[0] + b[0]) / 2, SPOT_Y, (a[1] + b[1]) / 2, Math.atan2(a[1] - b[1], b[0] - a[0])); q.elements[5] = c?.edge && c.id === id ? 2 : 1; return { m: q }; }));
  }
  /** The spot you meant: the one seen nearest to (px, py) on the canvas, within a fingertip of it. unclear: another one is about as near, and they lie too close together for a finger. */
  function nearest(px, py, reach = 24) {
    if (!marks || !B) return null; place(); const max = Math.max(reach, ppu() * 0.36); let best = null, next = null; const put = (o) => { if (!best || o.dist < best.dist) { next = best; best = o; } else if (!next || o.dist < next.dist) next = o; };
    [...marks.nodes, ...(marks.cities || [])].forEach((id) => { const [x, y] = seen(B.nodes[id].x, SPOT_Y, B.nodes[id].z); put({ id, edge: false, dist: Math.hypot(px - x, py - y), x, y }); });
    marks.edges.forEach((id) => { const [p, q] = ends(id, 0.22).map(([x, z]) => seen(x, SPOT_Y, z)), dx = q[0] - p[0], dy = q[1] - p[1], t = clamp(((px - p[0]) * dx + (py - p[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); put({ id, edge: true, dist: Math.hypot(px - p[0] - dx * t, py - p[1] - dy * t), x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2 }); });
    if (!best || best.dist > max) return null; best.unclear = !!next && next.dist - best.dist < 7 && Math.hypot(next.x - best.x, next.y - best.y) < 22 && v.d > DMIN * 1.5; return best;
  }
  /** The village or city whose houses lie under (px, py), or null; a tap about on the middle of a road you may choose is that road. */
  function onPlace(px, py) {
    if (!B) return null; place(); const k = ppu(), r = Math.max(k * 0.28, Math.min(14, k * 0.36)); let best = null, d0 = r; const high = (n) => (table && n.structure === "city" ? 0.5 : 0.26);
    B.nodes.forEach((n) => { if (!n.structure) return; const p = seen(n.x, TOP, n.z), q = seen(n.x, TOP + high(n), n.z), dy = q[1] - p[1], dx = q[0] - p[0], t = clamp(((px - p[0]) * dx + (py - p[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(px - p[0] - dx * t, py - p[1] - dy * t); if (d < d0) { d0 = d; best = n.id; } });
    return best != null && marks?.edges.some((id) => { const [a, b] = ends(id), m = seen((a[0] + b[0]) / 2, SPOT_Y, (a[1] + b[1]) / 2); return Math.hypot(px - m[0], py - m[1]) < d0; }) ? null : best;
  }
  /** A sheet of the page covers the island from maxY px down: the view slides so that this tile lies above it; lower() slides it back. */
  function lift(id, maxY) {
    const h = B?.hexes[id]; if (!h || slid) return; place(); const [x, y] = seen(h.x, TOP, h.z), half = Math.max(...[0, 1, 2, 3, 4, 5].map((i) => seen(h.x + Math.cos((60 * i - 30) * Math.PI / 180), TOP, h.z + Math.sin((60 * i - 30) * Math.PI / 180))[1])) - y, to = maxY - half * 1.12 - 10; if (y <= to) return;
    const a = onGround(x, y), b = onGround(x, to); if (!a || !b) return; slid = { x: a.x - b.x, z: a.z - b.z }; slack = Math.hypot(slid.x, slid.z); slide(slid.x, slid.z);
  }
  function lower() { if (!slid) return; const l = slid; slid = null; slack = 0; slide(-l.x, -l.z); }
  function slide(x, z) { vel = { yaw: 0, el: 0 }; const to = { ...(tween ? tween.to : v) }; to.x += x; to.z += z; if (calm()) { tween = null; Object.assign(v, to); dirty = true; } else tween = { from: { ...v }, to, t: 0 }; }
  /** Nearer to the spots under (px, py), so that a finger can tell them apart; back() returns once you have picked. */
  let nearer = false;
  function closer(px, py) { if (nearer && tween) return; /* already on its way there */ const was = { ...v }; vel = { yaw: 0, el: 0 }; zoomAt(0.36, px, py); const to = { ...v }; nearer = true; if (calm()) return; Object.assign(v, was); tween = { from: was, to, t: 0 }; }
  function away() { if (nearer) { nearer = false; home(); } }

  function setNight(o) {
    night = !!o; aim(); u.uNight.value = o ? 1 : 0; sun.color.set(o ? "#C6D6F6" : "#FFE9C4"); sun.intensity = o ? 1.15 : 2.75; sky.color.set(o ? "#AFC0DC" : "#E4F2FF"); sky.groundColor.set(o ? "#6A7480" : "#D9C49A"); sky.intensity = o ? 1.15 : 1.65; sea.u.uDark.value = o ? 0.4 : 1;
    line.color.set(world ? (o ? "#8E8A78" : "#EFE4C6") : o ? "#D5DAD6" : "#FBF6EA"); smokeU.uA.value = o ? 0.35 : 0.7; smokeU.uC.value.set(o ? "#A9BACB" : "#FFFFFF"); blobMat.opacity = o ? 0.35 : 0.24; cards.dim.value = o ? 0.84 : 1; if (fixed.glow) fixed.glow.visible = night; if (table) table.light(night); else scene.background = new Color(o ? "#10323E" : "#2F939D"); if (world) { world.light(night); scene.background = null; renderer.setClearColor(o ? "#1B2A3C" : "#A9BFD0", 1); blobMat.opacity = 0.2; } dirty = true;
  }

  // ── the loop: full speed while you move the board, 30 a second for the life on it, nothing at all when stopped or (reduced motion) still ──
  let baked = false, raf = 0, last = 0, slow = 0, draws = 0;
  function level() { // how much detail the zoom is worth
    const p = ppu(); lod.far = 1 - smooth(58, 105, p); u.uFar.value = lod.far; glowDim.value = world ? 0.38 + 0.1 * lod.far : 0.42 - 0.32 * lod.far; /* from afar the houses must stay apart */ u.uGrow.value = clamp((1.1 + 0.5 * (1 - lod.far)) / p, 0.004, 0.045) * (world ? 0.3 + 0.34 * lod.far : 1); rimGrow.value = u.uGrow.value * (night ? 1.9 : 1.25); lod.stale ||= lod.near === null; lod.near = lod.close = p > 100;
    if (!table) split();
  }
  /** Close up only the places and fields you can see get their full shape, the others stay simple. */
  function split() {
    const n = lod.near, cut = new Vector4(), sees = (x, z, r, px) => { cut.set(x, TOP, z, 1).applyMatrix4(cam.matrixWorldInverse); const D = -cut.z; if (D < -r || ppu(Math.max(D, 0.5)) < px) return false; const t = Math.tan(cam.fov * Math.PI / 360) * Math.max(D, 0) + r * 1.5; return Math.abs(cut.y) < t && Math.abs(cut.x) < t * cam.aspect + r * 1.5; };
    const P0 = new Set(n ? S.places.filter((q) => sees(q.x, q.z, 0.4, 108)).map((q) => q.id) : []), H0 = new Set(n ? B.hexes.filter((h) => sees(h.x, h.z, 0.8, 135)).map((h) => h.id) : []), key = `${n}|${[...P0]}|${[...H0]}`; if (key === lod.key && !lod.stale) return; lod.key = key; lod.stale = false;
    const two = (l, a, b, has) => { const x = [], y = []; l.forEach((o) => (has(o) ? x : y).push(o)); a.fill(x); b.fill(y); }; Object.entries(S.now).forEach(([k, l]) => (detail[k] ? detail[k].fill(l.filter((o) => P0.has(o.n))) : two(l, near[k], far[k], (o) => P0.has(o.n)))); two(S.grain, P.grain, P.grainFar, (o) => H0.has(o.h)); two(S.huts, cottages[0], cottages[1], (o) => H0.has(o.h)); [P.folk, P.hens].forEach((q) => { q.on = n; q.show(); }); foliage(n ? new Set(B.hexes.filter((h) => sees(h.x, h.z, 0.9, 100)).map((h) => h.id)) : null);
  }
  // the table look: a quick picture while something changes; once all is still, the exposures add up (./photo.js), and then nothing is drawn
  let stillAt = 0, remark = false; const marked = (deep) => { remark = false; if (!marks && !lit) return; if (!deep) table.photo.depthOnly(cam); renderer.autoClear = false; renderer.render(scene, cam); renderer.autoClear = true; };
  /** Only a mark or a light changed: is there no added-up picture yet to put it on? Then a whole new one has to come. */
  function again() { if (!table) return true; if (!plenty()) return true; remark = true; return false; }
  const plenty = () => table.photo.n > 0 && table.photo.n >= Math.min(12, table.photo.N);
  function develop(gap) {
    const f = table.photo; if (performance.now() - stillAt < 90) return false; if (leaner && !lit) { const l = leaner; leaner = null; l(); dirty = true; return true; } if (plenty() && (remark || (lit && gap > 31))) { over(); return true; }
    if (f.n >= f.N) return false; place(); f.expose(cam); if (f.n === f.N || f.n > 11 && f.n % 6 === 0) over(); return true;
  }
  const over = () => { place(); cards.scr.value.set(W, H); spotU.uPx.value = 1 / ppu(); if (lit && lit.from == null) lit.from = performance.now() - lit.age; glowLit(); table.photo.show(); marked(); draws += 1; };
  /** The starting view, whatever the present one is: for the dice. */
  function homeView() {
    if (!B || W < 2) return null; const old = { ...v }; Object.assign(v, HOME, { d: fitD, ...mid0 }); place(); const m = new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), q = new Vector3(); Object.assign(v, old); place();
    return { W, H, edge: W / 2 / ppu(fitD), key: [B.key, B.shape, Math.round(W), Math.round(H), ...m.elements.map((e) => e.toFixed(3))].join(), project: (p) => { q.set(...p).applyMatrix4(m); return [(q.x + 1) * W / 2, (1 - q.y) * H / 2]; } };
  }
  const toss = table ? opt.kit.makeToss({ table, view: homeView, avoid: () => opt.avoid?.() || [], idle: () => !!raf && !fingers.size && !tween, changed: () => { dirty = true; } }) : null;
  /** Is the full picture too much for this phone? The middle one of its last nine drawing times tells, never the first few (those still make the programs). One way only: no going back up. */
  const costs = []; let seenCosts = 0, leaner = null; // leaner: what has to change, done as soon as all is still, never in the middle of a throw
  function grade(ms) {
    if (typeof opt.level === "number" || (seenCosts += 1) <= 4) return; costs.push(ms); if (costs.length > 9) costs.shift(); if (costs.length < 9) return; const mid = [...costs].sort((a, b) => a - b)[4], f = table.photo;
    if (!f.lean) { if (mid > 45) leaner = () => { f.lighter(); sharp(Math.min(dpr, 1.5)); opt.onLight?.(); }; } else if (mid > 75) { if (dpr > 1) leaner = () => sharp(1); else if (mid > 150) opt.onSlow?.(); } if (leaner) { costs.length = 0; seenCosts = 0; }
  }
  function draw() { place(); level(); glowLit(); cards.scr.value.set(W, H); spotU.uPx.value = 1 / ppu(); moonlight(); cards.lift.value = 0.1 + 0.2 * (1 - smooth(0.5, 0.95, v.el)); world?.frame(clock, v.d); sea.u.uT.value = clock; sea.u.uFree.value = [free[0] * dpr, free[1] * dpr]; baked = renderer.shadowMap.needsUpdate; if (table) { stillAt = performance.now(); table.photo.quick(cam); marked(true); } else renderer.render(scene, cam); world?.drawn(); if (lit && lit.from == null) lit.from = performance.now() - lit.age; dirty = false; draws += 1; }
  /** A slower phone gets fewer pixels first, then the offer to go back to the flat board; after a good while the pixels come back (each time it was too much, the wait doubles).
   *  Only quiet frames count: what a drag, a spin or the frame after it cost says little about the board at rest. */
  const FULL = dpr; let good = 0, wait = 200, rest = 0;
  function pace(gap, busy) {
    if (busy) { rest = 3; return; } if (rest > 0) { rest -= 1; return; } if (gap > 1500 || opt.manual) return;
    if (gap > 75) { good = 0; slow += 1; if (slow > 25) { slow = 0; if (dpr > 1) { sharp(Math.max(1, dpr - 0.35)); wait = Math.min(6400, wait * 2); } else opt.onSlow?.(); } return; }
    slow = Math.max(0, slow - 1); if (dpr < FULL && (good += 1) >= wait) { good = 0; sharp(Math.min(FULL, dpr + 0.35)); }
  }
  function sharp(d) { dpr = d; renderer.setPixelRatio(d); dirty = true; }
  function lighter() { world.lighter(); foliage(null); renderer.shadowMap.needsUpdate = true; if (dpr > 1.5) sharp(1.5); opt.onLight?.(); }
  /** While it swings: false when the pictures take too long to look like a movement (over 50 ms). Going to 3D you are there at once; going to the flat board it fades where it is. */
  function keepsUp(gap) {
    const q = tween; if (q.n++ > 0) { lag = q.n === 2 ? gap : lag * 0.6 + gap * 0.4; q.bad = gap > 50 ? (q.bad || 0) + 1 : 0; } if (q.hold || q.bad < 3 || !q.bad || opt.swing === "always") return true;
    tween = null; if (!q.leave) Object.assign(v, q.to); q.done?.(); return false;
  }
  /** The view straight down in which the point (x, z) of the board lies at (px, py) and one unit is k px: exactly over the flat board. */
  function above(x, z, px, py, k) { const o = { yaw: Math.round(v.yaw / TAU) * TAU, el: Math.PI / 2 - 1e-3, d: H / (2 * Math.tan(cam.fov * Math.PI / 360) * k), x, z }; place(o); const q = new Vector3(x, TOP, z).project(cam); o.x += ((q.x + 1) * W / 2 - px) / k; o.z += ((1 - q.y) * H / 2 - py) / k; place(); return o; }
  /** w95 One island that stands up. swing({ from }): the picture lies as from says until release(ms), then goes to the view you had; swing({ to, ms, done }): from here down to the flat board, after which
   *  the view you had is kept for next time; swing({ ms }) while that goes on: back up again. */
  function swing({ from = null, to = null, ms = 600, done = null }) {
    vel = { yaw: 0, el: 0 }; cut = null; dirty = true; if (to) { kept0 ||= { ...(tween ? tween.to : v) }; tween = { swing: true, leave: true, from: { ...v }, to, t: 0, ms, done, n: 0 }; return; }
    const goal = kept0 || { ...(tween ? tween.to : v) }; kept0 = null; tween = { swing: true, from: from || { ...v }, to: goal, t: 0, ms, done, n: 0, hold: !!from }; if (from) Object.assign(v, from);
  }
  /** Ready to go up, in ms; 0: there at once. */
  function release(ms) { if (!tween?.hold) return; tween.hold = false; tween.ms = ms; if (!ms) { Object.assign(v, tween.to); tween = null; } dirty = true; }
  /** The flat board has taken over: the view from before the swing, for the next time. */
  function settle() { if (kept0) { Object.assign(v, kept0); kept0 = null; } tween = null; cut = null; }
  function tick(ts) {
    raf = requestAnimationFrame(tick); if (world?.poll()) lighter(); if (lit && lit.from != null && performance.now() - lit.from >= LIT) glowLit(); const active = fingers.size || tween || jobs.length || Math.abs(vel.yaw) + Math.abs(vel.el) > 2e-4, still0 = calm(), gap = ts - last; if (table) { if (!table.photo.ready(dirty)) return; /* the graphics chip is still busy: skip, the time goes on */ if (table.busy) { table.rolling(performance.now()); dirty = true; } if (!dirty && !active && (!lit || table.photo.N)) { if (develop(gap)) last = ts; return; } } if (!dirty && !active && (still0 || gap < 31)) return; const dt = Math.min(0.1, gap / 1000 || 0); last = ts; pulse += (Math.min(gap || 0, 400) - pulse) * 0.3;
    if (tween?.swing && first != null && !keepsUp(gap)) { /* (a slow phone: only the fade) */ } else if (tween?.hold) Object.assign(v, tween.from); else if (tween) { tween.t = Math.min(1, tween.t + Math.min(gap, 300) / (tween.ms || 600)); /* by the clock: on a slow phone it is over just as soon */ const k = smooth(0, 1, tween.t); ["yaw", "el", "d", "x", "z"].forEach((n) => { v[n] = tween.from[n] + (tween.to[n] - tween.from[n]) * k; }); if (tween.t >= 1) { const q = tween; tween = null; q.done?.(); } } else if (!fingers.size && !still0) { v.yaw += vel.yaw; v.el += vel.el; const f = Math.exp(-Math.min(gap, 300) * 0.005); vel.yaw *= f; vel.el *= f; keep(); }
    if (!still0) clock += dt; life(clock, still0 ? 0 : dt, Math.min(gap || 0, 400) / 1000 /* building goes by the clock: on a slow phone it is over just as soon */);
    if (!still0 && !table) pace(gap, active || !!lit);
    draw(); keepTrail();
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; }
  function start() { stop(); if (dead || opt.manual) return; last = performance.now(); first = null; slow = 0; dirty = dirty || again(); if (lit && lit.from == null) light([]); /* an old roll that was never in sight */ raf = requestAnimationFrame(tick); }
  on("webglcontextlost", (e) => { e.preventDefault(); stop(); if (!dead) opt.onLost?.(); });
  function dispose() { if (dead) return; dead = true; stop(); world?.stop(); off.abort(); pools.forEach((p) => p.free()); Object.values(fixed).forEach((m) => m.geometry.dispose()); toss?.free(); table?.free(); trash.forEach((o) => o.dispose()); sun.shadow.map?.dispose(); sun.dispose(); scene.clear(); renderer.renderLists.dispose(); renderer.dispose(); renderer.forceContextLoss(); }
  canvas.paintNow = () => { if (!dead && B) draw(); }; // a picture of the page (Report a problem) needs a frame drawn at that very moment
  setNight(false); resize();
  return { get moving() { return !!tween || Math.abs(vel.yaw) + Math.abs(vel.el) > 0.004 || !!asSeen(performance.now()) || (!!raf && first == null); /* or it moved and that is not drawn yet */ }, get since() { return first; } /* when its first picture since start() was drawn */, get ppu() { return ppu(); }, get lifted() { return !!slid; }, above, swing, release, settle, get lag() { return lag; }, get held() { return tween?.hold ? tween.n : 0; }, get swinging() { return !!tween?.swing; }, steep, spots, nearest, onPlace, lift, lower, closer, away, ground: (x, y) => { const g = onGround(x, y); return g && [g.x, g.z]; }, get marks() { return marks; }, get moon() { return moon && { ...moon }; }, set, get ready() { return !world || world.ready; }, setNight, resize, start, stop, home, dispose, view: v, get running() { return !!raf; }, get boats() { return P.boats.mesh?.count ?? P.boats.n; }, light, seven, salvo: () => fw.salvo(), herd, birds, trips, pace, get waiting() { return later.length; }, get jump() { return jump?.at ? { ...jump.at } : null; }, get wakes() { return wakes.n; }, get lit() { return lit?.ids || []; }, get dpr() { return dpr; }, get rising() { return jobs.some((j) => !j.over); }, get jobs() { return jobs.map(({ kind, id, t, T, over, from }) => ({ kind, id, t, T, over, from })); }, finish, get fit() { return fitD; }, get draws() { return draws; }, get state() { return B; }, life: S, frame(t, dt = 0) { clock = t; level(); life(t, dt); draw(); return this.info(); }, pass(t, dt) { clock = t; life(t, dt); } /* a step of life without a picture (tests) */, touch() { dirty = true; }, get table() { return table; }, toss, zoomed() { tween = null; keep(); dirty = true; }, info: () => ({ shadows: baked /* this frame also drew the shadows again, as after every change of the board: some 20 calls more, once */, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures, dpr, ppu: Math.round(ppu()) }), project(x, y, z) { place(); const q = new Vector3(x, y, z).project(cam); return [(q.x + 1) * W / 2, (1 - q.y) * H / 2]; }, _: { scene, cam, TOP, world, fw } };
}
