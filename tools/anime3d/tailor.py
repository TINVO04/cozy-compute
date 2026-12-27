"""Clothes cut anew from garments that are there already: cloth that is painted out is not drawn, so a hoodie becomes a T-shirt and
long trousers become shorts.

  tailor.py <folder of the garments and bodies> [new name ...]

As in `repaint.py` the folds of the old cloth are the light and shadow of the new one. Afterwards the note of what skin the garment
hides is worked out again. People are drawn small, some sixteen dots of cloth to one on the screen: whatever is to be seen has to be big.
Pictures are 1024 dots wide. Hoodie: sleeves left and right of 312 and 714 above 450, hood and strings above, the front between 310 and 715
round x = 512, the back split at both edges. Dress: sleeves left of 265 and right of 759, bodice between them, below 535 the skirt all round.
"""
import json
import os
import struct
import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.spatial import cKDTree
from pack import hide
from repaint import BLACK, GOLD, dyed, fluffy, lay, light, mask, repaint
from vrm import Vrm

C = lambda *c: np.array(c, float)
WHITE, CREAM, NAVY, SKY, CYAN = C(250, 249, 246), C(246, 232, 206), C(38, 50, 92), C(140, 190, 232), C(70, 226, 232)
#: The strings, and the outline of the hood: its lower edge runs close by the shoulders of the sleeves.
STRINGS = ((349, 426, 374, 648), (652, 426, 677, 648))
_EDGE = [(234, 108), (240, 137), (264, 154), (288, 167), (312, 180), (336, 198), (360, 217), (384, 240), (408, 264), (432, 289), (456, 306), (512, 314)]
HOOD = [(400, 0), *_EDGE, *((1024 - x, y) for x, y in reversed(_EDGE)), (624, 0)]
SIDES = ((0, 312), (712, 1024))
SLEEVES = ((0, 0, 314, 505), (712, 0, 1024, 505))


def shape(size, *polygons, soft=1.2):
    """1 inside the polygons, the same as `mask` does for boxes."""
    im = Image.new('L', (size[1], size[0]), 0); d = ImageDraw.Draw(im); [d.polygon([tuple(q) for q in p], fill=255) for p in polygons]; return np.asarray(im.filter(ImageFilter.GaussianBlur(soft)), float)[..., None] / 255


def away(p, *boxes, polygons=()):
    """Cuts the cloth off there."""
    for x0, y0, x1, y1 in boxes: p[max(0, y0):y1, max(0, x0):x1, 3] = 0
    if polygons: p[..., 3] = np.where(shape(p.shape, *polygons, soft=.1)[..., 0] > .5, 0, p[..., 3])


def folds(p, white=226., soft=1.): return 1 + (light(p) / white - 1) * soft


def star(x, y, r, points=5, inner=.40, turn=0.):
    a = turn - np.pi / 2 + np.arange(points * 2) * np.pi / points; k = np.where(np.arange(points * 2) % 2, r * inner, r); return np.c_[x + np.cos(a) * k, y + np.sin(a) * k]


def disc(x, y, rx, ry=None): a = np.linspace(0, 2 * np.pi, 28); return np.c_[x + np.cos(a) * rx, y + np.sin(a) * (ry or rx)]


def ring(p, cloth, wide=20):
    """The ribbed edge of a round neck, front and back, and the collar inside it, which is what is left of the hood."""
    lay(p, mask(p.shape, (330, 305, 700, 440)), cloth)
    outer, inner = shape(p.shape, disc(512, 470, 88 + wide, 62 + wide)), shape(p.shape, disc(512, 470, 88, 62)); m = np.clip(outer - inner, 0, 1); m[:470] = 0; lay(p, m, cloth); lay(p, mask(p.shape, (96, 500, 246, 500 + wide + 16), (778, 500, 930, 500 + wide + 16)), cloth)


def hemmed(x0, x1, top, under, wide=0):
    """Everything below the hem of a short sleeve. It is a little longer at its underside, the edges of the picture."""
    x = np.linspace(x0, x1, 21); y = top + (under - top) * np.abs(np.linspace(-1, 1, 21)) ** 2.; return np.r_[np.c_[x, y - wide], [[x1, 510], [x0, 510]] if not wide else np.c_[x, y][::-1]]


