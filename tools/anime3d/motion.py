"""Turns motion from five free sources into turns of the standard VRM bones, so every body can play it.

usage: motion.py <library 1 .glb> <library 2 .glb> <KayKit folder> <Mesh2Motion folder> <gait folder prefix> <folder with than-nu.vrm, than-nam.vrm> <motion.json> <blows.json>

Clips named `walk@nu` and `walk@nam` differ per build; the rest are shared.
"""
import json, os, struct, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
import sword
import arms  # adds everything that is not a sword to the tables of `sword`

FPS = 24
# our name: (library, clip). Walk and run come from gait-motion-lab, the women's sitting pose is drawn below.
CLIPS = {
    'sit': (1, 'Sitting_Idle_Loop'), 'cheer': (1, 'Dance_Loop'),
    'jab': (1, 'Punch_Jab'), 'cross': (1, 'Punch_Cross'), 'hook': (2, 'Melee_Hook'), 'smash': (2, 'OverhandThrow'),
    'water': (2, 'Farm_Watering'), 'chop': (2, 'TreeChopping_Loop'), 'talk': (1, 'Idle_Talking_Loop'),
}
CORE = [('hips', None, 'hips', 'pelvis'), ('spine', 'hips', 'spine.001', 'spine_01'), ('chest', 'spine', 'spine.002', 'spine_02'),
        ('upperChest', 'chest', 'spine.003', 'spine_03'), ('neck', 'upperChest', 'neck', 'neck_01'), ('head', 'neck', 'head', 'Head')]
SIDE = [('Shoulder', 'upperChest', 'shoulder.{S}', 'clavicle_{s}'), ('UpperArm', 'Shoulder', 'upper_arm.{S}', 'upperarm_{s}'),
        ('LowerArm', 'UpperArm', 'forearm.{S}', 'lowerarm_{s}'), ('Hand', 'LowerArm', 'hand.{S}', 'hand_{s}'),
        ('UpperLeg', 'hips', 'thigh.{S}', 'thigh_{s}'), ('LowerLeg', 'UpperLeg', 'shin.{S}', 'calf_{s}'),
        ('Foot', 'LowerLeg', 'foot.{S}', 'foot_{s}'), ('Toes', 'Foot', 'toe.{S}', 'ball_{s}')]
for f in ('Index', 'Middle', 'Ring', 'Little'):
    g = {'Little': 'pinky'}.get(f, f.lower())
    for i, part in enumerate(('Proximal', 'Intermediate', 'Distal')):
        SIDE.append((f + part, 'Hand' if not i else f + ('Proximal', 'Intermediate')[i - 1], f'f_{g}.0{i + 1}.{{S}}', f'{g}_0{i + 1}_{{s}}'))
for i, part in enumerate(('Metacarpal', 'Proximal', 'Distal')):
    SIDE.append(('Thumb' + part, 'Hand' if not i else 'Thumb' + ('Metacarpal', 'Proximal')[i - 1], f'thumb.0{i + 1}.{{S}}', f'thumb_0{i + 1}_{{s}}'))
BONES = [(b, p, 'DEF-' + one, two) for b, p, one, two in CORE]
for side, S, s in (('left', 'L', 'l'), ('right', 'R', 'r')):
    own = {b for b, *_ in SIDE}
    BONES += [(side + b, side + p if p in own else p, 'DEF-' + one.format(S=S), two.format(s=s)) for b, p, one, two in SIDE]


def mul(a, b):
    x, y, z, w = np.moveaxis(a, -1, 0); X, Y, Z, W = np.moveaxis(b, -1, 0)
    return np.stack([w * X + x * W + y * Z - z * Y, w * Y - x * Z + y * W + z * X, w * Z + x * Y - y * X + z * W, w * W - x * X - y * Y - z * Z], -1)


inv = lambda q: q * np.array([-1, -1, -1, 1])


def turn(q, v):
    return mul(mul(q, np.concatenate([v, np.zeros(v.shape[:-1] + (1,))], -1)), inv(q))[..., :3]


#: The limbs of a KayKit figure. It has no neck, no collarbones and no fingers.
KAYKIT = {'UpperArm': 'upperarm', 'LowerArm': 'lowerarm', 'Hand': 'hand', 'UpperLeg': 'upperleg', 'LowerLeg': 'lowerleg', 'Foot': 'foot', 'Toes': 'toes'}


