// The value network's training library (plain JS, no dependencies): a softmax-over-seats gradient-boosted tree model and a small MLP,
// both trained on soft labels (W's chances) with the cross-entropy of the seats' softmax. Used by tests/vnet/train.mjs.
// A position is { X: rows (one per seat), y: W per seat (sums to 1) }; a model scores every row, the chances are the softmax per position.

export const mulberry32 = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
export function softmaxInto(sc, a, b, out) { let mx = -1e9; for (let i = a; i < b; i++) if (sc[i] > mx) mx = sc[i]; let z = 0; for (let i = a; i < b; i++) { out[i] = Math.exp(sc[i] - mx); z += out[i]; } for (let i = a; i < b; i++) out[i] /= z; }

/** Flatten positions: rows (Float64Array per feature column), the label and the group bounds. cols: the feature indices used. */
export function flatten(P, cols) {
  const N = P.reduce((a, p) => a + p.X.length, 0), C = cols.length, X = Array.from({ length: C }, () => new Float64Array(N)), y = new Float64Array(N), gs = new Int32Array(P.length + 1);
  let k = 0;
  P.forEach((p, i) => { gs[i] = k; p.X.forEach((r, q) => { for (let c = 0; c < C; c++) X[c][k] = r[cols[c]]; y[k] = Math.max(0, p.y[q]); k++; }); });
  gs[P.length] = N;
  // labels onto the simplex (a stored W is on it already; rounding)
  for (let i = 0; i < P.length; i++) { let s = 0; for (let j = gs[i]; j < gs[i + 1]; j++) s += y[j]; for (let j = gs[i]; j < gs[i + 1]; j++) y[j] = s > 0 ? y[j] / s : 1 / (gs[i + 1] - gs[i]); }
  return { X, y, gs, N, C, nP: P.length };
}