def tee(colour, trim=None, print_=None, arms=None, short=262):
    def paint(p):
        shade = folds(p, 226, .85); body = dyed(shade, colour); p[..., :3] = body; edge = dyed(shade, trim if trim is not None else colour * .82)
        if arms is not None: lay(p, mask(p.shape, *SLEEVES), dyed(shade, arms))
        if print_: print_(p, shade)
        ring(p, edge); lay(p, shape(p.shape, *(hemmed(x0, x1, short, short + 26, 24) for x0, x1 in SIDES)), edge); lay(p, mask(p.shape, (90, 846, 940, 872)), edge); away(p, *STRINGS, (90, 872, 940, 1024), polygons=[HOOD] + [hemmed(x0, x1, short, short + 26) for x0, x1 in SIDES])
    return paint


def flag(p, shade): lay(p, shape(p.shape, star(512, 690, 104)), dyed(shade, C(255, 222, 40)))


def number(p, shade):
    """Ten on the back, across the seam, a smaller one before the heart, and stripes down the sides."""
    w = dyed(shade, WHITE); seven = lambda b, x, y, s: [(x + a * s, y + c * s, x + e * s, y + d * s) for a, c, e, d in b]; one, nought = [(1.0, 0, 2.0, 5), (.3, .5, 1.2, 1.4)], [(0, 0, 3, 1), (0, 4, 3, 5), (0, 0, 1, 5), (2, 0, 3, 5)]
    lay(p, mask(p.shape, *seven(one, 806, 610, 46), *seven(nought, 118, 610, 46), *seven(one, 506, 600, 16), *seven(nought, 552, 600, 16)), w); lay(p, mask(p.shape, (296, 640, 326, 990), (700, 640, 730, 990), (138, 90, 168, 262), (856, 90, 886, 262)), w)


def duck(p, shade):
    eyes = [disc(462, 640, 15, 20), disc(562, 640, 15, 20)]; lay(p, shape(p.shape, disc(512, 706, 62, 26)), dyed(shade, C(240, 128, 36))); lay(p, shape(p.shape, disc(512, 699, 40, 4)), dyed(shade, C(150, 66, 20))); lay(p, shape(p.shape, *eyes), BLACK); lay(p, shape(p.shape, disc(467, 633, 5), disc(567, 633, 5)), WHITE); lay(p, shape(p.shape, disc(418, 690, 20, 12), disc(606, 690, 20, 12)), C(250, 160, 120))


def duckling(p):
    """A yellow hoodie with the face of the ducks that are lost in town."""
    shade = folds(p); p[..., :3] = dyed(shade, C(255, 212, 70)); duck(p, shade); orange = dyed(shade, C(240, 140, 46)); lay(p, mask(p.shape, (0, 398, 312, 520), (714, 398, 1024, 520), (90, 928, 940, 1024)), orange)


def neon(p):
    """Black, with lines that seem to shine at the hood, pocket and cuffs."""
    shade = folds(p); p[..., :3] = dyed(shade, C(48, 48, 60)); glow = dyed(np.maximum(shade, .95), CYAN); pink = dyed(np.maximum(shade, .95), C(255, 92, 176))
    lay(p, mask(p.shape, (0, 372, 312, 390), (714, 372, 1024, 390), (90, 902, 940, 920)), glow); lay(p, mask(p.shape, (0, 338, 312, 352), (714, 338, 1024, 352), (90, 872, 940, 886)), pink); lay(p, mask(p.shape, (330, 418, 372, 648), (650, 418, 692, 648)), glow)
    lay(p, np.clip(shape(p.shape, star(512, 660, 92, 4, .30)) - shape(p.shape, star(512, 660, 54, 4, .30)), 0, 1), glow)


def varsity(p):
    """A baseball jacket: pale sleeves, striped ribs, press studs and a letter."""
    shade = folds(p); p[..., :3] = dyed(shade, C(140, 34, 50)); cream = dyed(shade, CREAM); lay(p, mask(p.shape, *SLEEVES), cream); dark = dyed(shade, NAVY)
    ribs = (0, 396, 312, 505), (714, 396, 1024, 505), (90, 924, 940, 1024); lay(p, mask(p.shape, *ribs), dark); lay(p, mask(p.shape, (0, 416, 312, 430), (714, 416, 1024, 430), (90, 946, 940, 960)), cream)
    lay(p, mask(p.shape, (506, 520, 518, 924)), dark); lay(p, shape(p.shape, *(disc(534, y, 10) for y in range(590, 920, 76))), cream); lay(p, mask(p.shape, (550, 612, 624, 716)), cream); lay(p, mask(p.shape, (560, 622, 576, 706), (560, 622, 604, 638), (560, 656, 604, 670), (560, 690, 604, 706), (596, 630, 612, 698)), dark); ring(p, dark, 26); away(p, *STRINGS, polygons=[HOOD])


