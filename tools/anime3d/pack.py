"""Splits VRoid characters into the layers the game builds people from.

  pack.py body <in.vrm> <nu|nam> <out.vrm> [barefoot.vrm]  bare body, plain underwear painted on; optionally borrows bare feet
  pack.py face <in.vrm> <out.vrm>                          face, with the landmarks its sliders need
  pack.py hair <in.vrm> <out.vrm>                          hair, with the skull it was combed on
  pack.py wear <in.vrm> <body.vrm> <piece,..> <out.vrm>    clothes (Tops, Bottoms, Shoes, AccessoryNeck), cut to that body
  pack.py hide <garment.vrm> <body.vrm>                    works out anew which skin a finished garment hides
"""
import json
import struct
import sys
import cv2
import numpy as np
from scipy.ndimage import binary_dilation, distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree
from PIL import Image
from vrm import Vrm

CLOTH = np.array([62, 60, 72.]); TRIM = np.array([104, 101, 118.])


def quiet(v, springs):
    """Drops faces, first-person notes and every spring the layer does not need."""
    v.vrm['firstPerson']['meshAnnotations'] = []
    v.vrm['secondaryAnimation']['boneGroups'] = [b for b in v.vrm['secondaryAnimation']['boneGroups'] if springs(v.nodes[b['bones'][0]]['name'])]


def texel_positions(v, n=1024):
    """Map the first piece's UVs to rest-space, padding seams with the nearest valid texel."""
    p = next(p for _, p in v.pieces()); P, U, I = v.read(p['attributes']['POSITION']), v.read(p['attributes']['TEXCOORD_0']), v.read(p['indices']).reshape(-1, 3)
    where = np.full((n, n, 3), np.nan)
    for t in I:
        q = U[t] * n - .5; lo = np.maximum(np.floor(q.min(0)).astype(int), 0); hi = np.minimum(np.ceil(q.max(0)).astype(int), n - 1)
        if (hi < lo).any(): continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); a, b, c = q; area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(area) < 1e-9: continue
        w1 = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area; w2 = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area; ok = (w1 >= -.02) & (w2 >= -.02) & (w1 + w2 <= 1.02)
        where[y[ok], x[ok]] = (1 - w1[ok] - w2[ok])[:, None] * P[t[0]] + w1[ok][:, None] * P[t[1]] + w2[ok][:, None] * P[t[2]]
    hole = np.isnan(where[..., 0]); near = distance_transform_edt(hole, return_indices=True)[1]; where = where[near[0], near[1]]
    return where, hole


def paint_underwear(v, build):
    """Paint cloth by position, so seams never show."""
    p = next(p for _, p in v.pieces())
    im, pic = v.picture(v.g['materials'][p['material']]['pbrMetallicRoughness']['baseColorTexture']['index']); pic = pic.convert('RGB').resize((1024, 1024), 1); img = np.asarray(pic, float).copy(); n = 1024
    where, hole = texel_positions(v, n)
    x, y, z = np.abs(where[..., 0]), where[..., 1], where[..., 2]; b = {k: v.place(i) for k, i in v.bones().items()}; arm, hip, thigh, chest = b['leftUpperArm'], b['hips'], b['leftUpperLeg'], b['chest']
    light = img @ [.3, .59, .11]
    if build == 'nu':
        # metres inside the cloth, measured at its nearest edge
        scoop = arm[1] - .062 + .35 * np.maximum(0, x - .03); strap = .017 - np.abs(x - .066)
        top = np.minimum(np.maximum(scoop - y, strap), np.minimum(y - (chest[1] - .035), abs(arm[0]) - .002 - x + .6 * np.maximum(0, arm[1] - .07 - y)))
        brief = np.minimum(hip[1] + .035 - y, y - (thigh[1] - .085 + .42 * x)); inside = np.maximum(top, np.where(x < .3, brief, -1))
        # the sample's own white briefs give way to the skin around them
        old = (y < hip[1] + .09) & (y > thigh[1] - .14) & (x < .25) & (img.max(-1) - img.min(-1) < .13 * img.max(-1)); old = binary_dilation(old, iterations=5)
        img = cv2.inpaint(img.astype('u1'), (old & ~(brief > .01)).astype('u1'), 5, cv2.INPAINT_TELEA).astype(float)
        k = np.clip(inside / .0012 + .5, 0, 1)[..., None]; hem = np.clip(1 - np.abs(inside - .004) / .0022, 0, 1)[..., None]
        shade = np.clip(1 + (y - (chest[1] + .03))[..., None] * .5, .86, 1.06); img = img * (1 - k) + (CLOTH * (1 - hem) + TRIM * hem) * shade * k
    else:
        sock = (y < .34) & (x < .3); flat = np.median(img[(y > .36) & (y < .42) & (x < .3) & ~hole], 0); dark = sock & binary_dilation(light < 150, iterations=6)
        for c in range(n):
            # the shin runs straight down the picture, so its colour can simply be carried on
            rows = np.flatnonzero(dark[:, c])
            if len(rows): r = max(rows[0] - 4, 0); lo, hi = max(c - 3, 0), c + 4; img[rows, c] = np.median(img[max(r - 3, 0):r + 1, lo:hi], (0, 1)) if light[r, c] > 150 else flat
    v.repaint(im, Image.fromarray(np.clip(img, 0, 255).astype('u1')))