class Library:
    def __init__(self, path, rest='A_TPose', like=None):
        with open(path, 'rb') as f:
            data = f.read()
        n = struct.unpack('<I', data[12:16])[0]
        self.g = json.loads(data[20:20 + n]); self.bin = data[28 + n:]
        self.nodes = self.g['nodes']; self.id = {x.get('name'): i for i, x in enumerate(self.nodes)}
        self.parent = {c: i for i, x in enumerate(self.nodes) for c in x.get('children', [])}
        if like:  # the same skeleton as another library, but no picture of it at rest
            for x in ('Head',): self.id.setdefault(x, self.id.get(x.lower()))
            known = {i: like.id[n] for n, i in self.id.items() if n in like.id}; self.rest, self.at = ({i: v[j] for i, j in known.items()} for v in (like.rest, like.at))
        else: self.rest, self.at = self.pose(rest, np.zeros(1))

    def ours(self, clip, times):
        """A clip on our bones: how the hips move, in heights of theirs, and how every bone turns."""
        R, P = self.pose(clip, times); n = len(times); kay = 'upperarm.l' in self.id
        side = lambda b: KAYKIT.get(b.replace('left', '').replace('right', '')); name = (lambda b, one, two: (side(b) + ('.l' if b.startswith('left') else '.r') if side(b) else {'hips': 'hips', 'spine': 'spine', 'chest': 'chest', 'head': 'head'}.get(b))) if kay else lambda b, one, two: one if one in self.id else two
        ids = {b: self.id[name(b, one, two)] for b, _, one, two in BONES if name(b, one, two) in self.id}; world, q = {}, {}
        for b, p in PARENT.items():
            if b in ids: world[b] = mul(R[ids[b]], np.repeat(inv(self.rest[ids[b]]), n, 0)); q[b] = mul(inv(world[p]), world[b]) if p else world[b]
            else: world[b] = world[p]; q[b] = np.repeat(IDENTITY[None], n, 0)
        hip = ids['hips']; return (P[hip] - self.at[hip]) / self.at[hip][0, 1], q

    def read(self, i):
        a = self.g['accessors'][i]; v = self.g['bufferViews'][a['bufferView']]; w = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}[a['type']]
        assert a['componentType'] == 5126 and 'byteStride' not in v
        return np.frombuffer(self.bin, '<f4', a['count'] * w, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, w).astype(float)

    def length(self, clip):
        a = next(a for a in self.g['animations'] if a['name'] == clip)
        return max(self.g['accessors'][s['input']]['max'][0] for s in a['samplers'])

    def pose(self, clip, times):
        """World turn and place of every node at the given times."""
        a = next(a for a in self.g['animations'] if a['name'] == clip); got = {}
        for c in a['channels']:
            s = a['samplers'][c['sampler']]; t = self.read(s['input'])[:, 0]; v = self.read(s['output'])
            assert s.get('interpolation', 'LINEAR') != 'CUBICSPLINE'
            if c['target']['path'] == 'rotation':
                for i in range(1, len(v)):
                    if v[i] @ v[i - 1] < 0: v[i] = -v[i]
            got[c['target']['node'], c['target']['path']] = np.stack([np.interp(times, t, v[:, k]) for k in range(v.shape[1])], 1)
        R, P = {}, {}
        def visit(i, r, p):
            x = self.nodes[i]; full = lambda q: np.repeat(np.array(q, float)[None], len(times), 0)
            q = got.get((i, 'rotation'), full(x.get('rotation', [0, 0, 0, 1]))); q = q / np.linalg.norm(q, axis=1, keepdims=True)
            P[i] = p + turn(r, got.get((i, 'translation'), full(x.get('translation', [0, 0, 0])))); R[i] = mul(r, q)
            for c in x.get('children', []): visit(c, R[i], P[i])
        for i in range(len(self.nodes)):
            if i not in self.parent: visit(i, np.repeat(np.array([[0, 0, 0, 1.]]), len(times), 0), np.zeros((len(times), 3)))
        return R, P


def turn_about(axis, a):
    v = np.zeros(4); v['xyz'.index(axis)] = np.sin(a / 2); v[3] = np.cos(a / 2); return v