// ── gradient boosting (second order, histogram splits) ──
/** Train: D = flatten(...). o: { trees, depth, lr, lambda, minH, rowSub, colSub, bins, seed, valid (another flatten, for early stopping) } */
export function trainGBM(D, o = {}) {
  const { trees = 400, depth = 5, lr = 0.05, lambda = 1, minH = 2, rowSub = 0.8, colSub = 0.8, bins = 48, seed = 1 } = o, r = mulberry32(seed);
  const { X, y, gs, N, C, nP } = D;
  // quantile thresholds per column
  const TH = [], B = [];
  for (let c = 0; c < C; c++) {
    const s = Float64Array.from(X[c]).sort(), u = []; for (let b = 1; b < bins; b++) { const v = s[Math.floor((b * N) / bins)]; if (!u.length || v > u[u.length - 1]) u.push(v); }
    if (u.length && u[u.length - 1] >= s[N - 1]) u.pop();
    TH.push(Float64Array.from(u)); const bi = new Uint8Array(N); for (let i = 0; i < N; i++) { let lo = 0, hi = u.length; const v = X[c][i]; while (lo < hi) { const m = (lo + hi) >> 1; if (v <= u[m]) hi = m; else lo = m + 1; } bi[i] = lo; } B.push(bi);
  }
  const F = new Float64Array(N), p = new Float64Array(N), G = new Float64Array(N), H = new Float64Array(N);
  const model = { b: 0, f: [], t: [], r: [], root: [] };
  const nodeOf = new Int32Array(N);
  const vD = o.valid, vF = vD ? new Float64Array(vD.N) : null, vP = vD ? new Float64Array(vD.N) : null; let best = { loss: Infinity, k: 0 }; const hist = [];
  for (let k = 0; k < trees; k++) {
    for (let i = 0; i < nP; i++) softmaxInto(F, gs[i], gs[i + 1], p);
    for (let i = 0; i < N; i++) { G[i] = p[i] - y[i]; H[i] = Math.max(1e-6, p[i] * (1 - p[i])); }
    // sampling: positions (all seats of a position together), columns
    const use = new Uint8Array(N); for (let i = 0; i < nP; i++) if (r() < rowSub) for (let j = gs[i]; j < gs[i + 1]; j++) use[j] = 1;
    const cols = []; for (let c = 0; c < C; c++) if (r() < colSub) cols.push(c);
    // grow level by level; nodes in DFS layout afterwards
    const T = []; // { id, f, th, l, r, val }
    const mk = () => { T.push({ f: -1, th: 0, l: -1, r: -1, val: 0 }); return T.length - 1; };
    const root = mk(); nodeOf.fill(-1); for (let i = 0; i < N; i++) if (use[i]) nodeOf[i] = root;
    let level = [root];
    for (let d = 0; d <= depth; d++) {
      const nL = level.length, idx = new Map(level.map((id, j) => [id, j]));
      const GT = new Float64Array(nL), HT = new Float64Array(nL);
      for (let i = 0; i < N; i++) { const nd = nodeOf[i]; if (nd < 0) continue; const j = idx.get(nd); if (j == null) continue; GT[j] += G[i]; HT[j] += H[i]; }
      level.forEach((id, j) => { T[id].val = (-GT[j] / (HT[j] + lambda)) * lr; });
      if (d === depth) break;
      const bestS = level.map(() => ({ gain: 0, c: -1, b: -1 }));
      for (const c of cols) {
        const nb = TH[c].length + 1; if (nb < 2) continue;
        const hg = new Float64Array(nL * nb), hh = new Float64Array(nL * nb), bc = B[c];
        for (let i = 0; i < N; i++) { const nd = nodeOf[i]; if (nd < 0) continue; const j = idx.get(nd); if (j == null) continue; hg[j * nb + bc[i]] += G[i]; hh[j * nb + bc[i]] += H[i]; }
        for (let j = 0; j < nL; j++) {
          const g0 = GT[j], h0 = HT[j], base = (g0 * g0) / (h0 + lambda); let gl = 0, hl = 0;
          for (let b = 0; b < nb - 1; b++) {
            gl += hg[j * nb + b]; hl += hh[j * nb + b]; const gr = g0 - gl, hr = h0 - hl;
            if (hl < minH || hr < minH) continue;
            const gain = (gl * gl) / (hl + lambda) + (gr * gr) / (hr + lambda) - base;
            if (gain > bestS[j].gain) bestS[j] = { gain, c, b };
          }
        }
      }
      const next = [];
      level.forEach((id, j) => { const s = bestS[j]; if (s.c < 0 || s.gain < 1e-6) return; const nd = T[id]; nd.f = s.c; nd.th = TH[s.c][s.b]; nd.l = mk(); nd.r = mk(); next.push(nd.l, nd.r); });
      if (!next.length) break;
      for (let i = 0; i < N; i++) { const nd = nodeOf[i]; if (nd < 0) continue; const t = T[nd]; if (t.f < 0 || t.l < 0) { nodeOf[i] = -1; continue; } nodeOf[i] = X[t.f][i] <= t.th ? t.l : t.r; }
      level = next;
    }
    // apply to every row (sampled or not) and emit in DFS layout
    const off = model.f.length; model.root.push(off);
    const emit = (id) => { const nd = T[id], at = model.f.length; model.f.push(-1); model.t.push(0); model.r.push(-1); if (nd.f < 0 || nd.l < 0) { model.t[at] = nd.val; return at; } model.f[at] = nd.f; model.t[at] = nd.th; emit(nd.l); model.r[at] = emit(nd.r); return at; };
    emit(root);
    for (let i = 0; i < N; i++) F[i] += walk(model, off, (c) => X[c][i]);
    if (vD) {
      for (let i = 0; i < vD.N; i++) vF[i] += walk(model, off, (c) => vD.X[c][i]);
      let L = 0; for (let i = 0; i < vD.nP; i++) { softmaxInto(vF, vD.gs[i], vD.gs[i + 1], vP); for (let j = vD.gs[i]; j < vD.gs[i + 1]; j++) if (vD.y[j] > 0) L -= vD.y[j] * Math.log(Math.max(1e-9, vP[j])); }
      L /= vD.nP; hist.push(L); if (L < best.loss - 1e-6) best = { loss: L, k: k + 1 };
    }
  }
  model.hist = hist; model.best = best;
  return model;
}
const walk = (M, nd, x) => { let fi; while ((fi = M.f[nd]) >= 0) nd = x(fi) <= M.t[nd] ? nd + 1 : M.r[nd]; return M.t[nd]; };
/** Keep the first k trees of a model. */
export function truncGBM(M, k) {
  if (k >= M.root.length) return M; const end = M.root[k];
  return { b: M.b, f: M.f.slice(0, end), t: M.t.slice(0, end), r: M.r.slice(0, end), root: M.root.slice(0, k) };
}
/** Scores of the rows of D under a tree model (cols remapped: the model's feature c is D's column c). */
export function scoreGBM(M, D) { const s = new Float64Array(D.N); for (let i = 0; i < D.N; i++) { let v = M.b || 0; for (const r0 of M.root) v += walk(M, r0, (c) => D.X[c][i]); s[i] = v; } return s; }

