"""Fond blanc -> alpha, puis vectorisation des formes (JSON de polygones + apercu)."""
import json, os
import numpy as np, cv2, potrace
from PIL import Image

OUT = "logos-3d"
os.makedirs(OUT, exist_ok=True)
S = 10  # sur-echantillonnage avant tracage


def load(p):
    return np.asarray(Image.open(p).convert("RGB")).astype(np.float32)


def white_to_alpha(rgb, noise):
    """Inverse la composition sur blanc : c = a*F + (1-a)*255."""
    a = 1 - rgb.min(axis=2) / 255
    a = np.clip((a - noise) / (1 - noise), 0, 1)
    a[a > 0.97] = 1
    safe = np.maximum(a, 1e-3)[..., None]
    f = np.clip((rgb - 255 * (1 - safe)) / safe, 0, 255)
    f[a == 0] = 0
    return Image.fromarray(np.dstack([f, a * 255]).round().astype(np.uint8), "RGBA")


def up(m, blur):
    h, w = m.shape
    r = cv2.resize(m, (w * S, h * S), interpolation=cv2.INTER_CUBIC)
    return cv2.GaussianBlur(r, (0, 0), S * blur)


def trace(cov, thr=0.5, min_area=1.5, alphamax=0.95, opttol=1.2, blur=0.45):
    """Couverture 0..1 -> liste d'anneaux (px image d'origine)."""
    bm = up(cov, blur) > thr
    rings = []
    for c in potrace.Bitmap(~bm).trace(turdsize=int(min_area * S * S), alphamax=alphamax,
                                      opticurve=True, opttolerance=opttol * S / 4):
        p0 = np.array([c.start_point.x, c.start_point.y]); pts = [p0]
        for s in c.segments:
            e = np.array([s.end_point.x, s.end_point.y])
            if s.is_corner:
                pts += [np.array([s.c.x, s.c.y]), e]
            else:
                a, b = np.array([s.c1.x, s.c1.y]), np.array([s.c2.x, s.c2.y])
                L = np.linalg.norm(a - p0) + np.linalg.norm(b - a) + np.linalg.norm(e - b)
                n = int(np.clip(L / (S * 0.9), 3, 24))
                for t in np.linspace(0, 1, n + 1)[1:]:
                    pts.append((1-t)**3*p0 + 3*(1-t)**2*t*a + 3*(1-t)*t*t*b + t**3*e)
            p0 = e
        rings.append((np.array(pts[:-1]) / S).tolist())
    return rings


def side(shape, p, q):
    """>0 au-dessus/droite de la ligne de coupe p->q."""
    y, x = np.mgrid[:shape[0], :shape[1]] + 0.5
    d = np.array(q, float) - p; d /= np.linalg.norm(d)
    return (x - p[0]) * d[1] - (y - p[1]) * d[0]


def fit_cut(rgb):
    """Droite de coupe = bord inferieur net de la lame (transition sombre -> clair)."""
    L = rgb.max(axis=2); xs, ys = [], []
    for x in range(78, 198):
        y0 = 52.6 + (x - 70.4) * 1.0525
        ys_ = np.arange(int(y0) - 5, int(y0) + 7)
        d = L[ys_ + 1, x] - L[ys_, x]
        k = int(np.argmax(d))
        if d[k] > 60:
            xs.append(x + .5); ys.append(ys_[k] + 1.0)
    xs, ys = np.array(xs), np.array(ys)
    for _ in range(5):
        m, c = np.polyfit(xs, ys, 1); r = abs(ys - m * xs - c); keep = r < max(1.0, 2 * r.std())
        xs, ys = xs[keep], ys[keep]
    print("coupe", m, c, len(xs), "residu", r[keep].max())
    return m, c


def monogram(rgb):
    m, c = fit_cut(rgb)
    p, q = (70, 70 * m + c), (204, 204 * m + c)
    h, w = rgb.shape[:2]
    y, x = np.mgrid[:h, :w] + 0.5
    s = side((h, w), p, q)
    R, G, B = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    red = np.clip((R - (G + B) / 2) / 195, 0, 1)
    dark = 1 - rgb.max(axis=2) / 255
    band = s < 11                       # zone du degrade de la lame
    blade = band & ((x < 95) & (s < 11) & (y < 79) & (x < 95.5) | (x > 125) & (x < 166) | (y > 156.5))
    dark = np.where(blade, 0, dark)
    dark = np.where(band & (x > 126), np.clip((dark - 0.6) / 0.4, 0, 1), dark)
    # prolonge le noir sous la coupe, puis decoupe exacte au demi-plan
    under = (s < 0.8) & (s > -5)
    n = np.array([m, -1]) / np.hypot(m, 1)
    mx = (x - 0.5 + n[0] * (1.6 - s)).astype(np.float32); my = (y - 0.5 + n[1] * (1.6 - s)).astype(np.float32)
    refl = cv2.remap(dark.astype(np.float32), mx, my, cv2.INTER_LINEAR)
    dark = np.where(under, refl, np.where(s < -5, 0, dark))
    from shapely.geometry import Polygon
    from shapely.ops import unary_union
    polys = None
    for r in trace(dark):
        pg = Polygon(r).buffer(0)
        polys = pg if polys is None else polys.symmetric_difference(pg)
    d = np.array([1, m]) / np.hypot(1, m); P = np.array(p)
    half = Polygon([P - d * 300, P + d * 500, P + d * 500 + n * 500, P - d * 300 + n * 500])
    cut = polys.intersection(half)
    geoms = [g for g in getattr(cut, "geoms", [cut]) if g.area > 5]
    g = [list(map(list, r.coords[:-1])) for q_ in geoms for r in [q_.exterior, *q_.interiors]]
    # lame : aiguille a bord inferieur droit, ventre max cote G
    A, Bp = np.array([70.4, 70.4 * m + c]), np.array([203.4, 203.4 * m + c])
    top = [A + (Bp - A) * t + n * 4.2 * np.sin(np.pi * t ** 1.25) ** 0.8 for t in np.linspace(0, 1, 48)]
    return trace(red), g, [[*map(list, top)]]