def between(a, b):
    """The smallest turn that points a along b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); q = np.r_[np.cross(a, b), 1 + a @ b]; return q / np.linalg.norm(q)


def mix(a, b, k):
    b = np.where((a * b).sum(-1, keepdims=True) < 0, -b, b); q = a * (1 - k) + b * k; return q / np.linalg.norm(q, axis=-1, keepdims=True)


PARENT = {b: p for b, p, *_ in BONES}
FINGERS = [b for b in PARENT if any(k in b for k in ('Thumb', 'Index', 'Middle', 'Ring', 'Little'))]
IDENTITY = np.array([0, 0, 0, 1.])


def relaxed(n):
    """An open, slightly curled hand."""
    out = {}
    for b in FINGERS:
        s = 1 if b.startswith('left') else -1
        a = 0 if 'Metacarpal' in b else .1 if 'Thumb' in b else .28 + .05 * ('Ring' in b) + .1 * ('Little' in b)
        out[b] = np.repeat(turn_about('y' if 'Thumb' in b else 'z', -s * a)[None], n, 0)
    return out


def gait(path):
    """A cycle from gait-motion-lab (BVH, Y up, Z forward, arms hanging at rest) as turns away from a T-pose."""
    with open(path) as f: lines = f.read().split('\n')
    names, offsets, parents, stack, k = [], [], [], [], 0
    while not lines[k].startswith('MOTION'):
        w = lines[k].split()
        if w and w[0] in ('ROOT', 'JOINT'): parents.append(stack[-1] if stack else -1); names.append(w[1]); stack.append(len(names) - 1)
        elif w and w[0] == 'End': stack.append(-1)
        elif w and w[0] == 'OFFSET' and stack[-1] >= 0: offsets.append([float(v) for v in w[1:]])
        elif w and w[0] == '}': stack.pop()
        k += 1
    n = int(lines[k + 1].split()[1]); step = float(lines[k + 2].split()[2]); D = np.array([[float(v) for v in r.split()] for r in lines[k + 3:k + 3 + n]]); D = np.vstack([D, D[:1]])
    def axis(kind, deg): a = np.radians(deg) / 2; q = np.zeros((len(a), 4)); q[:, 'XYZ'.index(kind)] = np.sin(a); q[:, 3] = np.cos(a); return q
    W = {}
    for i, name in enumerate(names):
        z, y, x = D[:, 3 + 3 * i], D[:, 4 + 3 * i], D[:, 5 + 3 * i]; q = mul(mul(axis('Z', z), axis('Y', y)), axis('X', x)); W[name] = mul(W[names[parents[i]]], q) if parents[i] >= 0 else q
    src = {'hips': 'hips', 'spine': 'L3', 'chest': 'lower_chest', 'upperChest': 'chest', 'neck': 'neck', 'head': 'head'}
    for side, s in (('left', 'L'), ('right', 'R')):
        src.update({side + a: b + '.' + s for a, b in (('Shoulder', 'clavicle'), ('UpperArm', 'upper_arm'), ('LowerArm', 'forearm'), ('Hand', 'hand'), ('UpperLeg', 'thigh'), ('LowerLeg', 'shin'), ('Foot', 'foot'), ('Toes', 'toe'))})
    world = {b: W[j] for b, j in src.items()}
    for side, s in (('left', -1), ('right', 1)):
        for b in ('UpperArm', 'LowerArm', 'Hand'): world[side + b] = mul(world[side + b], np.repeat(turn_about('z', s * np.pi / 2)[None], n + 1, 0))
    q = {b: mul(inv(world[PARENT[b]]), world[b]) if PARENT[b] else world[b] for b in world}; q.update(relaxed(n + 1))
    stand = -sum(offsets[names.index(j)][1] for j in ('thigh.L', 'shin.L', 'foot.L', 'toe.L')); return n * step, (D[:, :3] - [0, stand, 0]) / stand, q


class Rig:
    """Joint places of the body the poses are drawn for, looking along +Z with the left hand at +X."""
    def __init__(self, path):
        from vrm import Vrm
        v = Vrm(path); self.at = {b: v.place(i) * [-1, 1, -1] for b, i in v.bones().items()}; self.high = self.at['hips'][1]
        for side in ('left', 'right'): self.at.update({side + 'Thumb' + new: self.at[side + 'Thumb' + old] for new, old in (('Metacarpal', 'Proximal'), ('Proximal', 'Intermediate'))})  # older files start counting the thumb later
        for b, p, *_ in BONES: self.at.setdefault(b, self.at.get(p))
        FIST.update(closed(self.at)); self.chain = [(b, p, (self.at[b] - self.at[p]).tolist() if p and b in self.at and p in self.at else None) for b, p, *_ in BONES]

    def world(self, q, move):
        """World turn and place of every bone in `q`. Asked for a million times, so it is written out in plain numbers."""
        R, P, r, p = {}, {}, {}, {}
        for b, up, away in self.chain:
            if b not in q: continue
            x, y, z, w = map(float, q[b])
            if up is None: r[b] = (x, y, z, w); p[b] = tuple(float(v) for v in self.at[b] + np.asarray(move) * self.high)
            else:
                while up not in r: up = PARENT[up]; away = None
                X, Y, Z, W = r[up]; r[b] = (W * x + X * w + Y * z - Z * y, W * y - X * z + Y * w + Z * x, W * z + X * y - Y * x + Z * w, W * w - X * x - Y * y - Z * z); o = p[up]
                if b in self.at:
                    vx, vy, vz = away if away is not None else (self.at[b] - self.at[up]).tolist(); tx, ty, tz = 2 * (Y * vz - Z * vy), 2 * (Z * vx - X * vz), 2 * (X * vy - Y * vx)
                    o = (o[0] + vx + W * tx + Y * tz - Z * ty, o[1] + vy + W * ty + Z * tx - X * tz, o[2] + vz + W * tz + X * ty - Y * tx)
                p[b] = o
        for b in r: R[b] = np.array(r[b]); P[b] = np.array(p[b])
        return R, P

    def reach(self, q, move, side, target, pole, thumb, fingers):
        """Puts a wrist on a spot and turns the hand: `thumb` is also where a held rod or blade points."""
        R, P = self.world(q, move); u, l, h = side + 'UpperArm', side + 'LowerArm', side + 'Hand'; a, b = np.linalg.norm(self.at[l] - self.at[u]), np.linalg.norm(self.at[h] - self.at[l])
        d = np.asarray(target) - P[u]; r = min(np.linalg.norm(d), (a + b) * .995); d = d / np.linalg.norm(d); along = (a * a - b * b + r * r) / (2 * r); out = np.sqrt(max(a * a - along * along, 0)); pole = np.asarray(pole, float); pole = pole - d * (pole @ d); elbow = P[u] + d * along + pole / np.linalg.norm(pole) * out
        s = 1. if side == 'left' else -1.; x = np.array([s, 0, 0]); up, low = between(x, elbow - P[u]), between(x, P[u] + d * r - elbow)
        z = np.asarray(thumb, float) / np.linalg.norm(thumb); f = np.asarray(fingers, float); f = f - z * (f @ z); X = s * f / np.linalg.norm(f); hand = from_axes(X, np.cross(z, X), z)
        q[u] = mul(inv(R[side + 'Shoulder']), up); q[l] = mul(inv(up), low); q[h] = mul(inv(low), hand)

    def leg(self, q, move, side, thigh, shin, foot=None):
        """Points thigh and shin along given directions; the foot stays level unless told otherwise."""
        R, _ = self.world(q, move); u, l, h = (side + b for b in ('UpperLeg', 'LowerLeg', 'Foot')); a = between(self.at[l] - self.at[u], np.asarray(thigh, float)); b = between(self.at[h] - self.at[l], np.asarray(shin, float))
        q[u] = mul(inv(R['hips']), a); q[l] = mul(inv(a), b); q[h] = mul(inv(b), IDENTITY if foot is None else foot)


def from_axes(x, y, z):
    M = np.stack([x, y, z], 1); w = np.sqrt(max(0, 1 + M[0, 0] + M[1, 1] + M[2, 2])) / 2
    if w > 1e-3: q = np.array([(M[2, 1] - M[1, 2]) / (4 * w), (M[0, 2] - M[2, 0]) / (4 * w), (M[1, 0] - M[0, 1]) / (4 * w), w])
    else:
        i = int(np.argmax(np.diag(M))); j, k = (i + 1) % 3, (i + 2) % 3; r = np.sqrt(max(1e-9, 1 + M[i, i] - M[j, j] - M[k, k])); q = np.zeros(4); q[i] = r / 2; q[3] = (M[k, j] - M[j, k]) / (2 * r); q[j] = (M[j, i] + M[i, j]) / (2 * r); q[k] = (M[k, i] + M[i, k]) / (2 * r)
    return q / np.linalg.norm(q)


FIST = {}  # how each finger turns to close round a handle; filled in by the body that is read


def palm(at, side):
    """Middle of whatever that hand holds, from the wrist: just under the knuckles. `anime3d.ts` puts things there too."""
    x = at[side + 'IndexProximal'][0] - at[side + 'Hand'][0]; return np.array([.9 * x, -.4 * abs(x), 0])


def closed(at):
    """Fingers bent round a handle that runs along the thumb's side of a flat right hand; the thumb goes round the other way
    and lies over them. Every joint keeps its distance from the middle of the handle."""
    hand = at['rightHand']; mid = palm(at, 'right'); size = abs(mid[0]) / .058; out = {}; around = .028 * size
    for f in ('Index', 'Middle', 'Ring', 'Little'):
        a, b, c = (at[f'right{f}{part}'] - hand for part in ('Proximal', 'Intermediate', 'Distal')); bones = [('Proximal', b - a), ('Intermediate', c - b), ('Distal', c - b)]; here = a - mid; here[2] = 0; before = IDENTITY
        for part, bone in bones:
            long = np.linalg.norm(bone); r = np.linalg.norm(here[:2]); aim = around; k = np.clip((r * r + aim * aim - long * long) / (2 * r * aim), -1, 1); a0 = np.arctan2(here[1], here[0]) + np.arccos(k); there = np.array([np.cos(a0) * aim, np.sin(a0) * aim, 0])
            turn_ = between(bone, there - here); out[f'right{f}{part}'] = mul(inv(before), turn_); before, here = turn_, there
    root, one, two = (at['rightThumb' + part] - hand for part in ('Metacarpal', 'Proximal', 'Distal')); before = IDENTITY
    for part, bone, aim in (('Metacarpal', one - root, (-.50, -.50, .55)), ('Proximal', two - one, (-.55, -.75, -.25)), ('Distal', two - one, (-1, .05, -.40))):
        turn_ = between(bone, np.array(aim)); out['rightThumb' + part] = mul(inv(before), turn_); before = turn_
    return out | {b.replace('right', 'left'): v * [1, -1, -1, 1] for b, v in out.items()}


def fist(q, sides=('left', 'right')):
    q.update({b: v for b, v in FIST.items() if b.startswith(sides)})

def drawn(rig, seconds, pose, fps=FPS):
    """A clip made from a pose function of time (0..1): it returns the hips' move and the bones it turns."""
    n = round(seconds * fps) + 1; out = {b: np.repeat(IDENTITY[None], n, 0) for b in PARENT}; move = np.zeros((n, 3))
    for i in range(n):
        q = {b: IDENTITY.copy() for b in PARENT}; q.update({b: v[0] for b, v in relaxed(1).items()}); move[i] = pose(rig, q, i / (n - 1))
        for b in out: out[b][i] = q[b]
    return [seconds, move, out]


