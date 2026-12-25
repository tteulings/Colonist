# w90: paints the prints of the table board (assets/table3d/tiles.webp) with a small brush engine: every tile is built from thousands of bristle strokes, like
# gouache on card. Own compositions, nothing copied or traced, no outside pictures.   nice -n 19 python3 exp/table3d/paint.py [out.webp] [kind ...]
import sys, math, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom, rotate
N = 960; U = N / 2  # one tile is the square [-1, 1] x [-1, 1] in tile units, y down
def rgb(h): h = h.lstrip('#'); return np.array([int(h[i:i+2], 16) / 255 for i in (0, 2, 4)])
def noise(R, n, s, oct=4, stretch=(1, 1)):
    o = np.zeros((n, n)); a = 1.0; t = 0
    for k in range(oct):
        c = max(2, int(n / s * 2 ** k)); g = R.random((max(3, int(c / stretch[1])) + 3, max(3, int(c / stretch[0])) + 3)); z = zoom(g, (n / (g.shape[0] - 3), n / (g.shape[1] - 3)), order=3)[:n, :n]; o += a * z; t += a; a *= .5
    return o / t
class Brush:
    """Stamps of a flat bristle brush, by length, width and direction."""
    def __init__(s, seed=1): s.R = np.random.default_rng(seed); s.c = {}
    def stamp(s, L, W, ang, v):
        L = max(3, int(round(L / 3) * 3)) if L > 9 else max(2, int(round(L))); W = max(2, int(round(W / 2) * 2)) if W > 6 else max(1.5, round(W * 2) / 2); a = int(round(math.degrees(ang) / 9)) % 40; k = (L, W, a, v)
        if k in s.c: return s.c[k]
        r = np.random.default_rng(v * 977 + L * 13 + int(W * 7)); h, w = int(W) + 5, L + 5; y, x = np.mgrid[0:h, 0:w]; u = (x - w / 2 + .5) / (L / 2); t = (y - h / 2 + .5) / (W / 2)
        br = gaussian_filter(r.random(h), .7); br = (br - br.min()) / (np.ptp(br) + 1e-6); st = 1 - .35 * r.random(h) * (W > 5); e = np.clip((1.02 - np.abs(t) ** 2.4 - np.maximum(0, np.abs(u) - .55 * st[:, None]) ** 2 * 5) * 2.4, 0, 1)
        dry = gaussian_filter(r.random((h, w)), (.5, max(1, L * .12))); dry = (dry - dry.min()) / (np.ptp(dry) + 1e-6); m = e * np.clip(.62 + .5 * br[:, None] - np.clip(u, 0, 1) * .55 * (dry < .5), 0, 1); m = rotate(m, -a * 9, reshape=True, order=1); s.c[k] = m; return m