def checked(ground, dark, pale, period=128):
    def paint(shape_):
        h, w = shape_[:2]; y, x = np.mgrid[:h, :w]; band = lambda v, at, wide: ((v - at) % period < wide).astype(float); a, b = band(x, 0, period * .42), band(y, 0, period * .42); c = ground * np.ones((h, w, 1)); c = c * (1 - .38 * (a + b)[..., None]) + dark * (.38 * (a + b))[..., None]
        thin = np.clip(band(x, period * .68, period * .07) + band(y, period * .68, period * .07), 0, 1)[..., None]; return c * (1 - .7 * thin) + pale * .7 * thin
    return paint


def flannel(p):
    """A checked shirt, buttoned up."""
    shade = folds(p); cloth = checked(C(196, 58, 48), C(44, 34, 52), CREAM)(p.shape); s = shade[..., None]; p[..., :3] = np.clip(cloth * (.35 + .65 * np.minimum(s, 1.12)), 0, 255); edge = dyed(shade, C(120, 36, 40))
    lay(p, mask(p.shape, (490, 524, 498, 1000), (528, 524, 536, 1000)), edge); lay(p, shape(p.shape, *(disc(513, y, 9) for y in range(570, 960, 72))), CREAM); lay(p, mask(p.shape, (0, 398, 312, 410), (714, 398, 1024, 410)), edge); ring(p, edge, 30); away(p, *STRINGS, polygons=[HOOD])


def ba_ba(p):
    """The blouse of the South: a plain round neck, a row of buttons and two pockets low in front."""
    shade = folds(p); violet = C(150, 104, 172); p[..., :3] = dyed(shade, violet); deep = dyed(shade, violet * .62); lay(p, mask(p.shape, (500, 530, 506, 1000), (538, 530, 544, 1000)), deep); lay(p, shape(p.shape, *(disc(522, y, 10) for y in range(580, 960, 84))), WHITE)
    for x0, x1 in ((378, 478), (560, 660)): lay(p, np.clip(mask(p.shape, (x0, 806, x1, 922)) - mask(p.shape, (x0 + 8, 822, x1 - 8, 914)), 0, 1), deep)
    ring(p, deep, 12); away(p, *STRINGS, (0, 432, 312, 505), (714, 432, 1024, 505), polygons=[HOOD, [(312, 900), (288, 1024), (336, 1024)], [(714, 900), (690, 1024), (738, 1024)]])


def wrapped(p):
    """The jacket of the martial hall: one side over the other, a dark edge and a knotted belt."""
    shade = folds(p); p[..., :3] = dyed(shade, WHITE); trim = dyed(shade, C(36, 40, 62)); lay(p, shape(p.shape, [(596, 486), (634, 486), (470, 812), (432, 812)]), trim); lay(p, shape(p.shape, [(392, 486), (428, 486), (530, 676), (512, 716)]), trim)
    lay(p, mask(p.shape, (96, 496, 246, 530), (778, 496, 930, 530), (0, 418, 312, 440), (714, 418, 1024, 440)), trim); red = dyed(shade, C(190, 40, 46)); lay(p, mask(p.shape, (90, 800, 940, 852)), red); lay(p, mask(p.shape, (470, 788, 540, 866)), dyed(shade, C(150, 26, 36))); lay(p, shape(p.shape, [(476, 860), (508, 860), (478, 968), (440, 960)], [(506, 860), (538, 860), (580, 952), (546, 968)]), red); away(p, *STRINGS, polygons=[HOOD])