wave = lambda t, k=1: np.sin(2 * np.pi * k * t)
ease = lambda t: t * t * (3 - 2 * t)


def standing(rig, q, spread=.10, bend=.12, drop=.012, lean=0., turned=0.):
    """Feet planted a little apart, knees soft."""
    for side, s in (('left', 1), ('right', -1)):
        rig.leg(q, [0, -drop, 0], side, [s * spread * .5, -1, bend], [s * spread * .2, -1, -bend * 1.2], turn_about('y', s * .22))
    q['spine'] = mul(turn_about('y', turned), turn_about('x', lean))
    return np.array([0, -drop, 0])


def hold_rod(rig, q, move, tip, right, spread=.17):
    """Both hands on the butt of the rod, right above left, the rod pointing along `tip`."""
    tip = np.asarray(tip, float); tip /= np.linalg.norm(tip); right = np.asarray(right, float); fist(q)
    rig.reach(q, move, 'right', right, [-.7, -1, -.4], tip, [1, .25, .35]); rig.reach(q, move, 'left', right - tip * spread + [.035, 0, 0], [.8, -1, -.3], tip, [-1, .25, .35])


ASIDE = -.42  # rods and blades lean to the right, so they never cross the face


def rod_pose(lean=0., up=.75, sway=0., pull=0., crank=0.):
    def pose(rig, q, t):
        w = wave(t); move = standing(rig, q, .16, .16 + .1 * abs(pull), .016 + .02 * abs(pull), lean + .02 * w * (1 if not sway else 0), 0); chest = rig.at['chest'][1]; turning = 2 * np.pi * t
        q['chest'] = mul(turn_about('y', sway * w), turn_about('x', pull * .5)); q['head'] = turn_about('x', .06 - pull * .4)
        hold_rod(rig, q, move, [ASIDE + sway * w * 1.6, up + .03 * w, 1], [-.055 + sway * .1 * w, chest - .07 + .01 * w, .27 - pull * -.12])
        if crank:
            R, P = rig.world(q, move); rig.reach(q, move, 'left', P['rightHand'] + [.10, -.07 + crank * np.sin(turning), .02 + crank * np.cos(turning)], [.8, -1, -.3], [1, 0, .2], [-.2, .2, 1])
        return move
    return pose


def cast_pose(rig, q, t):
    # draw back slowly over the right shoulder, whip forward, settle where `fish_hold` begins
    a = ease(min(1, t / .45)); b = ease(np.clip((t - .5) / .16, 0, 1)); k = a * (1 - b); over = ease(np.clip((t - .5) / .12, 0, 1)) * (1 - ease(np.clip((t - .66) / .3, 0, 1))); chest = rig.at['chest'][1]
    move = standing(rig, q, .2, .16, .016 + .015 * over, -.10 * k + .16 * over); q['chest'] = turn_about('y', -.38 * k + .12 * over); q['head'] = turn_about('y', .3 * k)
    tip = np.array([ASIDE * (1 - k) - .25 * k, .75 * (1 - k) + .9 * k - .55 * over, 1 - 1.9 * k]); hold_rod(rig, q, move, tip, np.array([-.055, chest - .07, .27]) + np.array([-.12, .33, -.17]) * k + np.array([0, -.02, .10]) * over, .14)
    return move


def nibble_pose(rig, q, t):
    k = np.sin(np.pi * t) * np.sin(3 * np.pi * t) ** 2; move = rod_pose()(rig, q, 0); hold_rod(rig, q, move, [ASIDE, .75 - .3 * k, 1], [-.055, rig.at['chest'][1] - .07 - .03 * k, .27 + .02 * k]); return move