def skull(v):
    """The box around the face, measured from the head bone."""
    p = next(p for x in v.nodes if x['name'] == 'Face' for p in v.g['meshes'][x['mesh']]['primitives']); P = v.read(p['attributes']['POSITION']) - v.place(v.bones()['head'])
    return [P.min(0).round(5).tolist(), P.max(0).round(5).tolist()]


def is_foot(v): return lambda name, q: '_Body_' in name and 'SKIN' in name and q[..., 1].max() < v.place(v.bones()['leftLowerLeg'])[1] * .6


def borrow_feet(v, src):
    """Bare feet from another body: stretched to the old foot, then sewn to the ankle it left behind."""
    d = Vrm(src); old = Vrm(v.path); d.keep(is_foot(d)); old.keep(is_foot(old)); keys = ('POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0')
    (nx, new), (ox, was) = next(d.pieces()), next(old.pieces()); A = {k: d.read(new['attributes'][k]) for k in keys}; I = d.read(new['indices']).reshape(-1, 3); P0 = old.read(was['attributes']['POSITION']).astype(float); N0 = old.read(was['attributes']['NORMAL']); P = A['POSITION'].astype(float)
    for s in (-1, 1):
        a, b = P[:, 0] * s > 0, P0[:, 0] * s > 0; lo, hi, lo0, hi0 = P[a].min(0), P[a].max(0), P0[b].min(0), P0[b].max(0); P[a] = lo0 + (P[a] - lo) / (hi - lo) * (hi0 - lo0)
        rim = lambda Q, m: np.flatnonzero(m & (Q[:, 1] > Q[m, 1].max() - .02)); top, top0 = rim(P, a), rim(P0, b); near = cKDTree(P0[top0])
        edge = top[near.query(P[top])[0] < .012]; pull = np.zeros((len(P), 3)); far = cKDTree(P[edge]); _, k = near.query(P[edge]); gap = P0[top0[k]] - P[edge]; dist, m = far.query(P[a]); pull[a] = gap[m] * np.clip(1 - dist / .05, 0, 1)[:, None] ** 2
        A['NORMAL'][edge] = N0[top0[k]]; P += pull
    A['POSITION'] = P.astype('<f4'); names = [d.nodes[j]['name'] for j in d.g['skins'][nx['skin']]['joints']]; x, p = next(v.pieces()); here = [v.nodes[j]['name'] for j in v.g['skins'][x['skin']]['joints']]
    A['JOINTS_0'] = np.array([here.index(k) if k in here else 0 for k in names])[A['JOINTS_0'].astype(int)]; count = v.g['accessors'][p['attributes']['POSITION']]['count']
    for k in list(p['attributes']):
        if k not in keys: del p['attributes'][k]; continue
        mine = v.read(p['attributes'][k]); p['attributes'][k] = v.write(np.vstack([mine, A[k].astype(mine.dtype)]), v.g['accessors'][p['attributes'][k]]['type'], 34962)
    p['indices'] = v.write(np.vstack([v.read(p['indices']).reshape(-1, 3), I.astype('<u4') + count]).reshape(-1, 1).astype('<u4'), 'SCALAR', 34963)
    # the skin of the feet comes along, brought to this body's tone
    look = lambda q: q.picture(q.g['materials'][next(q.pieces())[1]['material']]['pbrMetallicRoughness']['baseColorTexture']['index']); im, pic = look(v); mine = np.asarray(pic.convert('RGB').resize((1024, 1024), 1), float).copy(); other = np.asarray(look(d)[1].convert('RGB').resize((1024, 1024), 1), float)
    box = (slice(596, 803), slice(243, 781)); calf = (slice(700, 860), slice(60, 180)); mine[box] = np.clip(other[box] * np.median(mine[calf], (0, 1)) / np.median(other[calf], (0, 1)), 0, 255); v.repaint(im, Image.fromarray(mine.astype('u1')))


