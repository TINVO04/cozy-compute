"""Turns motion from three free sources into turns of the standard VRM bones, so every body can play it.

usage: motion.py <library 1 .glb> <library 2 .glb> <gait folder prefix> <folder with than-nu.vrm, than-nam.vrm> <out.json>

Clips named `walk@nu` and `walk@nam` differ per build; the rest are shared.
"""
import json, struct, sys
import numpy as np

FPS = 24
# our name: (library, clip). Walk and run come from gait-motion-lab, the women's sitting pose is drawn below.
CLIPS = {
    'idle': (1, 'Idle_Loop'), 'sit': (1, 'Sitting_Idle_Loop'), 'slash': (1, 'Sword_Attack'), 'cast': (2, 'OverhandThrow'), 'cheer': (1, 'Dance_Loop'),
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


class Library:
    def __init__(self, path):
        with open(path, 'rb') as f:
            data = f.read()
        n = struct.unpack('<I', data[12:16])[0]
        self.g = json.loads(data[20:20 + n]); self.bin = data[28 + n:]
        self.nodes = self.g['nodes']; self.id = {x.get('name'): i for i, x in enumerate(self.nodes)}
        self.parent = {c: i for i, x in enumerate(self.nodes) for c in x.get('children', [])}
        self.rest, self.at = self.pose('A_TPose', np.zeros(1))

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
        for b, p, *_ in BONES: self.at.setdefault(b, self.at.get(p))  # older files name the thumb differently; its place does not matter here

    def world(self, q, move):
        R, P = {}, {}
        for b, p, *_ in BONES:
            if b not in q: continue
            if p is None: R[b], P[b] = q[b], self.at[b] + np.asarray(move) * self.high
            else:
                while p not in R: p = PARENT[p]
                R[b] = mul(R[p], q[b]); P[b] = P[p] + turn(R[p], self.at[b] - self.at[p]) if b in self.at else P[p]
        return R, P

    def reach(self, q, move, side, target, pole, palm):
        """Puts a wrist on a spot; the elbow falls towards the pole."""
        R, P = self.world(q, move); u, l, h = side + 'UpperArm', side + 'LowerArm', side + 'Hand'; a, b = np.linalg.norm(self.at[l] - self.at[u]), np.linalg.norm(self.at[h] - self.at[l])
        d = target - P[u]; r = min(np.linalg.norm(d), (a + b) * .995); d = d / np.linalg.norm(d); along = (a * a - b * b + r * r) / (2 * r); out = np.sqrt(max(a * a - along * along, 0)); pole = pole - d * (pole @ d); elbow = P[u] + d * along + pole / np.linalg.norm(pole) * out
        x = np.array([1. if side == 'left' else -1, 0, 0]); up, low = between(x, elbow - P[u]), between(x, P[u] + d * r - elbow)
        q[u] = mul(inv(R[side + 'Shoulder']), up); q[l] = mul(inv(up), low); q[h] = mul(inv(low), mul(palm, between(x, turn(inv(palm), P[u] + d * r - elbow) * [1, .2, 1])))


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
            rig.reach(q, move[i], side, lap + [s * .055, .085 + (.012 if s > 0 else 0), .01], np.array([s * .55, -.5, -.6]), turn_about('y', -s * .9))
        for b in out: out[b][i] = q[b]
    return move, out


def settle(name, q, move):
    """The library was acted by a broad-shouldered dummy with clenched fists. Calm clips get closer feet and open hands."""
    legs, arms, hands = {'idle': (.17, .1, 1), 'talk': (.17, 0, .6), 'cheer': (.08, 0, .6), 'water': (.08, 0, 0), 'sit': (.04, 0, 1)}.get(name, (0, 0, 0)); n = len(move); soft = relaxed(n)
    for side, s in (('left', 1), ('right', -1)):
        for b, a in (('UpperLeg', -s * legs), ('Foot', s * legs), ('UpperArm', -s * arms)): q[side + b] = mul(np.repeat(turn_about('z', a)[None], n, 0), q[side + b])
    for b in FINGERS: q[b] = mix(q[b], soft[b], hands)


def main(one, two, gaits, bodies, out):
    libs = {1: Library(one), 2: Library(two)}; clips = {}
    for name, (lib, clip) in CLIPS.items():
        L = libs[lib]; ids = {b: L.id[(a, c)[lib - 1]] for b, _, a, c in BONES}; long = L.length(clip); n = round(long * FPS) + 1
        R, P = L.pose(clip, np.linspace(0, long, n)); hip = ids['hips']; world = {b: mul(R[i], np.repeat(inv(L.rest[i]), n, 0)) for b, i in ids.items()}
        q = {b: mul(inv(world[p]), world[b]) if p else world[b] for b, p in PARENT.items()}; move = (P[hip] - L.at[hip]) / L.at[hip][0, 1]; settle(name, q, move); clips[name] = [long, move, q]
    # the library's throw is a full-body pitch; a fishing rod needs the arm and only a hint of the rest
    long, move, q = clips['cast']; still = clips['idle'][2]
    for b in q:
        if not any(k in b for k in ('Arm', 'Hand', 'Shoulder')) and b not in FINGERS: q[b] = mix(np.repeat(still[b][:1], len(move), 0), q[b], .3)
    clips['cast'][1] = move * .3 + clips['idle'][1][:1] * .7
    clips['sit@nam'] = clips.pop('sit')
    n = 61; clips['sit@nu'] = [2.5, *sit_closed(Rig(f'{bodies}/than-nu.vrm'), clips['sit@nam'][1][0, 1], n)]
    for build, code in (('nu', 'F01'), ('nam', 'P10')):
        for name in ('walk', 'run'):
            rig = Rig(f'{bodies}/than-{build}.vrm'); long, move, q = gait(f'{gaits}-{build}/{code}_{name}.bvh'); clips[f'{name}@{build}'] = [long, move * rig.at['leftUpperLeg'][1] / rig.high, q]
    result = {}
    for name, (long, move, q) in clips.items():
        n = round(long * FPS) + 1; old, new = np.linspace(0, 1, len(move)), np.linspace(0, 1, n); tracks = {}
        for b, v in q.items():
            v = v.copy()
            for i in range(1, len(v)):
                if v[i] @ v[i - 1] < 0: v[i] = -v[i]
            v = np.stack([np.interp(new, old, v[:, k]) for k in range(4)], 1); v /= np.linalg.norm(v, axis=1, keepdims=True); v = np.round(v * 1e4).astype(int)
            tracks[b] = v[0].tolist() if np.ptp(v, 0).max() < 3 else v.reshape(-1).tolist()
        move = np.stack([np.interp(new, old, move[:, k]) for k in range(3)], 1)
        result[name] = {'seconds': round(long, 4), 'frames': n, 'hips': np.round(move * 1e4).astype(int).reshape(-1).tolist(), 'bones': tracks}; print(f'{name:9} {long:.2f}s {n} frames, hips {move.mean(0).round(3)}')
    with open(out, 'w') as f: json.dump(result, f, separators=(',', ':'))


if __name__ == '__main__': main(*sys.argv[1:6])