def pulled(rig, q, lean, rise, pull, up=0., out=0.):
    """Both hands on a rod that rises `rise` radians above the horizon; `pull` leans the chest back into it."""
    move = standing(rig, q, .18, .16 + .1 * abs(pull), .016 + .02 * abs(pull), lean); q['chest'] = turn_about('x', pull * .5); q['head'] = turn_about('x', .06 - pull * .4 - lean * .5)
    hold_rod(rig, q, move, [ASIDE * .8, np.sin(rise), np.cos(rise)], [-.055, rig.at['chest'][1] - .07 + up, .27 + pull * .12 + out]); return move


def bite_pose(rig, q, t):
    # the fish has it: the tip is dragged down in short tugs
    k = .5 - .5 * np.cos(4 * np.pi * t); return pulled(rig, q, .05 + .05 * k, .42 - .22 * k, 0, -.03 * k, .04 * k)


def strike_pose(rig, q, t):
    # snap the rod up and back to set the hook, then settle where `fish_fight` begins
    k = ease(min(1, t / .3)); s = ease(np.clip((t - .5) / .5, 0, 1)); to = lambda a, b, c: (a * (1 - k) + b * k) * (1 - s) + c * s
    return pulled(rig, q, to(.08, -.30, -.16), to(.35, 1.5, .983), to(0, -.5, -.22), to(0, .13, 0))


def land_pose(rig, q, t):
    # swing the rod up out of the way and reach for the catch with the left hand
    k = ease(min(1, t / .45)); g = ease(np.clip((t - .25) / .45, 0, 1)); move = pulled(rig, q, -.16 * (1 - g) - .04, .983 + .75 * k, -.22 * (1 - g), .16 * k, -.05 * k); chest = rig.at['chest'][1]; q['head'] = turn_about('x', -.18 * k)
    R, P = rig.world(q, move); rig.reach(q, move, 'left', P['leftHand'] * (1 - g) + np.array([.17, chest + .06 + .10 * np.sin(np.pi * g), .36]) * g, [.8, -1, -.3], [.8, .2, .3], [-.1, .25, 1])
    if g > .5: q.update({b: v[0] for b, v in relaxed(1).items() if b.startswith('left')})
    return move


def miss_pose(rig, q, t):
    # nothing on the line any more: the rod flies up, a step back, then the shoulders drop
    k = ease(min(1, t / .22)); s = ease(np.clip((t - .42) / .5, 0, 1)); move = pulled(rig, q, (-.08 - .24 * k) * (1 - s) + .12 * s, (.9 + .85 * k) * (1 - s) + .30 * s, -.3 * (1 - s), .10 * k * (1 - s) - .06 * s); q['head'] = turn_about('x', -.15 * k * (1 - s) + .38 * s); return move


def fists_pose(punch):
    """Bare-handed guard: the stance the punches start from, straighter and with the fists below the chin, so the face shows."""
    _, moves, start = punch; first = {b: v[0] for b, v in start.items()}
    def pose(rig, q, t):
        w = wave(t); q.update(first); R, _ = rig.world(q, moves[0]); grip = {side: R[side + 'Hand'] for side in ('left', 'right')}
        for b, k in (('spine', .4), ('chest', .6), ('upperChest', .6), ('neck', .4), ('head', .3)): q[b] = mix(IDENTITY[None], q[b][None], 1 - k)[0]
        q['spine'] = mul(turn_about('x', .24), q['spine']); q['chest'] = mul(q['chest'], turn_about('x', .012 * w)); high = rig.at['chest'][1] + moves[0][1] * rig.high
        for side, target, pole in (('left', [.10, .15, .29], [.5, -1, -.1]), ('right', [-.11, .17, .19], [-.6, -1, -.1])):
            rig.reach(q, moves[0], side, np.array(target) + [0, high + .006 * w, 0], pole, [0, 0, 1], [0, 1, 0]); R, _ = rig.world(q, moves[0]); q[side + 'Hand'] = mul(inv(R[side + 'LowerArm']), grip[side])
        return moves[0]
    return pose


def lift_pose(rig, q, t):
    move = standing(rig, q, .16, .1); q['chest'] = turn_about('x', -.08); q['head'] = turn_about('x', -.12); top = rig.at['head'][1] + .33 + .008 * wave(t)
    for side, s in (('left', 1), ('right', -1)): rig.reach(q, move, side, [s * .27, top, .04], [s, -.1, .15], [-s * .3, .2, 1], [-s * .35, 1, 0])
    return move


def idle_pose(feet, hands, chin):
    """Standing straight, weight on both feet, looking ahead; only the breath moves."""
    def pose(rig, q, t):
        breath = wave(t); move = np.array([0, -.004, 0])
        for side, s in (('left', 1), ('right', -1)):
            hip = rig.at[side + 'UpperLeg']; rig.leg(q, move, side, [s * (feet - abs(hip[0])), -hip[1], .02], [s * (feet - abs(hip[0])), -hip[1], -.035], turn_about('y', s * .16))
            q[side + 'Shoulder'] = turn_about('z', -s * (.05 + .008 * breath))
        q['spine'] = turn_about('x', .015); q['chest'] = turn_about('x', -.025 - .012 * breath); q['neck'] = turn_about('x', .02); q['head'] = turn_about('x', .008 * breath - chin); R, P = rig.world(q, move)
        for side, s in (('left', 1), ('right', -1)):
            up = P[side + 'UpperArm']; long = np.linalg.norm(rig.at[side + 'Hand'] - rig.at[side + 'UpperArm'])
            rig.reach(q, move, side, [s * (abs(up[0]) + hands), up[1] - long * .975, up[2] + .035], [s * .5, 0, -1], [-s * .35, 0, 1], [-s * .06, -1, .10])
        return move
    return pose