def body(src, build, out, feet=None):
    v = Vrm(src); foot = is_foot(v); v.keep(lambda name, q: '_Body_' in name and 'SKIN' in name and not (feet and foot(name, q))); quiet(v, lambda n: False)
    v.vrm['blendShapeMaster']['blendShapeGroups'] = []; paint_underwear(v, build)
    if feet: borrow_feet(v, feet)
    v.save(out)


def face(src, out):
    """Landmarks are measured from the head bone: x to the side, y up, z forward."""
    v = Vrm(src); box = skull(v); v.keep(lambda name, q: 'CLOTH' not in name and 'HAIR' not in name and '_Body_' not in name); quiet(v, lambda n: False); at = v.place(v.bones()['head']); spots = {}
    for x, p in v.pieces():
        name = v.g['materials'][p['material']]['name']; P = (v.read(p['attributes']['POSITION'])[np.unique(v.read(p['indices']))] - at) * [1, 1, -1]
        if 'EyeIris' in name: Q = P[P[:, 0] > 0]; spots['eye'] = ((Q.min(0) + Q.max(0)) / 2)
        if '_Face_' in name and len(P) > 300:
            targets = p.get('extras', v.g['meshes'][x['mesh']].get('extras', {})).get('targetNames') or v.g['meshes'][x['mesh']]['primitives'][0]['extras']['targetNames']; used = np.unique(v.read(p['indices'])); mid = np.abs(P[:, 0]) < .006; front = P[:, 2] > .05
            D = np.linalg.norm(v.read(p['targets'][next(i for i, k in enumerate(targets) if k.endswith('MTH_A'))]['POSITION'])[used], axis=1); smile = np.linalg.norm(v.read(p['targets'][next(i for i, k in enumerate(targets) if k.endswith('MTH_U'))]['POSITION'])[used], axis=1)
            spots['chin'] = P[mid & front][P[mid & front][:, 1].argmin()]; w = smile * front; spots['mouth'] = (P * w[:, None]).sum(0) / w.sum(); spots['mouth'][0] = 0
            up = mid & (P[:, 1] > spots['mouth'][1] + .006) & (P[:, 1] < spots['eye'][1] if 'eye' in spots else True); spots['nose'] = P[up][P[up][:, 2].argmax()]
    v.g['asset']['extras'] = {'skull': box, 'spots': {k: q.astype(float).round(5).tolist() for k, q in spots.items()}}; print(' ', v.g['asset']['extras']); v.save(out)


def hair(src, out):
    v = Vrm(src); box = skull(v); v.keep(lambda name, q: 'HAIR' in name); quiet(v, lambda n: 'Hair' in n); v.vrm['blendShapeMaster']['blendShapeGroups'] = []; v.g['asset']['extras'] = {'skull': box}; v.save(out)


def covered(P, N, T, see, near, far):
    """Which points have cloth in front of them. `see` tells which hits go through a see-through part of the picture: many
    a sandal is a whole boot with most of it painted out."""
    a, e, f = T[:, 0], T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]; hit = np.zeros(len(P), bool)
    for s in range(0, len(P), 400):
        p, d = P[s:s + 400, None], N[s:s + 400, None]; h = np.cross(d, f[None]); det = (e[None] * h).sum(-1); inv = np.where(np.abs(det) > 1e-12, 1 / np.where(det == 0, 1, det), 0); q = p - a[None]
        u = (q * h).sum(-1) * inv; r = np.cross(q, e[None]); w = (d * r).sum(-1) * inv; t = (f[None] * r).sum(-1) * inv
        at, tri = np.nonzero((u >= 0) & (w >= 0) & (u + w <= 1) & (t > near) & (t < far) & (det != 0)); solid = ~see(tri, u[at, tri], w[at, tri]); hit[s + at[solid]] = True
    return hit


NEXT = {'Hips': 'Spine', 'Spine': 'Chest', 'Chest': 'UpperChest', 'UpperChest': 'Neck', 'UpperLeg': 'LowerLeg', 'LowerLeg': 'Foot', 'UpperArm': 'LowerArm', 'LowerArm': 'Hand', 'Shoulder': 'UpperArm'}


