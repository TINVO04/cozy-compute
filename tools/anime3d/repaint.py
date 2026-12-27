"""New cloth on an old cut: paints a finished garment anew and saves it under another name, for both bodies.

  repaint.py <folder of the garments> [new name ...]

Only the picture changes, so the cut, the fit and the note of what skin it hides stay as they are. Pictures are painted at the
size they are kept in; the folds of the old cloth are used again as light and shadow of the new one.
"""
import io
import json
import os
import struct
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

RED, GREEN, FUR, BLACK, GOLD = (np.array(c, float) for c in ((204, 34, 42), (34, 112, 66), (250, 246, 240), (38, 34, 38), (236, 184, 74)))


def light(p):
    """How bright every point of the old cloth is, its usual brightness being 1."""
    grey = p[..., :3] @ [.30, .59, .11]; return grey


def dyed(shade, colour):
    """Cloth of one colour under the old folds: darker in them, a little paler where the light falls."""
    s = shade[..., None]; return np.clip(np.where(s < 1, colour * (.35 + .65 * s), colour + (255 - colour) * np.clip(s - 1, 0, 1) * .5), 0, 255)


def fluffy(h, w, seed=3):
    """The uneven light of fur."""
    noise = np.random.default_rng(seed).random((h // 6 + 1, w // 6 + 1)) * 255; n = Image.fromarray(noise.astype('u1')).resize((w, h), Image.BICUBIC).filter(ImageFilter.GaussianBlur(1.2)); return .93 + .11 * np.asarray(n, float) / 255


def mask(shape, *boxes):
    """1 inside the boxes (x0, y0, x1, y1), with a soft edge."""
    im = Image.new('L', shape[1::-1], 0); d = ImageDraw.Draw(im); [d.rectangle(b, fill=255) for b in boxes]; return np.asarray(im.filter(ImageFilter.GaussianBlur(1.5)), float)[..., None] / 255


def lay(p, m, colour): p[..., :3] = p[..., :3] * (1 - m) + colour * m


def coat(p):
    """Santa's coat out of the hoodie: fur at hood, cuffs, front and hem, a black belt with a buckle."""
    h, w = p.shape[:2]; shade = light(p) / 226; fur = dyed(shade * fluffy(h, w), FUR); p[..., :3] = dyed(shade, RED)
    lay(p, mask(p.shape, (0, 398, 312, 520), (714, 398, 1024, 520), (90, 925, 940, 1024), (488, 520, 536, 930), (330, 312, 700, 430), (340, 430, 372, 648), (650, 430, 684, 648)), fur)
    belt = (90, 806, 940, 856); lay(p, mask(p.shape, belt), dyed(shade, BLACK)); lay(p, mask(p.shape, (470, 796, 554, 866)), GOLD); lay(p, mask(p.shape, (486, 812, 538, 850)), dyed(shade, BLACK))


SNOWFLAKE = ['...#...', '.#.#.#.', '..###..', '#######', '..###..', '.#.#.#.', '...#...']
REINDEER = ['#.#.....', '.##.....', '#.#.....', '.##.....', '###....#', '..######', '..######', '..#...##', '..#....#', '..#....#']
TREE = ['...#...', '..###..', '...#...', '.#####.', '..###..', '#######', '...#...']


def knitted(w, h, stitch=8):
    """Where the pale wool of a Nordic sweater goes, as a picture of stitches."""
    rows, cols = h // stitch, w // stitch; g = np.zeros((rows, cols), bool); y = 1
    def band(motif, gap):
        nonlocal y
        for x in range(1, cols - len(motif[0]), len(motif[0]) + gap):
            for r, line in enumerate(motif):
                for c, s in enumerate(line):
                    if s == '#' and y + r < rows: g[y + r, x + c] = True
        y += len(motif) + 1
    def dots():
        nonlocal y
        if y < rows: g[y, ::2] = True
        if y + 1 < rows: g[y + 1, 1::2] = True
        y += 3
    while y < rows: dots(); band(SNOWFLAKE, 3); dots(); band(REINDEER, 4); dots(); band(TREE, 4)
    return np.asarray(Image.fromarray((g * 255).astype('u1')).resize((w, h), Image.NEAREST), float)[..., None] / 255


def sweater(p):
    """The school vest as a Christmas sweater; its ribbon turns green, the shirt under it stays white."""
    if p.shape[0] < 512: grey = light(p); p[..., :3] = dyed(np.clip(grey / max(grey.mean(), 1), 0, 1.6), GREEN); return  # the bow has a picture of its own
    r, g, b = (p[..., i].astype(float) for i in range(3)); ribbon = ((b > r * 1.25) & (b > 110))[..., None]; grey = light(p); vest = mask(p.shape, (68, 374, 986, 1024)) * (grey < 120)[..., None]
    wool = dyed(np.clip(grey / 52, 0, 1.5), RED); m = np.zeros((*p.shape[:2], 1)); m[430:940, 68:986] = knitted(918, 510); wool = wool * (1 - m) + dyed(np.clip(grey / 52, 0, 1.3), FUR) * m
    p[..., :3] = p[..., :3] * (1 - vest) + wool * vest; silk = dyed(np.clip(grey / 120, 0, 1.6), GREEN); p[..., :3] = np.where(ribbon, silk, p[..., :3])


def skirt(p):
    """Pleats in red with a hem of fur."""
    h, w = p.shape[:2]; shade = np.clip(light(p) / 46, 0, 1.45); fur = dyed(np.clip(.62 + shade * .38, 0, 1.1) * fluffy(h, w), FUR); p[..., :3] = dyed(shade, RED); s = h / 512; lay(p, mask(p.shape, (0, 440 * s, w, h)), fur); lay(p, mask(p.shape, (0, 418 * s, w, 426 * s)), GOLD)


def dress(p):
    """The green pinafore in red; the dark green border and the cream blouse stay."""
    hsv = np.asarray(Image.fromarray(p[..., :3].astype('u1')).convert('HSV'), float); hue, sat, val = hsv[..., 0], hsv[..., 1], hsv[..., 2]; green = np.clip(1 - np.abs(hue - 62) / 24, 0, 1) * np.clip((sat - 45) / 40, 0, 1) * np.clip((val - 120) / 50, 0, 1)
    m = np.clip(green * 1.8, 0, 1)[..., None]; lay(p, m, dyed(light(p) / 205, RED))


def trousers(p):
    h, w = p.shape[:2]; shade = np.clip(light(p) / 40, 0, 1.45); belt = p[: int(.112 * h)].copy(); fur = dyed(np.clip(.66 + shade * .34, 0, 1.1) * fluffy(h, w), FUR); p[..., :3] = dyed(shade, RED); lay(p, mask(p.shape, (0, .90 * h, w, h)), fur); p[: len(belt)] = belt


def boots(p):
    """Red leather, white laces, a dark sole."""
    r, g, b = (p[..., i].astype(float) for i in range(3)); laces = ((r - b > 70) & (r > 165))[..., None]; grey = light(p); h = p.shape[0]; p[..., :3] = np.where(laces, dyed(np.clip(grey / 190, 0, 1.2), FUR), dyed(np.clip(grey / 112, 0, 1.4), RED)); sole = mask(p.shape, (0, .835 * h, p.shape[1], h)); lay(p, sole, dyed(np.clip(grey / 112, 0, 1.2), BLACK))


#: new name: (the garment it is cut like, how it is painted)
PAINTS = {'ao-noel': ('ao-hoodie', coat), 'ao-len-noel': ('ao-len-nu', sweater), 'chan-vay-noel': ('chan-vay', skirt), 'dam-noel': ('vay-xanh', dress), 'quan-noel': ('quan-nam', trousers), 'giay-noel': ('bot-nau', boots)}


def repaint(source, target, paint, cuts=False):
    with open(source, 'rb') as f: data = f.read()
    n = struct.unpack('<I', data[12:16])[0]; g = json.loads(data[20:20 + n]); body = data[28 + n:]
    if g['extensions']['VRM']['meta'].get('licenseName') != 'CC0': raise SystemExit(f'{source}: not CC0')
    views = [body[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in g['bufferViews']]
    cloth = {g['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]['source'] for m in g['materials'] if 'baseColorTexture' in m.get('pbrMetallicRoughness', {})}
    for i in cloth:
        im = g['images'][i]; pic = Image.open(io.BytesIO(views[im['bufferView']])); mode = 'RGBA' if pic.mode == 'RGBA' or cuts else 'RGB'; p = np.asarray(pic.convert(mode), float).copy(); paint(p)
        out = io.BytesIO(); Image.fromarray(np.clip(p, 0, 255).astype('u1'), mode).save(out, 'WEBP', quality=88, method=6, exact=True); views[im['bufferView']] = out.getvalue()
    out = bytearray()
    for v, b in zip(g['bufferViews'], views): out += b'\0' * (-len(out) % 4); v['byteOffset'] = len(out); v['byteLength'] = len(b); out += b
    out += b'\0' * (-len(out) % 4); g['buffers'] = [{'byteLength': len(out)}]; j = json.dumps(g, separators=(',', ':'), ensure_ascii=False).encode(); j += b' ' * (-len(j) % 4)
    with open(target, 'wb') as f: f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(out)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(out), 0x004E4942) + out)
    print(os.path.basename(target), f'{os.path.getsize(target) / 1e3:.0f} kB')


if __name__ == '__main__':
    folder, *names = sys.argv[1:]
    for name in names or PAINTS:
        cut, paint = PAINTS[name]
        for build in ('nu', 'nam'): repaint(f'{folder}/do-{cut}@{build}.vrm', f'{folder}/do-{name}@{build}.vrm', paint)