def argyle(p):
    """The school vest in camel with lozenges; the shirt stays, the tie turns green."""
    if p.shape[0] < 512: grey = light(p); p[..., :3] = dyed(np.clip(grey / max(grey.mean(), 1), 0, 1.6), C(40, 98, 74)); return
    grey = light(p); wool = mask(p.shape, (68, 374, 986, 1024)) * (grey < 120)[..., None]; shade = np.clip(grey / 52, 0, 1.4); cloth = dyed(shade, C(206, 160, 104)); h, w = p.shape[:2]; y, x = np.mgrid[:h, :w]; u, v = np.abs((x - 512 + 90) % 180 - 90) / 66, np.abs((y - 700 + 115) % 230 - 115) / 104
    lozenge = (u + v < 1)[..., None] * (mask(p.shape, (68, 560, 986, 920)) > .5); line = (np.abs(np.abs((x - 512) % 180 - 90) / 90 - np.abs((y - 700) % 230 - 115) / 115) < .06)[..., None] * (mask(p.shape, (68, 560, 986, 920)) > .5)
    cloth = np.where(lozenge, dyed(shade, C(120, 66, 52)), cloth); cloth = np.where(line, dyed(shade, CREAM), cloth); p[..., :3] = p[..., :3] * (1 - wool) + cloth * wool


def jeans(p, short=None):
    """Blue denim, worn pale at thigh and knee, seams in yellow, a leather belt."""
    h, w = p.shape[:2]; belt = mask(p.shape, (0, 40, w, 94)); shade = np.clip(light(p) / 40, .45, 1.45); y, x = np.mgrid[:h, :w]; worn = sum(np.exp(-(((x - cx) / 74.) ** 2 + ((y - 400) / 190.) ** 2)) for cx in (128, 385, 645, 890)); p[..., :3] = dyed(.55 + shade * .45, C(66, 98, 158)); lay(p, (worn * .42)[..., None], C(150, 182, 222))
    lay(p, mask(p.shape, (0, 996, w, h)), C(166, 190, 220)); lay(p, mask(p.shape, (252, 100, 257, h), (763, 100, 768, h)), C(212, 170, 92)); lay(p, belt, dyed(np.clip(shade, .6, 1.3), C(122, 74, 42)))


def shorts(p):
    """Khaki, ending above the knee with a turned-up hem."""
    h, w = p.shape[:2]; shade = np.clip(light(p) / 40, .45, 1.45); p[..., :3] = dyed(.55 + shade * .45, C(206, 178, 128)); lay(p, mask(p.shape, (0, 456, w, 500)), dyed(.6 + shade * .4, C(178, 146, 98))); lay(p, mask(p.shape, (40, 150, 130, 160), (380, 150, 470, 160), (550, 150, 640, 160), (890, 150, 980, 160)), C(150, 118, 76)); lay(p, mask(p.shape, (0, 40, w, 94)), dyed(np.clip(shade, .6, 1.3), C(92, 60, 40))); away(p, (0, 500, w, h))


def camouflage(p):
    h, w = p.shape[:2]; shade = .55 + np.clip(light(p) / 40, .45, 1.45) * .45; rng = np.random.default_rng(7); p[..., :3] = dyed(shade, C(128, 136, 88))
    for colour, n in ((C(74, 92, 58), 46), (C(98, 74, 52), 34), (C(46, 50, 42), 22)):
        spots = []
        for _ in range(n): x, y, r = rng.uniform(0, w), rng.uniform(90, h), rng.uniform(34, 66); a = np.linspace(0, 2 * np.pi, 13)[:-1]; k = r * rng.uniform(.55, 1.25, 12); spots.append(np.c_[x + np.cos(a) * k * 1.3, y + np.sin(a) * k])
        lay(p, shape(p.shape, *spots), dyed(shade, colour))
    lay(p, mask(p.shape, (0, 40, w, 94)), dyed(shade, BLACK))


def loose(p):
    """White trousers with a dark line at the ankle, for the martial hall."""
    h, w = p.shape[:2]; shade = .62 + np.clip(light(p) / 40, .45, 1.45) * .38; p[..., :3] = dyed(shade, WHITE); lay(p, mask(p.shape, (0, 972, w, 1000)), C(36, 40, 62))


def tartan(p):
    h, w = p.shape[:2]; shade = np.clip(light(p) / 46, .3, 1.4)[..., None]; cloth = checked(C(58, 86, 128), C(24, 30, 58), C(236, 200, 96), 112)(p.shape); p[..., :3] = np.clip(cloth * (.4 + .6 * shade), 0, 255)


def denim_skirt(p):
    h, w = p.shape[:2]; shade = .5 + np.clip(light(p) / 46, .3, 1.4) * .5; p[..., :3] = dyed(shade, C(92, 128, 186)); lay(p, mask(p.shape, (0, 470, w, 476), (0, 486, w, 492), (0, 200, w, 206)), C(222, 184, 110)); lay(p, mask(p.shape, (0, 496, w, h)), C(196, 212, 232))