def stretch(v, i, P, old, move):
    """How far bone i carries each point: a longer or shorter limb changes evenly along its length, not at the joint."""
    head, _, part = v.nodes[i]['name'].rpartition('_'); end = v.id.get(f'{head}_{NEXT.get(part)}')
    if end is None or not head.startswith('J_Bip'): return np.repeat(move[i][None], len(P), 0)
    along = old[end] - old[i]; k = np.clip(((P - old[i]) @ along) / (along @ along), 0, 1)[:, None]; return move[i] * (1 - k) + move[end] * k


def runs_of(hide):
    hide = np.unique(hide); return [[int(r[0]), int(r[-1] - r[0] + 1)] for r in np.split(hide, np.flatnonzero(np.diff(hide) > 1) + 1)] if len(hide) else []


def under_skirt(b, P, I):
    """Body triangles that wear the briefs. A skirt leaves them out, so from below there is only more skirt to see."""
    at = {k: b.place(i) for k, i in b.bones().items()}; x, y = np.abs(P[:, 0]), P[:, 1]
    brief = (x < .3) & (y < at['hips'][1] + .045) & (y > at['leftUpperLeg'][1] - .095 + .42 * x); return np.flatnonzero(brief[I].any(1))


def shoe_for(P, BP, b):
    """Makes a shoe long and wide enough for the foot that goes into it; one that is large enough stays as it is."""
    P = P.copy()
    for side in ('left', 'right'):
        at = b.place(b.bones()[side + 'Foot']); s = np.sign(at[0]); foot = BP[(BP[:, 0] * s > 0) & (BP[:, 1] < at[1] * .55)]; mine = P[:, 0] * s > 0; sole = P[mine & (P[:, 1] < at[1] * .55)]
        for k in (0, 2):
            (lo, hi), (lo0, hi0) = (foot[:, k].min() - .006, foot[:, k].max() + .006), (sole[:, k].min(), sole[:, k].max()); a, z = min(lo, lo0), max(hi, hi0)
            # the ankle keeps its size: only what lies low is stretched
            low = np.clip((at[1] * 1.05 - P[mine, 1]) / (at[1] * .5), 0, 1); P[mine, k] += ((a + (P[mine, k] - lo0) * (z - a) / (hi0 - lo0)) - P[mine, k]) * low
    return P


def wear(src, base, names, out):
    v, b = Vrm(src), Vrm(base); names = names.split(','); v.keep(lambda name, q: 'CLOTH' in name and any(f'_{k}_' in name for k in names)); quiet(v, lambda n: 'Hair' not in n and 'Bust' not in n); v.vrm['blendShapeMaster']['blendShapeGroups'] = []
    # give the clothes the skeleton of the body that will wear them, and carry the cloth along
    old = {i: v.place(i) for i in range(len(v.nodes))}
    for i, x in enumerate(v.nodes):
        if x['name'] in b.id and x['name'].startswith('J_Bip'): x['translation'] = b.nodes[b.id[x['name']]].get('translation', [0, 0, 0])
    move = {i: v.place(i) - old[i] for i in old}; bp = next(p for _, p in b.pieces()); BP, BN = b.read(bp['attributes']['POSITION']).astype(float), b.read(bp['attributes']['NORMAL']).astype(float); tree = cKDTree(BP)
    for x, p in v.pieces():
        J, w = v.read(p['attributes']['JOINTS_0']).astype(int), v.read(p['attributes']['WEIGHTS_0']).astype(float); joints = v.g['skins'][x['skin']]['joints']; P0 = v.read(p['attributes']['POSITION']).astype(float)
        shift = np.stack([stretch(v, i, P0, old, move) for i in joints], 1)
        P = P0 + (shift[np.arange(len(P0))[:, None], J] * w[..., None]).sum(1) / np.maximum(w.sum(1, keepdims=True), 1e-9)
        for _ in range(3):
            # cloth that ended up inside the body goes back out to a few millimetres above the skin
            d, k = tree.query(P); gap = ((P - BP[k]) * BN[k]).sum(1); P += BN[k] * (np.where((gap < .004) & (d < .06), .004 - gap, 0))[:, None]
        if names == ['Shoes']: P = shoe_for(P, BP, b)
        p['attributes']['POSITION'] = v.write(P.astype('<f4'), 'VEC3', 34962)
    for s in v.g['skins']:
        M = np.repeat(np.eye(4)[None], len(s['joints']), 0); M[:, 3, :3] = [-v.place(j) for j in s['joints']]; s['inverseBindMatrices'] = v.write(M.reshape(-1, 16).astype('<f4'), 'MAT4')
    hidden(v, b); v.save(out)


