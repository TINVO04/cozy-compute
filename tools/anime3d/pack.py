"""Splits VRoid characters into the three layers the game dresses people with.

  pack.py body <in.vrm> <nu|nam> <out.vrm>              one bare body per build, plain underwear painted on
  pack.py head <in.vrm> <out.vrm>                       face and hair
  pack.py wear <in.vrm> <body.vrm> <piece,..> <out.vrm> clothes (Tops, Bottoms, Shoes, AccessoryNeck), cut to that body
"""
import sys
import cv2
import numpy as np
from scipy.ndimage import binary_dilation, distance_transform_edt, gaussian_filter
from scipy.spatial import cKDTree
from vrm import Vrm

CLOTH = np.array([62, 60, 72.]); TRIM = np.array([104, 101, 118.])


def quiet(v, springs):
    """Drops faces, first-person notes and every spring the layer does not need."""
    v.vrm['firstPerson']['meshAnnotations'] = []
    v.vrm['secondaryAnimation']['boneGroups'] = [b for b in v.vrm['secondaryAnimation']['boneGroups'] if springs(v.nodes[b['bones'][0]]['name'])]


def paint_underwear(v, build):
    """Works out where on the body every texel lies, then paints cloth by position, so seams never show."""
    p = next(p for _, p in v.pieces()); P, U, I = v.read(p['attributes']['POSITION']), v.read(p['attributes']['TEXCOORD_0']), v.read(p['indices']).reshape(-1, 3)
    im, pic = v.picture(v.g['materials'][p['material']]['pbrMetallicRoughness']['baseColorTexture']['index']); pic = pic.convert('RGB').resize((1024, 1024), 1); img = np.asarray(pic, float).copy(); n = 1024
    where = np.full((n, n, 3), np.nan)
    for t in I:
        q = U[t] * n - .5; lo = np.maximum(np.floor(q.min(0)).astype(int), 0); hi = np.minimum(np.ceil(q.max(0)).astype(int), n - 1)
        if (hi < lo).any(): continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); a, b, c = q; area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(area) < 1e-9: continue
        w1 = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area; w2 = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area; ok = (w1 >= -.02) & (w2 >= -.02) & (w1 + w2 <= 1.02)
        where[y[ok], x[ok]] = (1 - w1[ok] - w2[ok])[:, None] * P[t[0]] + w1[ok][:, None] * P[t[1]] + w2[ok][:, None] * P[t[2]]
    hole = np.isnan(where[..., 0]); near = distance_transform_edt(hole, return_indices=True)[1]; where = where[near[0], near[1]]
    x, y, z = np.abs(where[..., 0]), where[..., 1], where[..., 2]; b = {k: v.place(i) for k, i in v.bones().items()}; arm, hip, thigh, chest = b['leftUpperArm'], b['hips'], b['leftUpperLeg'], b['chest']
    light = img @ [.3, .59, .11]
    if build == 'nu':
        # metres inside the cloth, measured at its nearest edge
        scoop = arm[1] - .062 + .35 * np.maximum(0, x - .03); strap = .017 - np.abs(x - .066)
        top = np.minimum(np.maximum(scoop - y, strap), np.minimum(y - (chest[1] - .035), .012 + abs(arm[0]) - x + .6 * np.maximum(0, arm[1] - .07 - y)))
        brief = np.minimum(hip[1] + .035 - y, y - (thigh[1] - .085 + .42 * x)); inside = np.maximum(top, np.where(x < .3, brief, -1))
        # the sample's own white briefs give way to the skin around them
        old = (y < hip[1] + .09) & (y > thigh[1] - .14) & (x < .25) & (img.max(-1) - img.min(-1) < .13 * img.max(-1)); old = binary_dilation(old, iterations=5)
        img = cv2.inpaint(img.astype('u1'), (old & ~(brief > .01)).astype('u1'), 5, cv2.INPAINT_TELEA).astype(float)
        k = np.clip(inside / .0012 + .5, 0, 1)[..., None]; hem = np.clip(1 - np.abs(inside - .004) / .0022, 0, 1)[..., None]
        shade = np.clip(1 + (y - (chest[1] + .03))[..., None] * .5, .86, 1.06); img = img * (1 - k) + (CLOTH * (1 - hem) + TRIM * hem) * shade * k
    else:
        sock = (y < .34) & (x < .3); flat = np.median(img[(y > .36) & (y < .42) & (x < .3) & ~hole], 0); dark = np.clip((205 - light) / 90, 0, 1)
        img = np.where(sock[..., None], np.where((gaussian_filter(dark, 1.2) > .1)[..., None], flat, img), img)
    from PIL import Image
    v.repaint(im, Image.fromarray(np.clip(img, 0, 255).astype('u1')))


def body(src, build, out):
    v = Vrm(src); head = v.place(v.bones()['head'])[1] - .03
    v.keep(lambda name, q: '_Body_' in name and 'SKIN' in name and q[..., 1].min() < head); quiet(v, lambda n: False)
    v.vrm['blendShapeMaster']['blendShapeGroups'] = []; paint_underwear(v, build); v.save(out)


def head(src, out):
    v = Vrm(src); low = v.place(v.bones()['head'])[1] - .03
    v.keep(lambda name, q: 'CLOTH' not in name and not ('_Body_' in name and q[..., 1].min() < low)); quiet(v, lambda n: 'Hair' in n); v.save(out)