def daisies(p, spots, r, petals, heart):
    lay(p, shape(p.shape, *(disc(x + np.cos(a) * r * .62, y + np.sin(a) * r * .62, r * .42) for x, y in spots for a in np.arange(5) * 2 * np.pi / 5)), petals); lay(p, shape(p.shape, *(disc(x, y, r * .30) for x, y in spots)), heart)


def scattered(n, box, apart, seed=5):
    rng = np.random.default_rng(seed); out = []
    for _ in range(4000):
        q = rng.uniform(box[:2], box[2:])
        if all(np.hypot(*(q - o)) > apart for o in out): out.append(q)
        if len(out) == n: break
    return out


def ao_dai(p):
    """Worn over trousers: a high collar, buttons to the arm, open from the waist down at both sides, apricot blossom at the hem."""
    shade = folds(p, 234, 1.1); teal = C(38, 134, 132); p[..., :3] = dyed(shade, teal); gold = dyed(shade, GOLD); lay(p, mask(p.shape, (430, 256, 600, 280), (0, 500, 266, 512), (758, 500, 1024, 512)), gold); lay(p, shape(p.shape, *(disc(x, y, 8) for x, y in ((530, 296), (556, 330), (578, 368), (590, 410)))), GOLD)
    daisies(p, [(512, 800), (438, 868), (590, 872), (424, 934), (604, 934), (512, 926), (60, 850), (964, 850), (24, 926), (1000, 926), (452, 400)], 34, dyed(shade, C(255, 214, 84)), C(214, 110, 40)); lay(p, mask(p.shape, (0, 966, 1024, 976)), gold)
    away(p, (330, 180, 700, 250), polygons=[[(x - 14, 556), (x + 14, 556), (x + 132, 1024), (x - 132, 1024)] for x in (252, 772)])


def summer(p):
    """Short sleeves and daisies."""
    shade = folds(p, 234, 1.1); p[..., :3] = dyed(shade, SKY); spots = scattered(46, (20, 560, 1004, 950), 88) + scattered(9, (290, 300, 740, 500), 80, 2) + scattered(4, (30, 130, 235, 250), 80, 3) + scattered(4, (790, 130, 995, 250), 80, 4); daisies(p, spots, 30, dyed(shade, WHITE), C(250, 200, 60))
    white = dyed(shade, WHITE); lay(p, mask(p.shape, (0, 268, 266, 300), (758, 268, 1024, 300), (266, 512, 758, 545), (0, 956, 1024, 984)), white); lay(p, mask(p.shape, (330, 190, 700, 250)), white); away(p, (0, 300, 266, 532), (759, 300, 1024, 532))


def night(p):
    """The sky after sunset, darker towards the top, with a moon and stars in gold."""
    shade = folds(p, 234, 1.2); y = np.clip((np.arange(p.shape[0]) - 540) / 430, 0, 1)[:, None, None]; cloth = C(26, 30, 74) * (1 - y) + C(150, 86, 158) * y; s = shade[..., None]; p[..., :3] = np.clip(cloth * (.4 + .6 * np.minimum(s, 1.15)), 0, 255)
    stars = [star(x, y_, r, 4, .28) for (x, y_), r in zip(scattered(34, (20, 570, 1004, 930), 92, 11), np.resize([26, 15, 19], 34))] + [star(x, y_, 14, 4, .28) for x, y_ in scattered(7, (300, 320, 720, 490), 70, 6) + scattered(6, (30, 150, 235, 480), 90, 8) + scattered(6, (790, 150, 995, 480), 90, 9)]; lay(p, shape(p.shape, *stars), C(255, 226, 130))
    lay(p, np.clip(shape(p.shape, disc(512, 700, 56)) - shape(p.shape, disc(536, 688, 50)), 0, 1), C(255, 232, 150)); lay(p, mask(p.shape, (330, 190, 700, 250), (266, 514, 758, 540), (0, 962, 1024, 974), (0, 500, 266, 514), (758, 500, 1024, 514)), GOLD)