def crossed_pose(rig, q, t):
    """Cross-legged on the ground, back easy, hands resting on the knees."""
    breath = wave(t); height = .125; move = np.array([0, (height - rig.at['leftUpperLeg'][1]) / rig.high, -.10]); q['hips'] = turn_about('x', -.10); q['spine'] = turn_about('x', .14); q['chest'] = turn_about('x', .06 - .014 * breath); q['neck'] = turn_about('x', -.03); q['head'] = turn_about('x', -.07)
    for side, s, ahead in (('left', 1, .10), ('right', -1, 0.)):
        R, P = rig.world(q, move); hip = P[side + 'UpperLeg']; thigh = np.linalg.norm(rig.at[side + 'LowerLeg'] - rig.at[side + 'UpperLeg']); aim = np.array([s * .80, -.02, .60]); knee = hip + aim / np.linalg.norm(aim) * thigh
        rig.leg(q, move, side, aim, np.array([-s * .10, .075, hip[2] + .19 + ahead]) - knee, mul(turn_about('y', -s * .9), turn_about('z', s * 1.0)))
    R, P = rig.world(q, move)
    for side, s in (('left', 1), ('right', -1)): rig.reach(q, move, side, P[side + 'LowerLeg'] * [.86, 1, 1] + [0, .085, -.02], [s, -.5, -.5], [-s * .8, 0, .45], [s * .35, -.25, 1])
    return move


def ground_pose(knees):
    """Kneeling back on the heels, hands on the thighs."""
    def pose(rig, q, t):
        ankle = rig.at['leftFoot'][1]; long = np.linalg.norm(rig.at['leftLowerLeg'] - rig.at['leftUpperLeg']); height = .165; move = np.array([0, (height - rig.at['leftUpperLeg'][1]) / rig.high, -.10])
        for side, s in (('left', 1), ('right', -1)): rig.leg(q, move, side, [s * knees, -.24, 1], [-s * knees * .55, -.16, -1], turn_about('x', 1.15))
        q['spine'] = turn_about('x', .04); q['chest'] = turn_about('x', -.03 - .012 * wave(t)); R, P = rig.world(q, move)
        for side, s in (('left', 1), ('right', -1)): rig.reach(q, move, side, P[side + 'UpperLeg'] * .42 + P[side + 'LowerLeg'] * .58 + [-s * .02, .085, 0], [s * .7, -.3, -.7], [-s * .8, 0, .5], [-s * .35, -.12, 1])
        return move
    return pose


def squat_pose(rig, q, t, thigh=(.30, .38, 1.), low=(-.12, -1, -.42)):
    long = np.linalg.norm(rig.at['leftLowerLeg'] - rig.at['leftUpperLeg']); shin = np.linalg.norm(rig.at['leftFoot'] - rig.at['leftLowerLeg']); thigh, low = np.array(thigh), np.array(low); drop = rig.at['leftFoot'][1] - thigh[1] / np.linalg.norm(thigh) * long - low[1] / np.linalg.norm(low) * shin
    move = np.array([0, (drop - rig.at['leftUpperLeg'][1]) / rig.high, -.16])
    for side, s in (('left', 1), ('right', -1)): rig.leg(q, move, side, thigh * [s, 1, 1], low * [s, 1, 1], turn_about('y', s * .35))
    q['hips'] = turn_about('x', .25); q['spine'] = turn_about('x', .22); q['chest'] = turn_about('x', .10 - .015 * wave(t)); q['head'] = turn_about('x', -.35)
    for side, s in (('left', 1), ('right', -1)): rig.leg(q, move, side, thigh * [s, 1, 1], low * [s, 1, 1], turn_about('y', s * .35))
    R, P = rig.world(q, move)
    for side, s in (('left', 1), ('right', -1)): rig.reach(q, move, side, P[side + 'LowerLeg'] * [.45, 1, 1] + [0, .03, .06], [s, -.4, -.3], [-s * .6, .4, .5], [-s, -.15, .4])
    return move


def ride_pose(thigh, shin):
    """On a bike: seat height, hands on the bars. Knees go round the tank, or stay together in a skirt."""
    return lambda rig, q, t: _ride(rig, q, thigh, shin)


def _ride(rig, q, thigh, shin):
    move = np.array([0, -.30, 0]); q['hips'] = turn_about('x', .12); q['spine'] = turn_about('x', .16); q['chest'] = turn_about('x', .10); q['head'] = turn_about('x', -.30)
    for side, s in (('left', 1), ('right', -1)): rig.leg(q, move, side, np.array(thigh) * [s, 1, 1], np.array(shin) * [s, 1, 1])
    fist(q); R, P = rig.world(q, move)
    for side, s in (('left', 1), ('right', -1)): rig.reach(q, move, side, [s * .24, P['chest'][1] - .02, P['chest'][2] + .40], [s, -.6, -.2], [-s, .1, .15], [0, -.3, 1])
    return move


def sit_closed(rig, base, n):
    """Knees together, shins slanting to one side, hands folded on the lap; only the breath moves."""
    out = {b: np.repeat(IDENTITY[None], n, 0) for b in PARENT}; move = np.zeros((n, 3)); thigh = np.linalg.norm(rig.at['leftLowerLeg'] - rig.at['leftUpperLeg'])
    for i in range(n):
        breath = np.sin(2 * np.pi * i / (n - 1)); q = {b: IDENTITY.copy() for b in PARENT}; q.update({b: v[0] for b, v in relaxed(1).items()})
        move[i] = [0, base, 0]; q['spine'] = turn_about('x', .05); q['chest'] = turn_about('x', -.03 - .012 * breath); q['neck'] = turn_about('x', .05); q['head'] = turn_about('x', .03 + .01 * breath)
        for side, s in (('left', 1), ('right', -1)):
            hip, knee, foot = (rig.at[side + b] for b in ('UpperLeg', 'LowerLeg', 'Foot')); aim = np.array([.036 * s + .02 - hip[0], -.02, 0]); aim[2] = np.sqrt(thigh ** 2 - (aim ** 2).sum())
            a = between(knee - hip, aim); b = between(foot - knee, np.array([-.13, -1, -.10])); q[side + 'UpperLeg'] = a; q[side + 'LowerLeg'] = mul(inv(a), b); q[side + 'Foot'] = mul(inv(b), turn_about('y', -.12)); q[side + 'Shoulder'] = turn_about('z', -s * .06)
        R, P = rig.world(q, move[i]); lap = (P['leftLowerLeg'] + P['rightLowerLeg']) * .24 + (P['leftUpperLeg'] + P['rightUpperLeg']) * .26
        for side, s in (('left', 1), ('right', -1)):
            rig.reach(q, move[i], side, lap + [s * .055, .085 + (.012 if s > 0 else 0), .01], [s * .55, -.5, -.6], [-s * .78, 0, .62], [-s * .62, -.1, .78])
        for b in out: out[b][i] = q[b]
    return move, out


