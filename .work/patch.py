s=open('.work/trace.py').read()
s=s.replace('''def up(m):
    h, w = m.shape''','''def up(m, blur=0.6):
    h, w = m.shape''').replace("S * 0.35)","S * blur)")
s=s.replace("alphamax=1.0, opttol=0.4):","alphamax=1.0, opttol=0.4, blur=0.6):").replace("bm = up(cov) > thr","bm = up(cov, blur) > thr").replace("potrace.Bitmap(bm)","potrace.Bitmap(np.where(bm, 1.0, 0.0), blacklevel=0.5)")
i=s.index("def monogram"); j=s.index("def preview")
s=s[:i]+'''def fit_cut(rgb):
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
    dark = np.where(band, np.clip((dark - 0.6) / 0.4, 0, 1), dark)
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


'''+s[j:]
i=s.index("e, g = monogram"); j=s.index("# Texte :")
s=s[:i]+'''e, g, bl = monogram(a)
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
    return ((cv2.GaussianBlur(raster(red2.shape, e, M), (0, 0), sg) - cv2.GaussianBlur(red2, (0, 0), sg)) ** 2).sum() + \\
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

'''+s[j:]
s=s.replace("txt = trace(t, thr=0.62)","txt = trace(t, thr=0.62, blur=0.4)").replace("thr=0.5, min_area=0.6)","thr=0.5, min_area=0.6, blur=0.3)")
s=s.replace("text=txt,","E=e2, G=g2, blade=bl2, text=txt,").replace("[(e2, RED)","[(bl2, GRY), (e2, RED)")
open('.work/trace.py','w').write(s)