def covered(P, N, T, near, far):
    """Which points have cloth in front of them."""
    a, e, f = T[:, 0], T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]; hit = np.zeros(len(P), bool)
    for s in range(0, len(P), 400):
        p, d = P[s:s + 400, None], N[s:s + 400, None]; h = np.cross(d, f[None]); det = (e[None] * h).sum(-1); inv = np.where(np.abs(det) > 1e-12, 1 / np.where(det == 0, 1, det), 0); q = p - a[None]
        u = (q * h).sum(-1) * inv; r = np.cross(q, e[None]); w = (d * r).sum(-1) * inv; t = (f[None] * r).sum(-1) * inv
        hit[s:s + 400] = ((u >= 0) & (w >= 0) & (u + w <= 1) & (t > near) & (t < far) & (det != 0)).any(1)
    return hit


NEXT = {'Hips': 'Spine', 'Spine': 'Chest', 'Chest': 'UpperChest', 'UpperChest': 'Neck', 'UpperLeg': 'LowerLeg', 'LowerLeg': 'Foot', 'UpperArm': 'LowerArm', 'LowerArm': 'Hand', 'Shoulder': 'UpperArm'}


def stretch(v, i, P, old, move):
    """How far bone i carries each point: a longer or shorter limb changes evenly along its length, not at the joint."""
    head, _, part = v.nodes[i]['name'].rpartition('_'); end = v.id.get(f'{head}_{NEXT.get(part)}')
    if end is None or not head.startswith('J_Bip'): return np.repeat(move[i][None], len(P), 0)
    along = old[end] - old[i]; k = np.clip(((P - old[i]) @ along) / (along @ along), 0, 1)[:, None]; return move[i] * (1 - k) + move[end] * k


def wear(src, base, names, out):
    v, b = Vrm(src), Vrm(base); names = names.split(','); v.keep(lambda name, q: 'CLOTH' in name and any(f'_{k}_' in name for k in names)); quiet(v, lambda n: 'Hair' not in n and 'Bust' not in n); v.vrm['blendShapeMaster']['blendShapeGroups'] = []
    # give the clothes the skeleton of the body that will wear them, and carry the cloth along
    old = {i: v.place(i) for i in range(len(v.nodes))}
    for i, x in enumerate(v.nodes):
        if x['name'] in b.id and x['name'].startswith('J_Bip'): x['translation'] = b.nodes[b.id[x['name']]].get('translation', [0, 0, 0])
    move = {i: v.place(i) - old[i] for i in old}; bp = next(p for _, p in b.pieces()); BP, BN = b.read(bp['attributes']['POSITION']).astype(float), b.read(bp['attributes']['NORMAL']).astype(float); tree = cKDTree(BP); tris = []
    for x, p in v.pieces():
        J, w = v.read(p['attributes']['JOINTS_0']).astype(int), v.read(p['attributes']['WEIGHTS_0']).astype(float); joints = v.g['skins'][x['skin']]['joints']; P0 = v.read(p['attributes']['POSITION']).astype(float)
        shift = np.stack([stretch(v, i, P0, old, move) for i in joints], 1)
        P = P0 + (shift[np.arange(len(P0))[:, None], J] * w[..., None]).sum(1) / np.maximum(w.sum(1, keepdims=True), 1e-9)
        for _ in range(3):
            # cloth that ended up inside the body goes back out to a few millimetres above the skin
            d, k = tree.query(P); gap = ((P - BP[k]) * BN[k]).sum(1); P += BN[k] * (np.where((gap < .004) & (d < .06), .004 - gap, 0))[:, None]
        p['attributes']['POSITION'] = v.write(P.astype('<f4'), 'VEC3', 34962); tris.append(P[v.read(p['indices']).reshape(-1, 3)])
    for s in v.g['skins']:
        M = np.repeat(np.eye(4)[None], len(s['joints']), 0); M[:, 3, :3] = [-v.place(j) for j in s['joints']]; s['inverseBindMatrices'] = v.write(M.reshape(-1, 16).astype('<f4'), 'MAT4')
    # body triangles that stay under the cloth are not drawn, so the skin cannot come through
    hit = covered(BP, BN, np.vstack(tris), -.012, .05); swings = any('Skirt' in v.nodes[g['bones'][0]]['name'] for g in v.vrm['secondaryAnimation']['boneGroups']) and not names == ['Shoes']
    if swings: hit &= BP[:, 1] > b.place(b.bones()['hips'])[1] + .03
    I = b.read(bp['indices']).reshape(-1, 3); _, same = np.unique(BP.round(5), axis=0, return_inverse=True); same = same.reshape(-1); ok = np.ones(same.max() + 1, bool); np.logical_and.at(ok, same, hit); safe = ok.copy(); T = same[I]
    for a in range(3): np.logical_and.at(safe, T[:, a], ok[T].all(1))
    hide = np.flatnonzero(safe[T].all(1)); cuts = np.flatnonzero(np.diff(hide) > 1); runs = [[int(r[0]), int(r[-1] - r[0] + 1)] for r in np.split(hide, cuts + 1)] if len(hide) else []
    v.g['asset']['extras'] = {'hides': runs}; print(f'  hides {len(hide)} of {len(I)} body triangles in {len(runs)} runs'); v.save(out)


if __name__ == '__main__': {'body': body, 'head': head, 'wear': wear}[sys.argv[1]](*sys.argv[2:])