def preview(size, parts, path, k=5):
    im = np.full((size[1] * k, size[0] * k, 3), 235, np.uint8)
    for rings, col in parts:
        cv2.fillPoly(im, [np.round(np.array(r) * k * 16).astype(np.int32) for r in rings],
                     col[::-1], cv2.LINE_AA, 4)
    cv2.imwrite(path, im)


a = load("Logo 3-5.bmp"); b = load("Entete_4.jpg")
white_to_alpha(a, 0.01).save(f"{OUT}/logo-eg-transparent.png")
white_to_alpha(b, 0.05).save(f"{OUT}/logo-event-gesundheit-transparent.png")

RED, BLK, GRY, SUB = (206, 4, 14), (12, 12, 14), (120, 124, 130), (165, 28, 32)
data = {}

e, g, bl = monogram(a)
data["eg"] = dict(size=[a.shape[1], a.shape[0]], E=e, G=g, blade=bl)
preview(data["eg"]["size"], [(bl, GRY), (e, RED), (g, BLK)], ".work/p_eg.png")

# Recale le monogramme net du BMP sur celui, degrade, de l'en-tete
def raster(shape, rings, M, k=4):
    im = np.zeros((shape[0] * k, shape[1] * k), np.uint8)
    cv2.fillPoly(im, [np.round((np.array(r) @ M[:, :2].T + M[:, 2]) * k * 16).astype(np.int32) for r in rings], 255, cv2.LINE_AA, 4)
    return cv2.resize(im, shape[::-1], interpolation=cv2.INTER_AREA).astype(np.float32) / 255
bm = b[:180, :188]
red2 = np.clip((bm[..., 0] - bm[..., 1:].mean(axis=2)) / 195, 0, 1)
dk2 = np.clip((1 - bm.max(axis=2) / 255 - .6) / .4, 0, 1)
from scipy.optimize import minimize
def cost(v):
    M = v.reshape(2, 3)
    return ((cv2.GaussianBlur(raster(red2.shape, e, M), (0, 0), sg) - cv2.GaussianBlur(red2, (0, 0), sg)) ** 2).sum() + \
           ((cv2.GaussianBlur(raster(dk2.shape, g, M), (0, 0), sg) - cv2.GaussianBlur(dk2, (0, 0), sg)) ** 2).sum()
er = np.concatenate([np.array(r) for r in e + g])
lo, hi = er.min(0), er.max(0); L2, H2 = np.array([2, 12.]), np.array([175.6, 166.])
k = (H2 - L2) / (hi - lo); v = np.array([k[0], 0, L2[0] - lo[0] * k[0], 0, k[1], L2[1] - lo[1] * k[1]])
for sg in (3, 1):
    r = minimize(cost, v, method="Powell", options=dict(xtol=1e-4, ftol=1e-6, maxiter=40)); v = r.x
M = v.reshape(2, 3)
iou = lambda p, q: float(((p > .5) & (q > .5)).sum() / ((p > .5) | (q > .5)).sum())
print("recalage", M.round(3).tolist(), "IoU E", iou(raster(red2.shape, e, M), red2), "IoU G", iou(raster(dk2.shape, g, M), dk2))
tf = lambda rs: [(np.array(r) @ M[:, :2].T + M[:, 2]).tolist() for r in rs]
e2, g2, bl2 = tf(e), tf(g), tf(bl)

# Texte : le canal vert vaut 0 pour le rouge comme pour le noir, 255 pour le blanc
cov = 1 - b[..., 1] / 255
t = cov.copy(); t[:, :188] = 0; t[151:] = 0
sub = cov.copy(); sub[:162] = 0; sub[:, :200] = 0
bar = cov.copy(); bar[:151] = 0; bar[162:] = 0; bar[:, :200] = 0
txt = trace(t, thr=0.62, blur=0.4)
subt = trace(np.clip(sub / 0.85, 0, 1), thr=0.5, min_area=0.6, blur=0.3)
barr = trace(bar)
data["ent"] = dict(size=[b.shape[1], b.shape[0]], E=e2, G=g2, blade=bl2, text=txt, sub=subt, bar=barr)
preview(data["ent"]["size"], [(bl2, GRY), (e2, RED), (g2, BLK), (txt, RED), (subt, SUB), (barr, SUB)], ".work/p_ent.png", 4)
json.dump(data, open(".work/shapes.json", "w"))
for k, v in data.items():
    print(k, {n: len(r) for n, r in v.items()})