class Card:
    def __init__(s, base, seed): s.R = np.random.default_rng(seed); s.a = np.ones((N, N, 3)) * rgb(base); s.h = np.zeros((N, N)); s.b = Brush()
    def dab(s, x, y, ang, L, W, c, al=.9, j=.03):
        m = s.b.stamp(L * U, W * U, ang, int(s.R.integers(4))); h, w = m.shape; X = int((x + 1) * U - w / 2); Y = int((y + 1) * U - h / 2); x0, y0, x1, y1 = max(0, X), max(0, Y), min(N, X + w), min(N, Y + h)
        if x1 <= x0 or y1 <= y0: return
        q = m[y0 - Y:y1 - Y, x0 - X:x1 - X] * al; c = np.asarray(c) * (1 + s.R.normal(0, j)) + s.R.normal(0, j * .35, 3); s.a[y0:y1, x0:x1] = s.a[y0:y1, x0:x1] * (1 - q[..., None]) + c * q[..., None]; s.h[y0:y1, x0:x1] = s.h[y0:y1, x0:x1] * (1 - q * .7) + q * s.R.random()
    def fill(s, ref, ang, sizes, al=.85, j=.03, mask=None, ratio=.3):
        """Covers the card with strokes in the colours of ref, along ang (both fields)."""
        for L, k in sizes:
            r = np.dstack([gaussian_filter(ref[..., i], L * U * .16) for i in range(3)]); n = int(k * 4 / (L * L * ratio)); P = s.R.random((n, 2)) * 2 - 1
            for x, y in P:
                i, q = min(N - 1, int((y + 1) * U)), min(N - 1, int((x + 1) * U))
                if mask is not None and mask[i, q] < s.R.random(): continue
                s.dab(x, y, ang[i, q] + s.R.normal(0, .12), L * s.R.uniform(.7, 1.2), L * ratio, r[i, q], al, j)
    def line(s, pts, W, c, al=.9, j=.03, step=.6):
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            d = math.hypot(x1 - x0, y1 - y0); k = max(1, int(d / (W * 3 * step)))
            for i in range(k): t = (i + .5) / k; s.dab(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, math.atan2(y1 - y0, x1 - x0), max(W * 3.4, d / k * 1.4), W, c, al, j)
    def out(s, sat=1.0):
        # the paint has a little body: light from the upper left catches the ridges of the strokes; paper tooth
        h = gaussian_filter(s.h, .8); gy, gx = np.gradient(h); a = s.a * (1 + np.clip((gx + gy) * .34, -.07, .07))[..., None]; a *= (1 + (gaussian_filter(s.R.random((N, N)), .8) - .5) * .07)[..., None]; g = a.mean(2, keepdims=True); return np.clip(g + (a - g) * sat, 0, 1)
Y, X = np.mgrid[0:N, 0:N]; X = (X + .5) / U - 1; Y = (Y + .5) / U - 1
def mix(a, b, t): t = np.asarray(t)[..., None]; return a * (1 - t) + b * t
def hexd(x, y): x, y = abs(x), abs(y); return max(x, x * .5 + y * math.sqrt(3) / 2) - math.sqrt(3) / 2
def spread(R, n, gap, ok=lambda x, y: True, tries=9000):
    P = []
    for _ in range(tries):
        x, y = R.uniform(-1.02, 1.02, 2)
        if hexd(x, y) < .12 and ok(x, y) and all((x - a) ** 2 + ((y - b) * 1.35) ** 2 > gap * gap for a, b in P):
            P.append((x, y))
            if len(P) >= n: break
    return sorted(P, key=lambda p: p[1])
def curve(P, k=7):
    P = [tuple(2 * np.array(P[0]) - np.array(P[1]))] + list(P) + [tuple(2 * np.array(P[-1]) - np.array(P[-2]))]; o = []
    for a, b, c, d in zip(P, P[1:], P[2:], P[3:]):
        a, b, c, d = map(np.array, (a, b, c, d))
        for t in np.arange(k) / k: o.append(tuple(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)))
    return o + [tuple(P[-2])]
def flow(f, k): gy, gx = np.gradient(gaussian_filter(f, k)); return np.arctan2(gx, -gy)

def leafy(c, x, y, r, dark, mid, light, n=40):
    R = c.R; c.dab(x + r * .55, y + r * .62, .25, r * 2.3, r * .9, dark * .55, .55)
    for lay, col, k, q in ((0, dark, .5, 1), (1, mid, .42, .82), (2, light, .27, .55)):
        for _ in range(int(n * (1, .9, .55)[lay])):
            a, d = R.uniform(0, 6.283), math.sqrt(R.random()) * r * q; c.dab(x + math.cos(a) * d - lay * r * .16, y + math.sin(a) * d * .88 - lay * r * .2, R.uniform(-.9, .9), r * k, r * k * .55, col, .86, .06)