def chair_pose(base):
    """On a seat with the knees a little apart, back straight, hands resting on the thighs, looking ahead."""
    def pose(rig, q, t):
        breath = wave(t); move = np.array([0, base, 0]); q['spine'] = turn_about('x', .05); q['chest'] = turn_about('x', -.02 - .012 * breath); q['neck'] = turn_about('x', .02); q['head'] = turn_about('x', -.12 + .01 * breath)
        for side, s in (('left', 1), ('right', -1)): rig.leg(q, move, side, [s * .16, -.02, 1], [-s * .06, -1, -.06], turn_about('y', s * .14))
        R, P = rig.world(q, move)
        for side, s in (('left', 1), ('right', -1)): rig.reach(q, move, side, P[side + 'UpperLeg'] * .34 + P[side + 'LowerLeg'] * .66 + [s * .01, .085, 0], [s * .8, -.4, -.5], [-s * .8, 0, .5], [-s * .3, -.1, 1])
        return move
    return pose


def aboard(rig, q, base, build, t):
    """Seated in a boat, facing the bow; she keeps her knees together."""
    move = np.array([0, base, 0]); near, slant = (.05, .02) if build == 'nu' else (.10, .03)
    for side, s in (('left', 1), ('right', -1)): rig.leg(q, move, side, [s * near - rig.at[side + 'UpperLeg'][0] * (build == 'nu'), -.02, 1], [-s * slant, -1, -.06], turn_about('y', s * .1))
    return move


def row_pose(base, build):
    """One stroke of a single paddle on the right: in ahead, drawn back past the hip, lifted and brought forward again."""
    def pose(rig, q, t):
        fore, lift = np.cos(2 * np.pi * t), max(0., -np.sin(2 * np.pi * t)); move = aboard(rig, q, base, build, t); size = np.linalg.norm(rig.at['rightHand'] - rig.at['rightUpperArm']) / .468
        q['spine'] = mul(turn_about('y', .10 * fore), turn_about('x', .07 + .07 * fore)); q['chest'] = mul(turn_about('y', .16 * fore), turn_about('x', .05 * fore)); q['head'] = mul(turn_about('y', -.2 * fore), turn_about('x', -.08 - .08 * fore)); fist(q)
        up = np.array([.52 + .2 * lift, .82, -.30 * fore]); up = up / np.linalg.norm(up); high = rig.at['rightUpperArm'][1] + base * rig.high
        rig.reach(q, move, 'right', np.array([-.38, -.42 + .13 * lift, .15 + .20 * fore]) * size + [0, high, 0], [-1, -.6, -.4], up, [.1, -.3, 1]); _, P = rig.world(q, move); rig.reach(q, move, 'left', P['rightHand'] + up * .40 * size, [1, -.4, -.4], up, [-.5, -.1, 1])
        return move
    return pose


def steer_pose(base, build):
    """Both hands on a wheel, correcting a little."""
    def pose(rig, q, t):
        w = wave(t); move = aboard(rig, q, base, build, t); size = np.linalg.norm(rig.at['rightHand'] - rig.at['rightUpperArm']) / .468; high = rig.at['rightUpperArm'][1] + base * rig.high
        q['spine'] = turn_about('x', .05); q['chest'] = turn_about('x', -.03 - .01 * w); q['head'] = turn_about('x', -.06); fist(q)
        for side, s in (('left', 1), ('right', -1)): rig.reach(q, move, side, np.array([s * .15, -.25 + s * .03 * w, .36]) * size + [0, high, 0], [s * .8, -1, -.3], [-s * .25, 1, .2], [-s * .2, -.2, 1])
        return move
    return pose


def settle(name, q, move):
    """The library was acted by a broad-shouldered dummy with clenched fists. Calm clips get closer feet and open hands."""
    legs, arms, hands = {'talk': (.17, 0, .6), 'cheer': (.08, 0, .6), 'water': (.08, 0, 0), 'sit': (.04, 0, 1)}.get(name, (0, 0, 0)); n = len(move); soft = relaxed(n)
    for side, s in (('left', 1), ('right', -1)):
        for b, a in (('UpperLeg', -s * legs), ('Foot', s * legs), ('UpperArm', -s * arms)): q[side + b] = mul(np.repeat(turn_about('z', a)[None], n, 0), q[side + b])
    for b in FINGERS: q[b] = mix(q[b], soft[b], hands)


def packed(long, move, q, extra=None, fps=FPS):
    """A clip as whole numbers at the common speed; a bone that hardly moves is kept once."""
    n = round(long * fps) + 1; old, new = np.linspace(0, 1, len(move)), np.linspace(0, 1, n); tracks = {}
    for b, v in q.items():
        v = v.copy()
        for i in range(1, len(v)):
            if v[i] @ v[i - 1] < 0: v[i] = -v[i]
        v = np.stack([np.interp(new, old, v[:, k]) for k in range(4)], 1); v /= np.linalg.norm(v, axis=1, keepdims=True); v = np.round(v * 1e4).astype(int)
        tracks[b] = v[0].tolist() if np.ptp(v, 0).max() < 3 else v.reshape(-1).tolist()
    move = np.stack([np.interp(new, old, move[:, k]) for k in range(3)], 1)
    more = {k: np.round(np.interp(new, np.linspace(0, 1, len(v)), v), 3).tolist() for k, v in (extra or {}).items()}  # where the left hand slides along a shaft, how a blade turns in the hand
    return {'seconds': round(long, 4), 'frames': n, 'hips': np.round(move * 1e4).astype(int).reshape(-1).tolist(), 'bones': tracks, **more}