def trainers(p):
    """White with red sides, on the cut of the loafers."""
    grey = light(p); h, w = p.shape[:2]; s = h / 1024; shade = .72 + np.clip(grey / max(np.median(grey), 1), .3, 1.6) * .28; p[..., :3] = dyed(shade, WHITE); at = lambda *b: tuple(tuple(v * s for v in q) for q in b)
    lay(p, mask(p.shape, *at((60, 360, 150, 560), (875, 360, 965, 560), (190, 560, 300, 640), (725, 560, 835, 640))), dyed(shade, C(214, 48, 52))); lay(p, mask(p.shape, *at((440, 560, 590, 575), (440, 610, 590, 625), (440, 655, 590, 670))), C(214, 48, 52)); lay(p, mask(p.shape, *at((200, 0, 830, 230))), dyed(shade, C(120, 120, 128)))


def polished(p): grey = light(p); p[..., :3] = dyed(np.clip(grey / max(np.median(grey), 1), .3, 1.9) ** 1.2, C(44, 42, 50))


#: new name: (the garment it is cut from, how it is painted)
PAINTS = {
    'ao-thun': ('ao-hoodie', tee(WHITE, C(206, 206, 212))), 'ao-co-do': ('ao-hoodie', tee(C(218, 30, 36), None, flag)), 'ao-bong-da': ('ao-hoodie', tee(C(34, 92, 190), WHITE, number)),
    'hoodie-vit': ('ao-hoodie', duckling), 'hoodie-neon': ('ao-hoodie', neon), 'ao-khoac-bong-chay': ('ao-hoodie', varsity), 'so-mi-caro': ('ao-hoodie', flannel), 'ao-ba-ba': ('ao-hoodie', ba_ba), 'ao-vo': ('ao-hoodie', wrapped), 'ao-gi-le': ('ao-len-nam', argyle),
    'quan-jean': ('quan-nam', jeans), 'quan-short': ('quan-nam', shorts), 'quan-ran-ri': ('quan-nam', camouflage), 'quan-vo': ('quan-nam', loose), 'chan-vay-caro': ('chan-vay', tartan), 'chan-vay-jean': ('chan-vay', denim_skirt),
    'ao-dai': ('ao-trang', ao_dai), 'dam-hoa': ('ao-trang', summer), 'dam-dem': ('ao-trang', night), 'giay-the-thao': ('giay-nau-nam', trainers), 'giay-den': ('giay-nau-nam', polished),
}


#: How much of the room between a wide cut and the body is left; the hoodies themselves stay as roomy as they are.
EASE = {'ao-thun': .15, 'ao-co-do': .15, 'ao-bong-da': .18, 'so-mi-caro': .18, 'ao-ba-ba': .22, 'ao-vo': .30, 'ao-khoac-bong-chay': .40}
CLOSE = .012  # metres off the skin that every cloth keeps


def under_cloth(P, N, tris, least, far=.12):
    """Which points have cloth between `least` and `far` metres ahead of them. Only the pieces nearby are looked at."""
    k = min(48, len(tris)); _, near = cKDTree(tris.mean(1)).query(P + N * .03, k=k); t = tris[near]; a, e, f = t[..., 0, :], t[..., 1, :] - t[..., 0, :], t[..., 2, :] - t[..., 0, :]; d = np.broadcast_to(N[:, None], a.shape); h = np.cross(d, f); det = (e * h).sum(-1); inv = np.where(np.abs(det) > 1e-12, 1 / np.where(det == 0, 1, det), 0); q = P[:, None] - a
    u = (q * h).sum(-1) * inv; c = np.cross(q, e); w = (d * c).sum(-1) * inv; at = (f * c).sum(-1) * inv; return ((u >= -.01) & (w >= -.01) & (u + w <= 1.01) & (at > least) & (at < far) & (det != 0)).any(1)


def smoothed(M, pairs, times):
    for _ in range(times):
        total, by = M.copy(), np.ones((len(M), 1))
        for a, c in ((0, 1), (1, 0)): np.add.at(total, pairs[:, a], M[pairs[:, c]]); np.add.at(by, pairs[:, a], 1)
        M = total / by
    return M