def fir(c, x, y, h, dark, mid, light):
    R = c.R; w = h * .36; c.dab(x + h * .26, y + .01, .12, h * .75, h * .2, dark * .5, .5); c.dab(x, y - h * .02, 1.57, h * .16, h * .06, rgb('#4a3524'), .9)
    k = 7
    for i in range(k):
        t = i / (k - 1); yy = y - h * .1 - t * h * .8; ww = w * (1 - t) ** .85 + h * .025
        for q in range(5 if i < 5 else 3):
            u = R.uniform(-1, 1); c.dab(x + u * ww * .6, yy + abs(u) * h * .05, u * .85 + (3.14 if u < 0 else 0), ww * .95, h * .085, mix(dark, mid, .5 - .5 * u), .92, .05)
        c.dab(x - ww * .42, yy + h * .005, 2.55, ww * .7, h * .05, light, .72, .05)
    c.dab(x, y - h * .95, 1.57, h * .16, h * .035, mid, .9)

def wood(seed):
    c = Card('#3f5d38', seed); R = c.R; f = noise(R, N, N * .5); ref = mix(rgb('#34502f'), rgb('#7d8f4e'), np.clip(f * 2.2 - .6, 0, 1)); c.fill(ref, flow(f, 20), [(.2, 1.6), (.1, 1.3)], .9, .05)
    # a brook with stones crosses the wood
    br = [(-1, .2), (-.72, .14), (-.5, .3), (-.3, .5), (-.02, .56), (.2, .72), (.34, 1)]; br = curve(br); c.line(br, .13, rgb('#5d6a45')); c.line(br, .085, rgb('#5f8f93')); c.line([(x - .01, y - .014) for x, y in br], .025, rgb('#b9d3cc'), .7)
    for _ in range(26): i = R.integers(len(br) - 1); t = R.random(); x = br[i][0] * (1 - t) + br[i + 1][0] * t; y = br[i][1] * (1 - t) + br[i + 1][1] * t; s_ = R.choice([-1, 1]); c.dab(x + s_ * .01, y + s_ * .055, 0, .035, .022, rgb('#a39d8a') * R.uniform(.75, 1.1), .95)
    far = lambda x, y: min(math.hypot(x - (a[0] * (1 - t) + b[0] * t), y - (a[1] * (1 - t) + b[1] * t)) for a, b in zip(br, br[1:]) for t in (0, .5))
    P = spread(R, 210, .096, lambda x, y: far(x, y) > .1)
    for x, y in P:
        z = f[min(N - 1, max(0, int((y + 1) * U))), min(N - 1, max(0, int((x + 1) * U)))]
        if R.random() < .6 + (z < .5) * .2: k = R.uniform(.9, 1.12); fir(c, x, y + .05, R.uniform(.24, .33), rgb('#1f3a2a') * k, rgb('#35593a') * k, rgb('#6f8f55') * k)
        else: k = R.uniform(.9, 1.1); q = R.random(); leafy(c, x, y, R.uniform(.068, .095), rgb('#2c4a29') * k, mix(rgb('#547a3a'), rgb('#7f8a3a'), q) * k, mix(rgb('#8fae58'), rgb('#bba951'), q) * k, 26)
    return c.out(.95)
def sheepy(c, x, y, s, f):
    c.dab(x + s * .3, y + s * .42, .1, s * 2.0, s * .55, rgb('#4d6330'), .6)
    for d in (-.45, .4): c.dab(x + d * s, y + s * .42, 1.57, s * .42, s * .13, rgb('#3a332c'), .95)
    c.dab(x, y, 0, s * 1.65, s * 1.02, rgb('#b9ad95'), 1)
    for _ in range(20): a = c.R.uniform(0, 6.28); d = math.sqrt(c.R.random()); c.dab(x + math.cos(a) * d * s * .6, y - s * .1 + math.sin(a) * d * s * .32, a, s * .42, s * .28, rgb('#efe6d2') * c.R.uniform(.92, 1.04), .85, .02)
    c.dab(x - s * .15, y - s * .34, 0, s * .8, s * .24, rgb('#fffaf0'), .8); c.dab(x + f * s * .92, y - s * .16, f * .6, s * .55, s * .36, rgb('#3b3530'), 1); c.dab(x + f * s * .72, y - s * .34, -f * .5, s * .28, s * .12, rgb('#51473e'), 1)
