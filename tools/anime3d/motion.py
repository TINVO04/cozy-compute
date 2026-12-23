"""Turns Quaternius clips (CC0) into turns of the standard VRM bones, so every avatar can play them.

usage: motion.py <library 1 .glb> <library 2 .glb> <out.json>
"""
import json, struct, sys
import numpy as np

FPS = 24
# our name: (library, clip, from second, to second); a missing end means the whole clip
CLIPS = {
    'idle': (1, 'Idle_Loop'), 'walk': (1, 'Walk_Loop'), 'run': (1, 'Jog_Fwd_Loop'), 'sit': (1, 'Sitting_Idle_Loop'),
    'slash': (1, 'Sword_Attack'), 'cast': (2, 'OverhandThrow'), 'cheer': (1, 'Dance_Loop'),
    'water': (2, 'Farm_Watering'), 'chop': (2, 'TreeChopping_Loop'), 'talk': (1, 'Idle_Talking_Loop'),
}
LOOPS = {'idle', 'walk', 'run', 'sit', 'cheer', 'chop', 'talk'}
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


def main(one, two, out):
    libs = {1: Library(one), 2: Library(two)}; result = {}
    for name, (lib, clip, *cut) in CLIPS.items():
        L = libs[lib]; ids = {b: L.id[(a, c)[lib - 1]] for b, _, a, c in BONES}
        start, end = cut if cut else (0, L.length(clip)); n = max(2, round((end - start) * FPS) + 1); times = np.linspace(start, end, n)
        R, P = L.pose(clip, times); hip = ids['hips']; high = L.at[hip][0, 1]
        # how far each bone has turned from the T-pose, then the same turn seen from its parent
        world = {b: mul(R[i], np.repeat(inv(L.rest[i]), n, 0)) for b, i in ids.items()}; tracks = {}
        for b, p, *_ in BONES:
            q = mul(inv(world[p]), world[b]) if p else world[b]
            for i in range(1, n):
                if q[i] @ q[i - 1] < 0: q[i] = -q[i]
            tracks[b] = np.round(q * 1e4).astype(int).reshape(-1).tolist()
        move = (P[hip] - L.at[hip]) / high
        result[name] = {'seconds': round(end - start, 4), 'frames': n, 'loop': name in LOOPS, 'hips': np.round(move * 1e4).astype(int).reshape(-1).tolist(), 'bones': tracks}
        left, foot, toe = P[ids['leftHand']][0], P[ids['leftFoot']][0], P[ids['leftToes']][0]
        print(f"{name:6} {clip:22} {end - start:.2f}s {n} frames, hips move {np.ptp(move, 0).round(2)}, toes point {(toe - foot).round(2)}")
    with open(out, 'w') as f: json.dump(result, f, separators=(',', ':'))


if __name__ == '__main__': main(*sys.argv[1:4])