class Libraries(dict):
    """The two big libraries by number, the files of KayKit by two letters and those of Mesh2Motion by their names."""
    def __init__(self, one, two, kaykit, mesh): super().__init__({1: Library(one), 2: Library(two)}); self.kaykit, self.mesh = kaykit, mesh
    def __missing__(self, name):
        kay = {'km': 'CombatMelee', 'kr': 'CombatRanged'}.get(name)
        self[name] = Library(f'{self.kaykit}/{kay}.glb', 'T-Pose') if kay else Library(f'{self.mesh}/{name}.glb', like=self[2]); return self[name]


def school(places, name, build):
    """Guard and blows of one kind of weapon, or how one build walks and runs with it."""
    *files, bodies = places; libs = Libraries(*files); here = sys.modules[__name__]
    return sword.clips(here, Rig(f'{bodies}/than-nam.vrm'), libs, [name]) if build is None else (sword.gaits(here, Rig(f'{bodies}/than-{build}.vrm'), libs, build, [name]), {})


def main(one, two, kaykit, mesh, gaits, bodies, out, blows):
    libs = Libraries(one, two, kaykit, mesh); clips = {}
    for name, (lib, clip) in CLIPS.items():
        L = libs[lib]; ids = {b: L.id[(a, c)[lib - 1]] for b, _, a, c in BONES}; long = L.length(clip)
        n = round(long * FPS) + 1
        R, P = L.pose(clip, np.linspace(0, long, n)); hip = ids['hips']; world = {b: mul(R[i], np.repeat(inv(L.rest[i]), n, 0)) for b, i in ids.items()}
        q = {b: mul(inv(world[p]), world[b]) if p else world[b] for b, p in PARENT.items()}; move = (P[hip] - L.at[hip]) / L.at[hip][0, 1]; move[:, 2] = np.clip(move[:, 2], -.5, .16) if name not in ('sit',) else move[:, 2]; settle(name, q, move); clips[name] = [long, move, q]
    clips['sit@nam'] = clips.pop('sit')
    n = 61; base = clips['sit@nam'][1][0, 1]; clips['sit@nu'] = [2.5, *sit_closed(Rig(f'{bodies}/than-nu.vrm'), base, n)]; clips['sit@nam'] = drawn(Rig(f'{bodies}/than-nam.vrm'), 2.5, chair_pose(base))
    for build, code in (('nu', 'F01'), ('nam', 'P10')):
        for name in ('walk', 'run'):
            rig = Rig(f'{bodies}/than-{build}.vrm'); long, move, q = gait(f'{gaits}-{build}/{code}_{name}.bvh'); clips[f'{name}@{build}'] = [long, move * rig.at['leftUpperLeg'][1] / rig.high, q]
        rig = Rig(f'{bodies}/than-{build}.vrm')
        for name, clip in {
            'row': drawn(rig, 1.15, row_pose(base, build)), 'steer': drawn(rig, 2.6, steer_pose(base, build)),
            'fish_ready': drawn(rig, 2, rod_pose(up=.95)), 'fish_cast': drawn(rig, 1, cast_pose), 'fish_hold': drawn(rig, 2, rod_pose()), 'fish_nibble': drawn(rig, .5, nibble_pose),
            'fish_fight': drawn(rig, .9, rod_pose(-.16, 1.5, .10, -.22)), 'fish_reel': drawn(rig, .6, rod_pose(-.10, 1.2, .03, -.16, .075)),
            'fish_bite': drawn(rig, .6, bite_pose), 'fish_strike': drawn(rig, .5, strike_pose), 'fish_land': drawn(rig, .7, land_pose), 'fish_miss': drawn(rig, 1, miss_pose), 'fists': drawn(rig, 1.6, fists_pose(clips['jab'])),
            'lift': drawn(rig, 2, lift_pose), 'idle': drawn(rig, 2.5, idle_pose(.055, .10, .03) if build == 'nu' else idle_pose(.095, .05, .13)), 'ground': drawn(rig, 2.5, ground_pose(.10) if build == 'nu' else crossed_pose), 'squat': drawn(rig, 1.2, squat_pose if build == 'nam' else lambda *a: squat_pose(*a, (.02, .38, 1.), (.02, -1, -.42))), 'ride': drawn(rig, .25, ride_pose((-.07, -.16, 1), (.05, -1, -.22)) if build == 'nu' else ride_pose((.30, -.42, 1), (-.10, -1, -.40))),
        }.items(): clips[f'{name}@{build}'] = clip
    schools = [name[1:] for name in [*sword.GUARDS, *sword.STANCES]]; timing = {}
    with ProcessPoolExecutor(max(1, min(6, (os.cpu_count() or 2) - 2))) as pool:  # one body's blows fit both
        for play, times in pool.map(school, *zip(*[((one, two, kaykit, mesh, bodies), s, b) for b in (None, 'nu', 'nam') for s in schools])): clips.update(play); timing.update(times)
    result = {}
    for name, (long, move, q, *extra) in clips.items(): result[name] = packed(long, move, q, *(extra or [None]), sword.FPS if name in sword.ACTED else FPS); print(f'{name:9} {long:.2f}s {result[name]["frames"]} frames')
    with open(out, 'w') as f: json.dump(result, f, separators=(',', ':'))
    with open(blows, 'w', newline='\n') as f: json.dump(timing, f, separators=(',', ':'))


if __name__ == '__main__': main(*sys.argv[1:9])