def sheep(seed):
    c = Card('#93ab58', seed); R = c.R; f = noise(R, N, N * .8, 3); hill = np.sin((Y * 1.0 + .28 * np.sin(X * 2.1 + .6) + f * 1.1) * 6.4); ref = mix(rgb('#7c9a48'), rgb('#bcc973'), np.clip(hill * .5 + .5, 0, 1)); ref = mix(ref, rgb('#d6cf86'), np.clip(noise(R, N, N * .35) * 3 - 1.75, 0, .55)); c.fill(ref, .28 * np.cos(X * 2.1 + .6) * -1.2, [(.22, 1.6), (.12, 1.4), (.06, .8)], .85, .035, ratio=.24)
    # dry stone walls and a footpath
    w = [(-1, -.36), (-.62, -.5), (-.28, -.62), (.1, -.66), (.42, -.6), (.7, -.42), (1, -.36)]; w = curve(w, 4); path = [(.98, .3), (.7, .38), (.5, .55), (.22, .66), (-.1, .7), (-.3, .84), (-.36, 1.02)]; path = curve(path); c.line(path, .07, rgb('#cdb98a'), .8); c.line([(x, y + .03) for x, y in path], .016, rgb('#8d8450'), .6)
    c.line([(x + .015, y + .035) for x, y in w], .05, rgb('#55693a'), .7)
    for (x0, y0), (x1, y1) in zip(w, w[1:]):
        for t in np.arange(0, 1, .34):
            for row in (0, 1): c.dab(x0 + (x1 - x0) * t + row * .014, y0 + (y1 - y0) * t - row * .024, math.atan2(y1 - y0, x1 - x0), .038, .025, rgb('#a9a293') * R.uniform(.72, 1.15), 1)
    for x, y in spread(R, 260, .05): c.dab(x, y, -1.4 + R.normal(0, .3), .035, .008, rgb('#5f7f38') if R.random() < .7 else rgb('#e6dda0'), .7)
    for x, y in ((-.8, -.02), (.66, -.7), (.8, .52), (-.5, .78), (-.68, -.62)): leafy(c, x, y, R.uniform(.07, .1), rgb('#3f5a2b'), rgb('#658a3e'), rgb('#a5bb62'), 30)
    for i, (x, y) in enumerate(((-.62, .3), (-.72, .5), (.62, .12), (.72, -.12), (.0, -.82), (-.26, -.78), (.12, .56), (-.52, -.26), (.42, .82), (-.16, .92))): sheepy(c, x, y, R.uniform(.062, .074), 1 if i % 2 else -1)
    return c.out(.95)
def wheat(seed):
    c = Card('#d3a245', seed); R = c.R; f = noise(R, N, N * .9, 3); row = Y * .82 + .3 * np.sin(X * 1.7 - .5) + f * .25; side = (X * .7 - Y * .5 + .12 * np.sin(Y * 4)) > .12; ang = np.where(side, 1.15 + .25 * np.sin(Y * 3), np.arctan(-.3 * 1.7 / .82 * np.cos(X * 1.7 - .5)))
    wave = np.where(side, np.sin((X * .92 - Y * .4 + .1 * np.sin(Y * 3)) * 62), np.sin(row * 66)); ref = mix(rgb('#b07a28'), rgb('#ecc765'), np.clip(wave * .5 + .5, 0, 1)); ref = np.where(side[..., None], ref * np.array([1.02, .95, .82]), ref); c.fill(np.where(side[..., None], rgb('#c48f35'), rgb('#d9aa4b')) * (.86 + .28 * f)[..., None], ang, [(.2, 1.5)], .9, .05); c.fill(ref, ang, [(.085, 2.4), (.05, 1.4)], .85, .05, ratio=.2)
    P = spread(R, 1500, .021, tries=14000)
    for x, y in P: i, q = int(np.clip((y + 1) * U, 0, N - 1)), int(np.clip((x + 1) * U, 0, N - 1)); c.dab(x, y, -1.35 + R.normal(0, .22), .034, .009, rgb('#f6dc8c') if R.random() < .6 else rgb('#8f611f'), .75)
    tr = [(-.42, -1), (-.3, -.7), (-.02, -.42), (.2, -.12), (.42, .3), (.5, .62), (.76, 1)]; tr = curve(tr); c.line([(x + .06, y) for x, y in tr], .055, rgb('#7d8440'), .8); c.line(tr, .085, rgb('#c8a873')); c.line([(x - .02, y) for x, y in tr], .014, rgb('#8d6d40'), .7); c.line([(x + .025, y) for x, y in tr], .014, rgb('#8d6d40'), .7)
    for x, y in ((-.72, -.3), (-.62, .22), (-.78, .36), (-.36, .66), (-.12, .84), (.72, -.2), (.34, -.76), (.56, -.62), (.1, .6)):
        c.dab(x + .06, y + .055, .1, .2, .06, rgb('#8a5e22'), .6)
        for i in range(24): u = R.uniform(-1, 1); c.dab(x + u * .048, y - .015 + abs(u) * .012, -1.57 + u * .55, .13, .015, mix(rgb('#a87226'), rgb('#f7df97'), .5 - .45 * u), .92, .05)
        c.dab(x, y + .006, 0, .068, .02, rgb('#83531c'), .95)
    for x, y in ((-.02, -.72), (.78, .2), (-.76, -.02)): leafy(c, x, y, .072, rgb('#4b5c2a'), rgb('#7c8c3e'), rgb('#b9b45c'), 26)
    return c.out(.93)