// ── MLP (tanh hidden layers, one output score per seat row; softmax per position) ──
export function trainMLP(D, o = {}) {
  const { hidden = [32, 16], epochs = 150, lr = 0.003, l2 = 1e-4, batch = 32, seed = 1 } = o, r = mulberry32(seed);
  const { X, y, gs, N, C, nP } = D;
  const mu = new Float64Array(C), sd = new Float64Array(C);
  for (let c = 0; c < C; c++) { let m = 0; for (let i = 0; i < N; i++) m += X[c][i]; m /= N; let v = 0; for (let i = 0; i < N; i++) v += (X[c][i] - m) ** 2; mu[c] = m; sd[c] = Math.sqrt(v / N) || 1; }
  const Z = Array.from({ length: N }, (_, i) => { const z = new Float64Array(C); for (let c = 0; c < C; c++) z[c] = (X[c][i] - mu[c]) / sd[c]; return z; });
  const sizes = [C, ...hidden, 1], L = sizes.length - 1;
  const gauss = () => { let u = 0, v = 0; while (u === 0) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const Wt = [], Bs = [], mW = [], vW = [], mB = [], vB = [];
  for (let l = 0; l < L; l++) { const a = sizes[l], b = sizes[l + 1], s = 1 / Math.sqrt(a); Wt.push(Array.from({ length: b }, () => Float64Array.from({ length: a }, () => gauss() * s))); Bs.push(new Float64Array(b)); mW.push(Array.from({ length: b }, () => new Float64Array(a))); vW.push(Array.from({ length: b }, () => new Float64Array(a))); mB.push(new Float64Array(b)); vB.push(new Float64Array(b)); }
  const fwd = (z) => { const acts = [z]; let h = z; for (let l = 0; l < L; l++) { const W = Wt[l], b = Bs[l], o2 = new Float64Array(b.length); for (let k = 0; k < b.length; k++) { let s = b[k]; const w = W[k]; for (let i = 0; i < h.length; i++) s += w[i] * h[i]; o2[k] = l === L - 1 ? s : Math.tanh(s); } acts.push(o2); h = o2; } return acts; };
  const order = Array.from({ length: nP }, (_, i) => i); let t = 0;
  const vD = o.valid; const hist = []; let best = { loss: Infinity, e: 0, snap: null };
  for (let e = 0; e < epochs; e++) {
    for (let i = nP - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (let s0 = 0; s0 < nP; s0 += batch) {
      const gW = Wt.map((W) => W.map((w) => new Float64Array(w.length))), gB = Bs.map((b) => new Float64Array(b.length));
      let cnt = 0;
      for (let bi = s0; bi < Math.min(nP, s0 + batch); bi++) {
        const pi = order[bi], a = gs[pi], b = gs[pi + 1], acts = [], sc = new Float64Array(b - a), pp = new Float64Array(b - a);
        for (let j = a; j < b; j++) { const A = fwd(Z[j]); acts.push(A); sc[j - a] = A[L][0]; }
        softmaxInto(sc, 0, b - a, pp);
        for (let j = a; j < b; j++) {
          const A = acts[j - a]; let delta = new Float64Array([pp[j - a] - y[j]]);
          for (let l = L - 1; l >= 0; l--) {
            const h = A[l], W = Wt[l]; const nd = l > 0 ? new Float64Array(h.length) : null;
            for (let k = 0; k < delta.length; k++) { const dk = delta[k]; if (dk === 0) continue; gB[l][k] += dk; const gw = gW[l][k], w = W[k]; for (let i = 0; i < h.length; i++) { gw[i] += dk * h[i]; if (nd) nd[i] += dk * w[i]; } }
            if (nd) { for (let i = 0; i < h.length; i++) nd[i] *= 1 - h[i] * h[i]; delta = nd; }
          }
        }
        cnt++;
      }
      t++; const b1 = 0.9, b2 = 0.999, c1 = 1 - b1 ** t, c2 = 1 - b2 ** t;
      for (let l = 0; l < L; l++) {
        for (let k = 0; k < Wt[l].length; k++) { const w = Wt[l][k], g = gW[l][k], m = mW[l][k], v = vW[l][k]; for (let i = 0; i < w.length; i++) { const gg = g[i] / cnt + l2 * w[i]; m[i] = b1 * m[i] + (1 - b1) * gg; v[i] = b2 * v[i] + (1 - b2) * gg * gg; w[i] -= (lr * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + 1e-8); } }
        const b = Bs[l], g = gB[l], m = mB[l], v = vB[l]; for (let k = 0; k < b.length; k++) { const gg = g[k] / cnt; m[k] = b1 * m[k] + (1 - b1) * gg; v[k] = b2 * v[k] + (1 - b2) * gg * gg; b[k] -= (lr * (m[k] / c1)) / (Math.sqrt(v[k] / c2) + 1e-8); }
      }
    }
    if (vD) { const M = snap(); const s = scoreMLP(M, vD), pv = new Float64Array(vD.N); let Lv = 0; for (let i = 0; i < vD.nP; i++) { softmaxInto(s, vD.gs[i], vD.gs[i + 1], pv); for (let j = vD.gs[i]; j < vD.gs[i + 1]; j++) if (vD.y[j] > 0) Lv -= vD.y[j] * Math.log(Math.max(1e-9, pv[j])); } Lv /= vD.nP; hist.push(Lv); if (Lv < best.loss - 1e-6) best = { loss: Lv, e: e + 1, snap: M }; }
  }
  function snap() { return { mlp: Wt.map((W, l) => ({ W: W.map((w) => Array.from(w)), b: Array.from(Bs[l]) })), mu: Array.from(mu), sd: Array.from(sd) }; }
  const M = snap(); M.hist = hist; M.best = { loss: best.loss, e: best.e }; M.bestSnap = best.snap; return M;
}
export function scoreMLP(M, D) {
  const s = new Float64Array(D.N), C = D.C;
  for (let i = 0; i < D.N; i++) {
    let h = new Float64Array(C); for (let c = 0; c < C; c++) h[c] = (D.X[c][i] - M.mu[c]) / M.sd[c];
    for (let l = 0; l < M.mlp.length; l++) { const { W, b } = M.mlp[l], last = l === M.mlp.length - 1, o = new Float64Array(b.length); for (let k = 0; k < b.length; k++) { let v = b[k]; const w = W[k]; for (let j = 0; j < h.length; j++) v += w[j] * h[j]; o[k] = last ? v : Math.tanh(v); } h = o; }
    s[i] = h[0];
  }
  return s;
}
/** Chances per row from scores (softmax per position). */
export function probs(D, s) { const p = new Float64Array(D.N); for (let i = 0; i < D.nP; i++) softmaxInto(s, D.gs[i], D.gs[i + 1], p); return p; }