def hidden(v, b, closed=False):
    """Notes the body triangles that stay under the cloth. They are not drawn, so the skin cannot come through. A
    `closed` shoe hides the toes whatever the tool sees: its tip may be lower than they are."""
    bp = next(p for _, p in b.pieces()); BP, BN = b.read(bp['attributes']['POSITION']).astype(float), b.read(bp['attributes']['NORMAL']).astype(float); tris, uv, pics, which = [], [], [], []
    for _, p in v.pieces():
        I = v.read(p['indices']).reshape(-1, 3); tris.append(v.read(p['attributes']['POSITION']).astype(float)[I]); uv.append(v.read(p['attributes']['TEXCOORD_0']).astype(float)[I]); which += [len(pics)] * len(I)
        pics.append(np.asarray(v.picture(v.g['materials'][p['material']]['pbrMetallicRoughness']['baseColorTexture']['index'])[1].convert('RGBA'))[..., 3])
    uv, which = np.vstack(uv), np.array(which)
    def see(tri, u, w):
        q = uv[tri]; at = q[:, 0] * (1 - u - w)[:, None] + q[:, 1] * u[:, None] + q[:, 2] * w[:, None]; out = np.zeros(len(tri), bool)
        for k, pic in enumerate(pics): m = which[tri] == k; h, l = pic.shape; out[m] = pic[(at[m, 1] % 1 * h).astype(int) % h, (at[m, 0] % 1 * l).astype(int) % l] < 128
        return out
    shoes = all('_Shoes_' in v.g['materials'][p['material']]['name'] for _, p in v.pieces()); swings = not shoes and any('Skirt' in v.nodes[g['bones'][0]]['name'] for g in v.vrm['secondaryAnimation']['boneGroups'])
    hit = covered(BP, BN, np.vstack(tris), see, -.03 if shoes else -.012, .05)
    if closed:
        toe, foot = (b.place(b.bones()[k]) for k in ('leftToes', 'leftFoot')); ahead = np.sign(toe[2] - foot[2]); hit |= (BP[:, 1] < foot[1]) & (BP[:, 2] * ahead > toe[2] * ahead - .01)
    if swings: hit &= BP[:, 1] > b.place(b.bones()['hips'])[1] + .03
    I = b.read(bp['indices']).reshape(-1, 3); _, same = np.unique(BP.round(5), axis=0, return_inverse=True); same = same.reshape(-1); ok = np.ones(same.max() + 1, bool); np.logical_and.at(ok, same, hit); safe = ok.copy(); T = same[I]
    for a in range(3): np.logical_and.at(safe, T[:, a], ok[T].all(1))
    hide = np.flatnonzero(safe[T].all(1))
    if swings: hide = np.concatenate([hide, under_skirt(b, BP, I)])
    runs = runs_of(hide); before = sum(n for _, n in (v.g['asset'].get('extras') or {}).get('hides', []))
    v.g['asset']['extras'] = {**(v.g['asset'].get('extras') or {}), 'hides': runs}; print(f'  hides {len(np.unique(hide))} of {len(I)} body triangles in {len(runs)} runs, {before} before')


def hide(garment, base, closed=''):
    """Only the note changes: saving the whole file again would press its pictures a second time."""
    v = Vrm(garment); hidden(v, Vrm(base), closed == 'closed'); data = open(garment, 'rb').read(); n = struct.unpack('<I', data[12:16])[0]; g = json.loads(data[20:20 + n]); g['asset']['extras'] = v.g['asset']['extras']
    j = json.dumps(g, separators=(',', ':'), ensure_ascii=False).encode(); j += b' ' * (-len(j) % 4); rest = data[20 + n:]
    with open(garment, 'wb') as f: f.write(struct.pack('<III', 0x46546C67, 2, 20 + len(j) + len(rest)) + struct.pack('<II', len(j), 0x4E4F534A) + j + rest)


if __name__ == '__main__': {'body': body, 'face': face, 'hair': hair, 'wear': wear, 'hide': hide}[sys.argv[1]](*sys.argv[2:])