def brick(seed):
    c = Card('#b5613f', seed); R = c.R; f = noise(R, N, N * .75, 4); d = np.hypot((X + .55) * .75, (Y - .35) * 1.05) + f * 1.15 - .35; lev = np.floor(d * 5.2) / 5.2; fr = d * 5.2 - np.floor(d * 5.2); ref = mix(rgb('#8c3f2a'), rgb('#d98c62'), np.clip(lev * 1.15 - .28, 0, 1)); ref = mix(ref, rgb('#5f2a1f'), np.clip(1 - fr * 5, 0, 1) * .85); ref = mix(ref, rgb('#eeb58a'), np.clip((fr - .8) * 6, 0, 1) * .7)
    g = flow(d, 14); c.fill(ref, g, [(.17, 1.6), (.085, 1.8), (.045, 1.3)], .86, .05, ratio=.24)
    for x, y in spread(R, 230, .06): c.dab(x, y, R.uniform(-.3, .3), R.uniform(.015, .04), R.uniform(.01, .02), (rgb('#efbf97') if R.random() < .5 else rgb('#6b3022')), .8)
    # stacks of fresh bricks beside a drying shed's mat, a clay pool, dry scrub
    def stack(x, y, n, m):
        c.dab(x + .07, y + .05, .1, .1 * n + .06, .07, rgb('#5d2a1e'), .65)
        for r_ in range(m):
            for i in range(n): xx = x + (i - (n - 1) / 2) * .068 + (r_ % 2) * .02; yy = y - r_ * .034; c.dab(xx, yy, 0, .062, .031, rgb('#7c3422'), 1); c.dab(xx - .003, yy - .006, 0, .056, .02, rgb('#d5764e') * R.uniform(.88, 1.12), 1)
        c.dab(x, y - m * .034 + .008, 0, .068 * n, .016, rgb('#f2b48b'), .7)
    stack(-.6, .3, 4, 4); stack(.6, -.34, 3, 4); stack(.24, .8, 4, 3); stack(-.1, -.74, 3, 3)
    for rr, col in ((.17, '#7b4632'), (.14, '#5f8486'), (.1, '#86aaa6')): c.dab(.64, .36, .1, rr * 1.9, rr * .82, rgb(col), .95)
    c.dab(.6, .335, .1, .12, .016, rgb('#d7e5dc'), .8)
    for x, y in ((-.78, -.08), (-.52, -.6), (.34, -.8), (.76, .02), (-.36, .74), (.52, .66), (-.74, .52)): leafy(c, x, y, R.uniform(.04, .062), rgb('#55562c'), rgb('#7f7f40'), rgb('#b5a65b'), 18)
    return c.out(.92)