def taken_in(garment, body, others, ease, fit_cuffs=False):
    """Draws the cloth towards the body, evenly, so that a T-shirt is no hoodie without its hood. Whatever it covered before, skin and
    the clothes worn under it, it covers afterwards: where something would look out the cloth is let out again."""
    v, layers = Vrm(garment), [Vrm(f) for f in (body, *others)]; points = [[l.read(p['attributes'][k]).astype(float) for _, p in l.pieces()] for l in layers for k in ('POSITION', 'NORMAL')]; B = np.vstack(points[0]); skin = cKDTree(B); U, N = np.vstack(sum(points[::2], [])), np.vstack(sum(points[1::2], []))
    with open(garment, 'rb') as f: data = bytearray(f.read())
    n = struct.unpack('<I', data[12:16])[0]; g = json.loads(data[20:20 + n]); rest = data[20 + n:]; _, once = np.unique(U.round(3), axis=0, return_index=True); U, N = U[once], N[once]
    for _, p in v.pieces():
        at = p['attributes']['POSITION']; P = v.read(at).astype(float); I = v.read(p['indices']).reshape(-1, 3).astype(int); _, first, same = np.unique(P.round(5), axis=0, return_index=True, return_inverse=True); same = same.reshape(-1); T = same[I]; Q = P[first]; pairs = np.unique(np.sort(np.vstack([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1), axis=0)
        near = cKDTree(Q).query(U)[0] < .12; spots, out = U[near], N[near]; hidden_ = under_cloth(spots, out, Q[T], .001); spots, out = spots[hidden_], out[hidden_]
        for _ in range(2):  # smoothing gives some of it back, so twice
            off, k = skin.query(Q); want = np.minimum(off, CLOSE + np.maximum(off - CLOSE, 0) * ease); Q = Q + smoothed((B[k] - Q) * (1 - want / np.maximum(off, 1e-6))[:, None], pairs, 6)
        for turn in range(30):
            bare = ~under_cloth(spots, out, Q[T], .004)
            if not bare.any(): break
            _, close = cKDTree(Q[T].mean(1)).query(spots[bare], k=3); push = np.zeros_like(Q); by = np.zeros(len(Q))
            for c in range(3):
                for a in range(3): np.add.at(push, T[close[:, c], a], out[bare]); np.add.at(by, T[close[:, c], a], 1)
            push /= np.maximum(np.linalg.norm(push, axis=1, keepdims=True), 1e-9); Q = Q + .6 * .004 * push + .4 * .004 * smoothed(push, pairs, 2)
        print(f'{garment.split("/")[-1]}: {int(bare.sum())} of {len(spots)} spots still look out after {turn} turns')
        if fit_cuffs:
            # A wrist bends at the end of the sleeve; fingertip normals must not
            # pull the open cuff into a point. Blend back to the circular block.
            original = P[first]
            for side in ('leftHand','rightHand'):
                hand = layers[0].place(layers[0].bones()[side])
                t = np.clip((original[:,0] * np.sign(hand[0]) - abs(hand[0]) + .125) / .082, 0, 1)
                cuff = hand + (original - hand) * [1, .89, .89]
                Q += (cuff - Q) * (t*t*(3-2*t))[:,None]
        P = Q[same].astype('<f4'); acc = g['accessors'][at]; view = g['bufferViews'][acc['bufferView']]; step = view.get('byteStride') or 12; start = 8 + view.get('byteOffset', 0) + acc.get('byteOffset', 0)
        for i, q in enumerate(P): rest[start + i * step:start + i * step + 12] = q.tobytes()
        acc.update(min=P.min(0).tolist(), max=P.max(0).tolist())
    j = json.dumps(g, separators=(',', ':'), ensure_ascii=False).encode(); j += b' ' * (-len(j) % 4)
    with open(garment, 'wb') as f: f.write(struct.pack('<III', 0x46546C67, 2, 20 + len(j) + len(rest)) + struct.pack('<II', len(j), 0x4E4F534A) + j + rest)


def made(job):
    folder, name, build = job; cut, paint = PAINTS[name]; repaint(f'{folder}/do-{cut}@{build}.vrm', f'{folder}/do-{name}@{build}.vrm', paint, True)
    if name in EASE: taken_in(f'{folder}/do-{name}@{build}.vrm', f'{folder}/than-{build}.vrm', [f'{folder}/do-{under}@{build}.vrm' for under in ('quan-nam', 'chan-vay')], EASE[name])
    hide(f'{folder}/do-{name}@{build}.vrm', f'{folder}/than-{build}.vrm')


if __name__ == '__main__':
    folder, *names = sys.argv[1:]
    with ProcessPoolExecutor(max(1, min(8, (os.cpu_count() or 2) - 2))) as pool: list(pool.map(made, [(folder, name, build) for name in names or PAINTS for build in ('nu', 'nam')]))
