"""Restyle the packed CC0 hair layers. All cuts use millimetres relative to the head bone."""
import sys

import numpy as np
from PIL import Image

from vrm import Vrm


# Source layer, strand colour, optional contrasting underlayer.
STYLES = {
    'crop': ('tai-meo', '59433b', None),
    'vuot-gio': ('roi-ngan', '494d69', None),
    're-ngoi': ('bong-ngan', 'ac633e', '572f2c'),
    'mullet': ('tai-may', 'adb5c7', '555865'),
    'bob-lech': ('ngang-vai', 'a63c50', None),
    'duoi-venh': ('ngang-vai', 'de9460', None),
    'song-nuoc': ('dai-thang', '985a8a', None),
    'hime': ('dai-thang', '244d59', None),
    'duoi-ngua': ('tai-meo', '754737', None),
    'duoi-doi': ('tai-meo', 'cc84bb', None),
    'bui-cao': ('tai-meo', '383340', None),
    'bui-may': ('tai-meo', '5faaa6', None),
}


def fade(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def comb(style, points, tail):
    x, y, z = points.T
    front = fade((-z - 48) / 55) * fade((190 - y) / 95)
    crown = fade((y - 95) / 130)
    back = fade((z + 15) / 100)
    ends = fade((55 - y) / 110)
    if style == 'crop':
        trim = fade((85 - y) / 96) * fade((abs(x) - 30) / 48)
        return np.c_[x * .98, y + 32 * front - 8 * crown + 48 * trim, z + 6 * crown]
    if style == 'vuot-gio':
        lift = fade((-z - 60) / 65) * fade((y - 32) / 70)
        return np.c_[x + 41 * crown, y + 29 * lift + 14 * crown, z + 48 * crown]
    if style == 're-ngoi':
        sweep = front * fade((y - 5) / 55)
        return np.c_[x - 20 * crown + 15 * sweep, y + sweep * (28 - .19 * x), z - 9 * sweep]
    if style == 'mullet':
        nape = back * np.maximum(0, 100 - y)
        return np.c_[x * (1 - .15 * ends), y - .78 * nape + 11 * front, z + .27 * nape]
    if style == 'bob-lech':
        return np.c_[x - 10 * crown, y + ends * (16 + .57 * x) + front * (13 + .22 * x), z + 5 * ends]
    if style == 'duoi-venh':
        flick = fade((-y + 28) / 71)
        return np.c_[x * (1 + .34 * flick), y - 58 * ends + 23 * front, z + 46 * flick]
    if style == 'song-nuoc':
        wave = ends * np.sin(y / 32 + z / 69)
        return np.c_[x * (1 + .14 * wave), y * (1 - .14 * ends), z + 14 * wave + 17 * ends]
    if style == 'hime':
        # Straight curtain behind shorter side locks.
        length = np.maximum(0, -y)
        return np.c_[x * (1 - .24 * ends), y + length * (.65 - .89 * back), z + 32 * ends]

    # Rotate each complete side lock towards the back, or coil it above the crown.
    side = np.sign(tail)
    u = x * side - 145
    v = z - 40
    t = (180 - y) / 286
    if style == 'duoi-doi':
        curl = np.sin(10 * t) * fade(t * 3)
        lock = np.c_[x + side * 19 * curl, 180 - 436 * t, z + 77 * t + 14 * curl]
    elif style == 'duoi-ngua':
        lock = np.c_[side * (18 - .84 * v), 179 - 390 * t + 66 * np.sin(5 * t), 118 + u + 103 * t]
    else:
        double = style == 'bui-may'
        turn = 6.0 * t - 1.4
        radius = 31 + .53 * v
        width = 1.12 if double else .94
        lock = np.c_[side * ((82 if double else 12) + width * u),
                     (191 if double else 218) + radius * np.sin(turn),
                     (36 if double else 59) - radius * np.cos(turn)]
    bangs = 24 * front if style in ('duoi-ngua', 'bui-cao') else 0
    return np.where((tail != 0)[:, None], lock, np.c_[x, y + bangs, z])


def locks(v, node, piece):
    """Classify connected strands, including their unweighted roots. Never slice across a strand."""
    a = piece['attributes']
    joints = np.array(v.g['skins'][node['skin']]['joints'])[v.read(a['JOINTS_0'])]
    weights = v.read(a['WEIGHTS_0'])
    tri = v.read(piece['indices']).reshape(-1, 3)
    labels = np.arange(len(joints))
    while True:
        low = labels[tri].min(axis=1)
        if (labels[tri] == low[:, None]).all():
            break
        np.minimum.at(labels, tri, low[:, None])
        labels = labels[labels]

    def attached(bones):
        influenced = (np.isin(joints, bones) & (weights > 0)).any(axis=1)
        return np.isin(labels, labels[influenced])

    # Joint numbers in toc-tai-meo: cat ears and the left/right bunches.
    return attached([26, 37]), attached([34, 35]).astype(int) - attached([23, 24])


def dye(v, material, hex_color):
    m = v.vrm['materialProperties'][material]
    im, texture = v.picture(m['textureProperties']['_MainTex'])
    pixels = np.array(texture.convert('RGBA'))
    luma = pixels[:, :, :3].mean(axis=2)
    mid = np.median(luma[pixels[:, :, 3] > 8])
    # Dark source maps hold highlights in a very narrow range.
    light = (luma - mid) * (1.65 if mid < 64 else .65)
    rgb = np.array(list(bytes.fromhex(hex_color)))
    pixels[:, :, :3] = np.clip(rgb + light[:, :, None], 0, 255)
    v.repaint(im, Image.fromarray(pixels))
    m['vectorProperties']['_Color'] = [1, 1, 1, 1]
    m['vectorProperties']['_ShadeColor'] = [.81, .78, .93, 1]
    v.g['materials'][material]['pbrMetallicRoughness']['baseColorFactor'] = [1, 1, 1, 1]


def rig(v, style, head):
    """Carry the spring pivots with the reshaped ends and rebind in their new rest positions."""
    groups = v.vrm['secondaryAnimation']['boneGroups']
    tails = STYLES[style][0] == 'tai-meo'
    if tails:
        skip = {26, 37}
        if style in ('crop', 'bui-cao', 'bui-may'):
            skip.update([23, 34])
        groups[:] = [g for g in groups if g['bones'][0] not in skip]
    rest = {i: v.place(i) for i in range(len(v.nodes))}
    moved = rest.copy()
    for group in groups:
        root = group['bones'][0]
        side = {23: -1, 34: 1}.get(root, 0) if tails else 0
        todo = [root]
        while todo:
            i = todo.pop()
            local = (rest[i] - head) * 1000
            moved[i] = head + comb(style, local[None], np.array([side]))[0] / 1000
            v.nodes[i]['translation'] = (moved[i] - moved[v.parent[i]]).tolist()
            todo.extend(v.nodes[i].get('children', []))
    for skin in v.g['skins']:
        bind = v.read(skin['inverseBindMatrices'])
        for k, i in enumerate(skin['joints']):
            bind[k, 12:15] += rest[i] - moved[i]
        skin['inverseBindMatrices'] = v.write(bind, 'MAT4')


def build(folder, style):
    source, colour, accent = STYLES[style]
    v = Vrm(f'{folder}/toc-{source}.vrm')
    head = v.place(v.bones()['head'])
    # Exclude clip, ear lining and headset materials from the new cuts.
    last = {'tai-meo': 12, 'tai-may': 14, 'bong-ngan': 16}.get(source, 15)
    for node, piece in v.pieces():
        m = piece['material']
        if m > last:
            continue
        a = piece['attributes']
        q = (v.read(a['POSITION']) - head) * 1000
        tail = np.zeros(len(q))
        if source == 'tai-meo':
            remove, tail = locks(v, node, piece)
            if style == 'crop':
                remove |= tail != 0
            tri = v.read(piece['indices']).reshape(-1, 3)
            piece['indices'] = v.write(tri[~remove[tri].any(axis=1)].reshape(-1, 1), 'SCALAR', 34963)
        p = comb(style, q, tail)
        # Transform the original smooth normals by the cofactor of the local deformation.
        dx, dy, dz = [(comb(style, q + axis, tail) - p) / .01 for axis in .01 * np.eye(3)]
        nx, ny, nz = v.read(a['NORMAL']).T[:, :, None]
        normal = nx * np.cross(dy, dz) + ny * np.cross(dz, dx) + nz * np.cross(dx, dy)
        normal /= np.maximum(1e-9, np.linalg.norm(normal, axis=1, keepdims=True))
        a['POSITION'] = v.write((head + p / 1000).astype('<f4'), 'VEC3', 34962)
        a['NORMAL'] = v.write(normal.astype('<f4'), 'VEC3', 34962)
        dye(v, m, accent if accent and m != last - 1 else colour)
    keep = {m['name'] for m in v.g['materials'][:last + 1]}
    v.keep(lambda name, _: name in keep)
    rig(v, style, head)
    v.save(f'{folder}/toc-{style}.vrm')


if __name__ == '__main__':
    for name in sys.argv[2:] or STYLES:
        build(sys.argv[1], name)