def peak(c, x, y, w, h, snow):
    R = c.R; k = 9; rid = [(x + R.normal(0, .014) + (i / k) * w * .1, y - h + i / k * h) for i in range(k + 1)]; c.dab(x + w * .4, y + .01, .1, w * 1.1, h * .16, rgb('#39424b'), .5)
    for i in range(int(210 * w * h / .1)):
        t = R.random() ** .75; yy = y - h + t * h; half = w * .5 * t ** .92 * (1 + .14 * math.sin(t * 17 + x * 9)); u = R.uniform(-1, 1); rx = x + t * w * .1; lit = u < 0; xx = rx + u * half; cr = math.sin(u * 7 + t * 9 + x * 5) * .5 + .5
        base = mix(rgb('#8a939b'), rgb('#cfcfc6'), cr * .8) if lit else mix(rgb('#3d4854'), rgb('#6c7680'), cr * .7)
        if t < snow * (1 + .5 * math.sin(u * 9 + x * 7)): base = rgb('#fbfaf4') if lit else rgb('#aebccb')
        c.dab(xx, yy, (2.05 if lit else 1.05) + R.normal(0, .14), .1 * (.5 + t * .6), .022, base, .92, .04)
    c.line(rid, .01, rgb('#f0eee4'), .6)
def ore(seed):
    c = Card('#7d858b', seed); R = c.R; f = noise(R, N, N * .5); ref = mix(rgb('#5f6b5c'), rgb('#a3a594'), np.clip(f * 2 - .5, 0, 1)); c.fill(ref, flow(f, 16), [(.17, 1.6), (.08, 1.2)], .88, .05)
    for x, y in spread(R, 160, .07): c.dab(x, y, R.uniform(-.4, .4), R.uniform(.02, .05), R.uniform(.014, .028), rgb('#c2c0b2') * R.uniform(.6, 1.05), .9)
    for x, y, w, h, s in ((-.3, -.5, .6, .5, .5), (.34, -.46, .66, .56, .5), (0, -.34, .5, .42, .42), (-.72, -.2, .5, .46, .36), (.74, -.1, .5, .46, .34), (-.66, .24, .5, .4, .25), (.66, .34, .5, .42, .25), (-.42, .66, .56, .36, .16), (.4, .74, .56, .36, .16), (0, .92, .5, .3, .1)): peak(c, x, y, w, h, s)
    for x, y in spread(R, 46, .1, lambda x, y: y > .1 or abs(x) > .6): h = R.uniform(.075, .12); fir(c, x, y, h, rgb('#25392f'), rgb('#3e5c44'), rgb('#71886a'))
    for x, y in ((-.18, .6), (.16, .56), (.8, .1)):  # veins with ore
        for _ in range(9): c.dab(x + R.normal(0, .035), y + R.normal(0, .02), R.uniform(-1, 1), .022, .012, rgb('#d99a55') if R.random() < .6 else rgb('#f1d9a0'), .95)
    return c.out(.95)
def desert(seed):
    c = Card('#dcc294', seed); R = c.R; f = noise(R, N, N * 1.1, 3); u = (Y + .22 * np.sin(X * 2.3 + 1) + .1 * np.sin(X * 5.1) + f * .5) * 3.1; fr = u - np.floor(u); ref = mix(rgb('#f1dfb8'), rgb('#c79f69'), np.clip(fr * 1.15 - .1, 0, 1) ** 1.6); ref = mix(ref, rgb('#fbeecb'), np.clip(1 - fr * 9, 0, 1)); c.fill(ref, np.arctan(-(.22 * 2.3 * np.cos(X * 2.3 + 1) + .51 * np.cos(X * 5.1))), [(.22, 1.7), (.1, 1.9), (.05, 1.1)], .85, .03, ratio=.2)
    for x, y in spread(R, 120, .07): c.dab(x, y, R.uniform(-.2, .2), .05, .007, rgb('#b18a58'), .5)
    for x, y in ((-.62, .22), (.58, -.42), (.3, .7), (-.3, -.66), (.76, .24), (-.48, .7)):
        c.dab(x + .05, y + .03, .1, .16, .045, rgb('#a27c4c'), .6)
        for _ in range(16): a = R.uniform(-2.7, -.45); c.dab(x + math.cos(a) * .035, y + math.sin(a) * .035, a, .085, .011, mix(rgb('#59683a'), rgb('#a6a862'), R.random()), .95)
    for x, y in spread(R, 11, .3): 
        for i in range(3): c.dab(x + i * .03, y + (i % 2) * .015, .1, .055, .034, rgb('#a58c6b') * R.uniform(.8, 1.15), .95)
        c.dab(x - .005, y - .012, .1, .04, .012, rgb('#eadcc0'), .8)
    return c.out(.95)
def gold(seed):
    c = Card('#a98a4a', seed); R = c.R; f = noise(R, N, N * .6); ref = mix(rgb('#7e7440'), rgb('#cdb068'), np.clip(f * 2 - .5, 0, 1)); c.fill(ref, flow(f, 18), [(.18, 1.6), (.08, 1.4)], .88, .05); br = [(-1, -.5), (-.62, -.42), (-.5, -.1), (-.6, .3), (-.3, .62), (.1, .62), (.4, .74), (.62, 1)]; br = curve(br)
    c.line(br, .2, rgb('#d9bd78')); c.line(br, .13, rgb('#4f8a8e')); c.line([(x - .02, y - .02) for x, y in br], .03, rgb('#b7d6cd'), .8)
    for x, y in spread(R, 330, .045): 
        if R.random() < .55: c.dab(x, y, R.uniform(-1, 1), .026, .017, rgb('#ffd45c') if R.random() < .6 else rgb('#a8731d'), .95)
    for x, y in spread(R, 20, .24): leafy(c, x, y, R.uniform(.05, .08), rgb('#4b5a2c'), rgb('#78863c'), rgb('#b4b05c'), 22)
    return c.out(.95)
def water(seed):
    # repeats: strokes that leave on one side come in on the other
    global N, U; c = Card('#4f98a0', seed); R = c.R; a = c.a; big = None
    f = np.zeros((N, N))
    for k in range(1, 7):
        for _ in range(3): f += np.sin(2 * np.pi * (R.integers(-k, k + 1) * X / 2 + k * Y / 2) + R.uniform(0, 6.28)) / (k + 1)
    f = (f - f.min()) / np.ptp(f)
    def put(x, y, *q):
        st = R.bit_generator.state
        for dx in (0, 2, -2):
            for dy in (0, 2, -2):
                if abs(x + dx) < 1.3 and abs(y + dy) < 1.3: c.R.bit_generator.state = st; c.dab(x + dx, y + dy, *q)
    for L, n in ((.3, 900), (.18, 1900), (.1, 2600)):
        for x, y in R.random((n, 2)) * 2 - 1: v = f[int((y + 1) * U) % N, int((x + 1) * U) % N]; put(x, y, R.normal(0, .12), L * R.uniform(.7, 1.3), L * .2, mix(rgb('#7f8f90'), rgb('#d6dedb'), v) , .7, .04)
    for x, y in R.random((150, 2)) * 2 - 1: put(x, y, R.normal(0, .1), .11, .011, rgb('#fdfdf8'), .7, .02)
    return c.out(1)
KINDS = dict(wood=wood, sheep=sheep, wheat=wheat, brick=brick, ore=ore, desert=desert, gold=gold, water=water)
if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else 'assets/table3d/tiles.webp'; only = sys.argv[2:]; S = 512; A = Image.new('RGB', (S * 4, S * 2)); prev = Image.open(out + '.png') if only else None
    if prev: A.paste(prev)
    for i, (k, fn) in enumerate(KINDS.items()):
        if only and k not in only: continue
        im = Image.fromarray((np.clip(fn(40 + i), 0, 1) * 255).astype('uint8')).resize((S, S), Image.LANCZOS); A.paste(im, ((i % 4) * S, i // 4 * S)); print(k, flush=True)
    A.save(out + '.png'); A.save(out, quality=82, method=6)
