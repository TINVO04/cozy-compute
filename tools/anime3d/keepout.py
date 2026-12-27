"""Keeps arms, weapon, shield and bow out of the body, of each other and of the ground, for a whole clip at once.

The body is the one the game shows, not the bare one of the file: dressed, with a big head and short legs (`HEAD_SIZE` and
`LEG_LENGTH` in `anime3d.ts`). A clip says where the hands would like to be; `solve` moves hands, elbows and weapon by as
little as it can, evenly over time, until nothing goes through anything.

Places are in metres, looking along +Z with the left hand at +X, as in `sword.py`.
"""
import numpy as np
from scipy.optimize import minimize
from vrm import Vrm

HEAD_SIZE, LEG_LENGTH = 1.62, .72
TORSO = ('hips', 'spine', 'chest', 'upperChest')
TOPS = ('ao-len-nu', 'ao-hoodie', 'ao-len-nam', 'ao-trang', 'dam-ren-tim')
LIMB = ('Arm', 'Hand', 'Leg', 'Foot', 'Toe', 'Index', 'Thumb', 'Middle', 'Ring', 'Little', 'Shoulder')
ROUND, STEP = 36, .025  # directions round the trunk, and the height of one ring
GRID, SHAPE = .04, (33, 49, 33)  # the grid the body is measured on: how wide a cell is, and how many corners it has each way
CELL = np.array([(x * SHAPE[1] + y) * SHAPE[2] + z for x in (0, 1) for y in (0, 1) for z in (0, 1)])  # from a cell's first corner to all eight of them

# These few are asked for some hundred thousand times per blow, hence no `np.linalg.norm` and no `np.cross`.
dot = lambda a, b: np.einsum('...k,...k->...', a, b)[..., None]
size = lambda v: np.sqrt(np.einsum('...k,...k->...', v, v))
unit = lambda v: v / np.maximum(size(v), 1e-9)[..., None]


def cross(a, b):
    x, y, z = a[..., 0], a[..., 1], a[..., 2]; X, Y, Z = b[..., 0], b[..., 1], b[..., 2]; out = np.empty(np.broadcast_shapes(a.shape, b.shape)); out[..., 0] = y * Z - z * Y; out[..., 1] = z * X - x * Z; out[..., 2] = x * Y - y * X; return out


def across(v, d, was):
    """Where fingers point on something that runs along `d`: on from the arm `v`, and the less that says, the more as they did."""
    w = v - d * dot(v, d); was = unit(was - d * dot(was, d)); return unit(w + was * .5 * np.clip(1 - size(w)[..., None] / .5, 0, 1))


def twisted(v, axis, a):
    """`v` turned round a unit `axis` by `a`."""
    c, s = np.cos(a)[..., None], np.sin(a)[..., None]; return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1 - c)


def spun(v, w):
    return twisted(v, unit(w), size(w))


class Body:
    """What must not be gone through, for one build."""

    def __init__(self, rig, folder, build):
        self.rig, self.at = rig, rig.at; self.low = self.at['hips'][1] - .10; self.top = self.at['neck'][1]; self.rings = int((self.top - self.low) / STEP) + 2; self.axis = self.at['chest'][2] * .5
        wide = [self.outline(f'{folder}/than-{build}.vrm')] + [self.outline(f'{folder}/do-{top}@{build}.vrm') for top in TOPS]
        self.wide = np.sort(np.array(wide), 0)[-3]; self.closed = np.c_[self.wide, self.wide[:, 0]]  # as thick as most tops, and the same with the first direction once more at the end
        sleeves = np.sort([self.sleeve(f'{folder}/than-{build}.vrm')] + [self.sleeve(f'{folder}/do-{top}@{build}.vrm') for top in TOPS], 0)[-3]; self.sleeves = dict(zip(('UpperArm', 'LowerArm'), sleeves.tolist()))  # likewise the arms
        self.long = {s: (np.linalg.norm(self.at[s + 'LowerArm'] - self.at[s + 'UpperArm']), np.linalg.norm(self.at[s + 'Hand'] - self.at[s + 'LowerArm'])) for s in ('left', 'right')}
        self.knuckle = abs(self.at['rightIndexProximal'][0] - self.at['rightHand'][0])

    def sleeve(self, path):
        """How thick upper arm and forearm of a file are, from the bone to the middle one of their points; nothing where it leaves them bare."""
        v = Vrm(path); far = {'UpperArm': [], 'LowerArm': []}
        for node in v.nodes:
            if 'mesh' not in node: continue
            joints = v.g['skins'][node['skin']]['joints']
            for piece in v.g['meshes'][node['mesh']]['primitives']:
                if 'JOINTS_0' not in piece['attributes'] or 'indices' not in piece: continue
                used = np.unique(v.read(piece['indices'])); get = lambda k: v.read(piece['attributes'][k])[used]; p = get('POSITION') * [-1, 1, -1]; most = get('JOINTS_0')[np.arange(len(used)), get('WEIGHTS_0').argmax(1)]; name = np.array([v.nodes[j]['name'] for j in joints])[most]
                for part, end in (('UpperArm', 'LowerArm'), ('LowerArm', 'Hand')):
                    a, b = self.at['left' + part], self.at['left' + end]; q = p[name == 'J_Bip_L_' + part]; t = (q - a) @ (b - a) / ((b - a) @ (b - a)); far[part].append(size(q - a - t[:, None] * (b - a))[(t > 0) & (t < 1)])
        return [float(np.median(x)) if len(x) else 0. for x in (np.concatenate(far[k] or [np.zeros(0)]) for k in ('UpperArm', 'LowerArm'))]

    def outline(self, path):
        """How far the trunk of a file reaches, for every height and direction."""
        v = Vrm(path); out = np.zeros((self.rings, ROUND))
        for node in v.nodes:
            if 'mesh' not in node: continue
            joints = v.g['skins'][node['skin']]['joints']
            for piece in v.g['meshes'][node['mesh']]['primitives']:
                if 'JOINTS_0' not in piece['attributes'] or 'indices' not in piece: continue
                used = np.unique(v.read(piece['indices'])); get = lambda k: v.read(piece['attributes'][k])[used]; p = get('POSITION') * [-1, 1, -1]; most = get('JOINTS_0')[np.arange(len(used)), get('WEIGHTS_0').argmax(1)]
                trunk = np.array([not any(x in v.nodes[joints[j]]['name'] for x in LIMB) for j in most]) & (abs(p[:, 0]) < self.at['leftUpperArm'][0] + .05); p = p[trunk]
                i = ((p[:, 1] - self.low) / STEP).round().astype(int); x, z = p[:, 0], p[:, 2] - self.axis; j = (np.arctan2(x, z) / (2 * np.pi) * ROUND).round().astype(int) % ROUND; ok = (i >= 0) & (i < self.rings); np.maximum.at(out, (i[ok], j[ok]), np.hypot(x, z)[ok])
        for ring in out:  # directions without a corner of the mesh
            have = np.flatnonzero(ring)
            if len(have): ring[:] = np.interp(np.arange(ROUND), np.concatenate([have - ROUND, have, have + ROUND]), np.tile(ring[have], 3))
        full = np.flatnonzero(out.any(1))
        for i in range(self.rings): out[i] = out[full[abs(full - i).argmin()]] if len(full) else 0
        return out

    def skin(self, k, x, y, z):
        """How far places are outside the dressed trunk, as far as it goes with its bone `k`; less than nothing inside. The places are
        those of the body at rest."""
        low, high = self.span(k); over = np.maximum(np.maximum(low - y, y - high), 0); y = np.clip((np.clip(y, low, high) - self.low) / STEP, 0, self.rings - 1.001); i = y.astype(np.intp); u = y - i
        z = z - self.axis; r = np.sqrt(x * x + z * z); a = np.arctan2(x, z) * (ROUND / (2 * np.pi)); a = np.where(a < 0, a + ROUND, a); j = np.minimum(a.astype(np.intp), ROUND - 1); w = a - j; at = i * (ROUND + 1) + j; wide = self.closed.take
        out = r - ((wide(at) * (1 - w) + wide(at + 1) * w) * (1 - u) + (wide(at + ROUND + 1) * (1 - w) + wide(at + ROUND + 2) * w) * u); return np.where(over > 0, np.sqrt(np.maximum(out, 0) ** 2 + over * over), out)

    def span(self, k):
        """From where to where up the trunk a bone of it carries the skin along."""
        ends = [self.at[b][1] for b in TORSO] + [self.top]; return self.low if k == 0 else ends[k] - .02, ends[k + 1] + .02


def matrix(q):
    x, y, z, w = np.moveaxis(np.asarray(q), -1, 0)
    return np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1).reshape(*np.shape(q)[:-1], 3, 3)


def tube(p, a, b):
    """How far points are from the line between two places, how far along it the nearest spot is (0 to 1) and the way from there."""
    v = b - a; way = p - a[..., None, :]; t = np.clip(np.einsum('...pk,...k->...p', way, v) / np.maximum(np.einsum('...k,...k->...', v, v), 1e-9)[..., None], 0, 1); way -= t[..., None] * v[..., None, :]; return size(way), t, way


def shaft(p, d, along, a, b):
    """The same for points `along` a straight thing from `p` towards `d`, but only how far: added up without a place for every point."""
    v = b - a; o = p - a; to = lambda x, y: np.einsum('nk,nk->n', x, y)[:, None]; long = np.maximum(to(v, v), 1e-9); on = to(o, v) + along * to(d, v); t = np.minimum(np.maximum(on / long, 0), 1)
    return np.sqrt(np.maximum(to(o, o) + along * (2 * to(o, d) + along * to(d, d)) - t * (2 * on - t * long), 0)),


def line(a, b, shares): return a[..., None, :] * (1 - shares)[:, None] + b[..., None, :] * shares[:, None]


class Scene:
    """Every moment of a clip, and how badly things go through each other when hands are moved by some amounts."""
    #: per arm: the wrist's move, how what it holds is turned, how the elbow swings round
    SIZE = 14

    def __init__(self, body, frames, held, left, apart):
        """`frames` are `rig.world` of every moment. `held` says what the right hand has: (low, high, thick) and maybe where it is wider,
        like the head of an axe: (from, to, thick); or None; `left` is
        `shaft`, `free`, `blade`, `shield` or `bow`; `apart` how far down the shaft the left palm is in every moment."""
        self.body, self.held, self.left, self.apart, self.n = body, held, left, np.asarray(apart, float), len(frames); get = lambda b, k: np.array([f[k][b] for f in frames])
        self.turns = {b: matrix(get(b, 0)) for b in (*TORSO, 'head', 'rightHand', 'leftHand')}; self.places = {b: get(b, 1) for b in TORSO}
        self.shoulder = {s: get(s + 'UpperArm', 1) for s in ('left', 'right')}; self.wrist = {s: get(s + 'Hand', 1) for s in ('left', 'right')}; self.thumb = {s: self.turns[s + 'Hand'][..., 2] for s in ('left', 'right')}; self.finger = {s: self.turns[s + 'Hand'][..., 0] * (1 if s == 'left' else -1) for s in ('left', 'right')}
        self.pole = {}
        for s, x in (('left', 1), ('right', -1)):
            bend = get(s + 'LowerArm', 1) - (self.shoulder[s] + self.wrist[s]) / 2; weak = np.linalg.norm(bend, axis=1, keepdims=True) < .03; self.pole[s] = np.where(weak, np.array([.6 * x, -1, -.4]), bend)
        head = get('head', 1); h = self.turns['head']; put = lambda *v: head + (h @ np.array(v)) * HEAD_SIZE; self.skull = put(0, .105, -.005); self.hair = put(0, .06, -.075), put(0, -.05, -.09)
        self.legs = []
        for s in ('left', 'right'): a, b, c = (get(s + x, 1) for x in ('UpperLeg', 'LowerLeg', 'Foot')); self.legs += [(a, a + (b - a) * LEG_LENGTH, .07), (a + (b - a) * LEG_LENGTH, a + (c - a) * LEG_LENGTH, .05)]
        self.floor = get('leftUpperLeg', 1)[:, 1] * (1 - LEG_LENGTH)
        self.solid(); self.known = None
        # A quick blade is on one side of the body in one moment and on the other in the next, so what lies between two moments counts as well: once, or more often the further the tip goes.
        tip = self.wrist['right'] + self.thumb['right'] * (held[1] if held else 0); times = np.clip(np.round(size(np.diff(tip, axis=0)) / .2), 1, 3).astype(int); self.pairs = [(k, (j + 1) / (t + 1)) for k, t in enumerate(times) for j in range(t)]
        self.after = np.array([k for k, _ in self.pairs], int); self.blend = np.eye(self.n); more = np.zeros((len(self.pairs), self.n)); share = np.array([u for _, u in self.pairs]); more[np.arange(len(share)), self.after] = 1 - share
        if len(share): more[np.arange(len(share)), self.after + 1] = share; self.blend = np.r_[self.blend, more]
        self.rows = np.r_[np.arange(self.n), self.after]; self.offset = self.blend @ self.corner - self.corner[self.rows]  # the body in between is taken for the one before, moved along
        self.use = [*range(6 if held else 3), 6, *{'shaft': (13,), 'free': (7, 8, 9, 13)}.get(left, range(7, 14))]

    def solid(self):
        """The whole body of every moment on a grid, so that asking how far something is from it costs next to nothing. Every part is
        only worked out where it is near: a metre away is as good as two."""
        n, g, body = self.n, GRID, self.body; self.corner = self.places['hips'] + [-.64, -.96, -.64]; gap = np.ones((n, *SHAPE), np.float32); steps = [np.arange(k) * g for k in SHAPE]
        def near(i, a, b, r, far):
            corner = self.corner[i]; low = np.clip((np.minimum(a, b) - r - .12 - corner) / g, 0, SHAPE).astype(int); high = np.clip((np.maximum(a, b) + r + .12 - corner) / g + 1, 0, SHAPE).astype(int); x, y, z = (corner[k] + steps[k][low[k]:high[k]] for k in range(3))
            part = gap[i, low[0]:high[0], low[1]:high[1], low[2]:high[2]]; np.minimum(part, far(x[:, None, None], y[:, None], z), out=part, casting='same_kind')
        def capsule(a, b, r):  # the sums are over single directions, so nearly nothing of this is as big as the grid
            v = b - a; long = max(v @ v, 1e-9)
            def far(x, y, z): x, y, z = x - a[0], y - a[1], z - a[2]; along = x * v[0] + y * v[1] + z * v[2]; t = np.clip(along / long, 0, 1); return np.sqrt(np.maximum(x * x + y * y + z * z - t * (2 * along - t * long), 0)) - r
            return far
        for i in range(n):
            for k, b in enumerate(TORSO):
                T, place, at = self.turns[b][i], self.places[b][i], body.at[b]; low, high = body.span(k); ends = [place + T @ (np.array([0, y, body.axis]) - at) for y in (low, high)]
                def far(x, y, z): x, y, z = x - place[0], y - place[1], z - place[2]; return body.skin(k, *(x * T[0, c] + y * T[1, c] + z * T[2, c] + at[c] for c in range(3)))
                near(i, *ends, body.wide[int((low - body.low) / STEP):int((high - body.low) / STEP) + 2].max(), far)
            for a, b, r in ((self.skull, self.skull, .175), (*self.hair, .10), *self.legs): near(i, a[i], b[i], r, capsule(a[i], b[i], r))
        least = gap  # the least of a cell's corners: most of what is asked is further away than that and needs no closer look
        for cut, rest in (((slice(None),) * k + (slice(1, None),), (slice(None),) * k + (slice(None, -1),)) for k in (1, 2, 3)): new = least.copy(); np.minimum(least[cut], least[rest], out=new[rest]); least = new
        self.gap, self.least = gap.reshape(-1), least.reshape(-1)

    def outside(self, p, i, limit):
        """How far points are from the body of moment `i`. Beyond `limit` it only says that it is further than that. Also which points
        are nearer (counted through all of them), and for those how the distance grows with the place."""
        q = (p - self.corner[i][:, None]) / GRID; inside = np.minimum(np.maximum(q, 0), np.array(SHAPE) - 1.001); c = inside.astype(np.intp); _, ny, nz = SHAPE; at = (c[..., 0] * ny + c[..., 1]) * nz + c[..., 2] + i[:, None] * (len(self.gap) // self.n); gap = self.least.take(at).astype(float)
        k = np.flatnonzero(gap < limit); f = (inside - c).reshape(-1, 3)[k]; x, y, z = f[:, 0, None, None], f[:, 1, None], f[:, 2]
        v = self.gap.take(at.reshape(-1)[k][:, None] + CELL).reshape(-1, 2, 2, 2); dx = v[:, 1] - v[:, 0]; v = v[:, 0] + dx * x; dy = v[:, 1] - v[:, 0]; v = v[:, 0] + dy * y; dx = dx[:, 0] + (dx[:, 1] - dx[:, 0]) * y; dz = v[:, 1] - v[:, 0]; got = v[:, 0] + dz * z
        grows = np.stack([dx[:, 0] + (dx[:, 1] - dx[:, 0]) * z, dy[:, 0] + (dy[:, 1] - dy[:, 0]) * z, dz], 1) / GRID; way = (q - inside).reshape(-1, 3)[k]
        if way.any(): away = size(way); got = got + away * GRID; grows = np.where(way != 0, 0, grows) + way / np.maximum(away, 1e-9)[:, None]  # beside the grid
        gap.reshape(-1)[k] = got; return gap, k, grows

    def arms(self, x, i):
        """Shoulder, elbow, wrist, palm, where the thumb and where the fingers point, for both arms."""
        out = {}; k = self.body.knuckle
        for s, o in (('right', 0), ('left', 7)):
            S = self.shoulder[s][i]; a, b = self.body.long[s]; thumb = unit(spun(self.thumb[s][i], x[:, o + 3:o + 6])); sign = 1 if s == 'left' else -1
            if s == 'left' and self.left == 'shaft':
                thumb = out['right']['thumb']; palm = out['right']['palm'] - thumb * self.apart[i][:, None]; finger = across(palm - S, thumb, self.finger[s][i]); W = palm - finger * .9 * k + cross(thumb, finger) * .4 * k
            else:
                W = self.wrist[s][i] + x[:, o:o + 3]; loose = s == 'left' and self.left == 'free' or s == 'right' and not self.held
                finger = spun(self.finger[s][i], x[:, o + 3:o + 6]) if loose or s == 'left' and self.left in ('shield', 'bow') else across(W - S, thumb, spun(self.finger[s][i], x[:, o + 3:o + 6])); palm = W + finger * .9 * k - cross(thumb, finger) * sign * .4 * k
            way = W - S; far = size(way)[:, None]; way = way / far; r = np.minimum(far, (a + b) * .995); along = (a * a - b * b + r * r) / (2 * r); pole = self.pole[s][i]; pole = unit(pole - way * dot(pole, way)); pole = twisted(pole, way, x[:, o + 6])
            E = S + way * along + pole * np.sqrt(np.maximum(a * a - along * along, 0)); out[s] = dict(S=S, E=E, W=S + way * r, palm=palm, thumb=thumb, finger=finger, over=np.maximum(far[:, 0] - (a + b) * .985, 0), pole=pole)
        return out

    GIVES = .025  # how much of a sleeve is only air: an arm lies against the body closer than that
    #: Spots on an arm that have to clear the body, as shares of shoulder, elbow, wrist and palm: the upper arm, then the lower one and the hand.
    SPOTS = np.array([(1 - u, u, 0, 0) for u in (.65, .8, .95)] + [(0, 1 - u, u, 0) for u in np.linspace(.05, 1, 7)] + [(0, 0, 0, 1)]).T

    def deep(self, arms, i, parts=False, back=None):
        """How deep everything is in what it must stay out of, squared and added up; with `parts` the deepest of every kind, in metres,
        between the moments too if it is asked for all of them.
        `back`, shaped like `arms`, is told how that sum changes with every place and direction in there: only what touches changes
        anything, and that is little, so it costs hardly more than the sum itself."""
        if parts and len(i) == self.n: arms, i = self.filled(arms), self.rows
        found, left, right = {}, arms['left'], arms['right']; blades, solid = [], []; thicker, thinner = self.body.sleeves['UpperArm'], self.body.sleeves['LowerArm']
        def note(name, gap): deep = found[name] = np.maximum(-gap, 0); return -2 * deep if back is not None and deep.any() else None
        def give(g, made):  # what points ask for goes on to the places they are made from
            for s, what, share in made: back[s][what] += np.einsum('npk,p->nk', g, share)
        def pull(c, far, t, way, made, s, a, b): g = (c / np.maximum(far, 1e-9))[..., None] * way; give(g, made); back[s][a] -= np.einsum('npk,np->nk', g, 1 - t); back[s][b] -= np.einsum('npk,np->nk', g, t)
        if self.held: low, high, thin, *head = self.held; along = np.linspace(low, high, max(12, round((high - low) / .045) + 1)); thick = np.where(np.any([(along > a - 1e-6) & (along < b + 1e-6) for a, b, _ in head], 0), head[0][2], thin) if head else np.full(len(along), thin); bare = [('palm', np.ones(len(along))), ('thumb', along)]
        for s in (('right',) if self.held else ()) + (('left',) if self.left == 'blade' else ()): blades.append((s, arms[s]['palm'][:, None] + arms[s]['thumb'][:, None] * along[:, None], along, thick, [(s, *x) for x in bare]))
        if self.left == 'bow': along = np.linspace(-.6, .6, 17); curve = -.13 * (abs(along) / .6) ** 2; blades.append(('left', left['palm'][:, None] + left['thumb'][:, None] * along[:, None] + left['finger'][:, None] * curve[:, None], along, np.full(17, .012), [('left', 'palm', np.ones(17)), ('left', 'thumb', along), ('left', 'finger', curve)]))
        for s, p, along, thick, made in blades:
            solid.append((p, made, [(s + ' weapon in body', slice(None), thick + .01)])); c = note(s + ' weapon in ground', p[..., 1] - self.floor[i][:, None] - .01 - (thick - thick.min()))
            if c is not None: give(c[..., None] * np.array([0, 1., 0]), made)
            for t in ('left', 'right'):
                if self.left == 'bow' and t == 'right': continue
                g = arms[t]; own = t == s or self.left == 'shaft'; near = np.abs(along - (0 if t == s else -self.apart[i][:, None])) < .13 if own else False
                a, b = (tube(p, g[x], g[y]) if back is not None or self.left == 'bow' else shaft(arms[s]['palm'], arms[s]['thumb'], along, g[x], g[y]) for x, y in (('S', 'E'), ('E', 'W'))); upper = a[0] - thicker < b[0] - thinner; c = note(f'{s} weapon in {t} arm', np.where(near, 1, np.where(upper, a[0] - thicker, b[0] - thinner) - thick))
                if c is not None: pull(c * upper, *a, made, t, 'S', 'E'); pull(c * ~upper, *b, made, t, 'E', 'W')
        for s in ('left', 'right'): solid.append((np.einsum('knc,kp->npc', np.stack([arms[s][k] for k in ('S', 'E', 'W', 'palm')]), self.SPOTS), [(s, k, share) for k, share in zip(('S', 'E', 'W', 'palm'), self.SPOTS)], [(s + ' upper arm in body', slice(0, 3), thicker - self.GIVES), (s + ' lower arm in body', slice(3, 10), thinner - self.GIVES), (s + ' hand in body', slice(10, None), .034)]))
        u = np.linspace(0, .8, 8); a, b = tube(line(left['E'], left['W'], u), right['E'], right['W']), tube(line(right['E'], right['W'], u), left['E'], left['W']); c = note('arms in each other', np.minimum(a[0], b[0]) - .062)
        if c is not None: nearer = a[0] < b[0]; pull(c * nearer, *a, [('left', 'E', 1 - u), ('left', 'W', u)], 'right', 'E', 'W'); pull(c * ~nearer, *b, [('right', 'E', 1 - u), ('right', 'W', u)], 'left', 'E', 'W')
        if self.left == 'shield':
            lean = cross(left['thumb'], left['finger']); steep = np.maximum(size(lean), 1e-6)[:, None]; front = lean / steep; mid = left['palm'] - left['finger'] * .09 + front * .07
            if back is not None: back['left']['front'] = np.zeros_like(front)
            def board(name, p, made, shape):  # `shape` says from how far over the disc and how far past its rim what the gap is, and how it changes with both
                d = p - mid[:, None]; up = np.einsum('npk,nk->np', d, front); flat = d - up[..., None] * front[:, None]; r = size(flat); gap, by_up, by_out = shape(up, r - .34); c = note(name, gap)
                if c is None: return
                wide = (c * by_out / np.maximum(r, 1e-9))[..., None] * flat; high = c * by_up; g = wide + high[..., None] * front[:, None]; give(g, made)
                g = -g.sum(1); back['left']['palm'] += g; back['left']['finger'] -= .09 * g; back['left']['front'] += .07 * g + np.einsum('np,npk->nk', high, d) - np.einsum('np,npk->nk', up, wide)
            def clear(thick):
                def shape(up, out): over = abs(up) - .07; past = out > 0; far = np.maximum(np.hypot(out, np.maximum(over, 0)), 1e-9); return np.where(past, far, np.maximum(over, out)) - thick, np.where(past, np.maximum(over, 0) / far, over > out) * np.sign(up), np.where(past, out / far, over <= out)
                return shape
            def behind(up, out): under = -.03 - up; return np.maximum(under, out), -1. * (under >= out), under < out  # its own arm stays on the inner side as far as the disc goes
            u = np.linspace(0, 1, 6); whole = lambda s: (np.concatenate([line(arms[s]['E'], arms[s]['W'], u), arms[s]['palm'][:, None]], -2), [(s, 'E', np.r_[1 - u, 0]), (s, 'W', np.r_[u, 0]), (s, 'palm', np.r_[0 * u, 1])])
            board('sword in shield', blades[0][1], blades[0][4], clear(.015)); board('sword arm in shield', *whole('right'), clear(.035)); board('shield arm in shield', *whole('left'), behind)
            turn = np.linspace(0, 2 * np.pi, 12, endpoint=False); a, b = .33 * np.cos(turn), .33 * np.sin(turn); solid.append((mid[:, None] - front[:, None] * .03 + a[:, None] * left['finger'][:, None] + b[:, None] * left['thumb'][:, None], [('left', 'palm', np.ones(12)), ('left', 'finger', a - .09), ('left', 'thumb', b), ('left', 'front', np.full(12, .04))], [('shield in body', slice(None), .005)]))
        # Everything that has to clear the body is asked about at once.
        p = np.concatenate([x[0] for x in solid], 1); limit = np.empty(p.shape[1]); at = 0; places = []
        for q, made, kinds in solid:
            whole = slice(at, at + q.shape[1]); at = whole.stop; places.append(whole)
            for _, some, r in kinds: limit[whole][some] = r
        gap, k, grows = self.outside(p, i, limit); gap = gap - limit; pulls = np.zeros(gap.shape); any_ = False
        for (_, _, kinds), whole in zip(solid, places):
            for name, some, _ in kinds:
                c = note(name, gap[:, whole][:, some])
                if c is not None: pulls[:, whole][:, some] = c; any_ = True
        if any_:
            g = np.zeros(p.shape); g.reshape(-1, 3)[k] = pulls.reshape(-1)[k][:, None] * grows
            for (_, made, _), whole in zip(solid, places): give(g[:, whole], made)
        if back is not None and self.left == 'shield': g = back['left'].pop('front'); g = (g - front * dot(front, g)) / steep; back['left']['thumb'] += cross(left['finger'], g); back['left']['finger'] += cross(g, left['thumb'])
        if parts: return {k: float(v.max()) for k, v in found.items()}
        return sum(np.einsum('np,np->n', v, v) for v in found.values())

    firm = 2500.
    #: what a move costs: a metre of the hand, a radian of the weapon, a radian of the elbow
    PRICE = np.array([5, 5, 5, .22, .22, .22, .05] * 2)

    def filled(self, arms):
        """The arms of all moments and, after those, of the ones between them."""
        out = {}
        for s, g in arms.items(): out[s] = {k: self.blend @ g[k] - self.offset for k in ('S', 'E', 'W', 'palm')} | {k: unit(self.blend @ g[k]) for k in ('thumb', 'finger')}
        return out

    def price(self, x, arms): return (self.PRICE * x * x).sum(1) + 2500 * (arms['left']['over'] ** 2 + arms['right']['over'] ** 2)

    def each(self, x, i, use=None, whole=False):
        """What moves cost, moment by moment; with `use` also how that changes with each of those moves. `whole` when `i` is every moment
        in turn: then what happens between them counts too."""
        arms = self.arms(x, i); all_ = self.filled(arms) if whole else arms; back = use is not None and {s: {k: np.zeros_like(g[k]) for k in ('S', 'E', 'W', 'palm', 'thumb', 'finger')} for s, g in all_.items()}; deep = self.deep(all_, self.rows if whole else i, back=back or None)
        if whole: deep = np.bincount(self.rows, deep, self.n)
        cost = self.firm * deep + self.price(x, arms)
        if use is None: return cost
        for s, g in back.items():
            if whole:
                for k in ('thumb', 'finger'): v = self.blend @ arms[s][k]; g[k] = (g[k] - all_[s][k] * dot(all_[s][k], g[k])) / np.maximum(size(v), 1e-6)[:, None]
                for k in g: g[k] = self.blend.T @ g[k]
            g['over'] = 2 * 2500 / self.firm * arms[s]['over'][:, None]
        # How the arms follow a move is tried out, and only in moments where anything asks for it. Arms that go their own ways are tried both at once.
        slope = 2 * self.PRICE[use] * x[:, use]; what = ('E', 'W', 'palm', 'thumb', 'finger', 'over'); together = lambda g, n: np.concatenate([g[k].reshape(n, -1) for k in what], 1); asks = {s: together(g, len(x)) for s, g in back.items()}; rows = np.flatnonzero(asks['left'].any(1) | asks['right'].any(1)); n = len(rows)
        if n:
            eps = 2e-4; both = self.left != 'shaft'; tries = [[k for k in (j, j + 7) if k in use] for j in range(7)] if both else [[k] for k in use]; tries = [t for t in tries if t]; m = len(tries); bump = np.zeros((m, 1, self.SIZE))
            for j, t in enumerate(tries): bump[j, 0, t] = eps
            there = self.arms((x[rows] + bump).reshape(-1, self.SIZE), np.tile(i[rows], m)); more = {s: self.firm / eps * np.einsum('mnk,nk->mn', together(there[s], m * n).reshape(m, n, -1) - together(arms[s], len(x))[rows], asks[s][rows]) for s in arms}; column = {k: c for c, k in enumerate(use)}
            for j, t in enumerate(tries):
                for k in t: slope[rows, column[k]] += more['left' if k > 6 else 'right'][j] if both else more['left'][j] + more['right'][j]
        return cost, slope

    def solve(self, loop=False, first=None, last=None):
        """The moves for every moment. A clip that goes on from another one starts with the moves that one had there."""
        every = np.arange(self.n); touch = lambda x: max(self.deep(self.arms(x, every), every, True).values()); self.firm = 2500.
        x = self.eased(loop, first, last); found = touch(x)
        for stiff, enough in ((3., .012), (12., .03), (.7, .03)):  # another way through, and yet others when even that leaves much
            if found < enough: break
            self.firm = 2500.; new = self.eased(loop, first, last, None, self.path(first, last, stiff), 70); now = touch(new)
            if stiff == 3 and found < now: new, now = x, found
            for self.firm in (15000., 60000.):  # what still touches is told so more firmly
                if now < .012: break
                other = self.eased(loop, first, last, None, new, 70); then = touch(other)
                if then < now: new, now = other, then
            if now < found: x, found = new, now
        return x

    def choices(self):
        """A few hundred moves per moment, and what each of them costs there and on the way from the moment before."""
        ahead = [(f, u, o) for f in (0, .11, .22, .33) for u in (-.12, 0, .12) for o in (-.14, 0, .14)]; tilts = [(0, 0), (.5, 0), (-.5, 0), (0, .5), (0, -.5), (0, 1.), (0, -1.)] if self.held else [(0, 0)]; elbows = (0, .6, 1.2) if self.left != 'shield' else (0, .6); open_ = (0, .14, .28) if self.left == 'shield' else (0,)
        picks = np.array([(*a, *t, e, w) for a in ahead for t in tilts for e in elbows for w in open_], float); c = len(picks); chest = self.turns['upperChest']; side, up, fore = (chest[..., k] for k in range(3)); moves = np.zeros((self.n, c, self.SIZE))
        for i in range(self.n):
            m = moves[i]; m[:, :3] = picks[:, :1] * fore[i] + picks[:, 1:2] * up[i] + picks[:, 2:3] * side[i]; m[:, 3:6] = picks[:, 3:4] * side[i] + picks[:, 4:5] * up[i]; m[:, 6] = picks[:, 5]; m[:, 13] = -picks[:, 5]
            if self.left == 'shield': m[:, 7:10] = picks[:, 6:7] * (side[i] - fore[i] * .4)
        cost = np.zeros((self.n, c)); parts = [slice(k, k + 126) for k in range(0, c, 126)]  # few enough at a time to stay in the processor's own memory
        for part in parts:
            before = None
            for i in range(self.n):
                x = moves[i, part]; at = np.full(len(x), i); arms = self.arms(x, at); cost[i, part] = self.price(x, arms) + self.firm * self.deep(arms, at)
                for k, u in self.pairs if i else ():  # as far as the move stays the same
                    if k != i - 1: continue
                    shift = u * (self.corner[i] - self.corner[k]); there = {s: {q: before[s][q] * (1 - u) + g[q] * u - shift for q in ('S', 'E', 'W', 'palm')} | {q: unit(before[s][q] * (1 - u) + g[q] * u) for q in ('thumb', 'finger')} for s, g in arms.items()}; cost[i, part] += self.firm * self.deep(there, at - 1)
                before = arms
        return moves, cost

    def path(self, first, last, stiff=1.):
        """The clearest way through the clip among a few hundred moves per moment, when small steps cannot find it: a hand that starts
        out inside the body does not know which side to leave it on. The more `stiff`, the less it changes its mind on the way."""
        if self.known is None: self.known = self.choices()  # the same whatever `stiff` is
        moves, cost = self.known; cost = cost.copy(); c = cost.shape[1]
        weight = stiff * np.array([60, 60, 60, 3, 3, 3, .8] * 2); weight[7 if self.left != 'shield' else 13:] = 0
        for k, want in ((0, first), (-1, last)):
            if want is not None: cost[k] += (4 * weight * (moves[k] - want) ** 2).sum(1)
        flat = (moves * np.sqrt(weight))[..., weight > 0].astype(np.float32); long = np.einsum('nck,nck->nc', flat, flat); total, came = cost[0], []; every = np.arange(c)
        for i in range(1, self.n):  # from every move to every other: far cheaper when only what differs from one to the next is added up
            step = (-2 * flat[i]) @ flat[i - 1].T; step += (long[i - 1] + total - total.min()).astype(np.float32); best = step.argmin(1); came.append(best); total = step[every, best] + long[i] + cost[i]
        k = int(total.argmin()); way = [k]
        for best in reversed(came): k = int(best[k]); way.append(k)
        return moves[np.arange(self.n), way[::-1]]

    def eased(self, loop, first, last, some=None, start=None, tries=60):
        every = np.arange(self.n) if some is None else some; n, use = len(every), self.use
        if start is None and n > 12 and some is None:  # every third moment first, then all of them from there
            few = np.unique(np.round(np.linspace(0, n - 1, max(5, (n + 2) // 3))).astype(int)); rough = self.eased(loop, first, last, few, None, 110); start = np.stack([np.interp(every, few, rough[:, c]) for c in range(self.SIZE)], 1); tries = 35
        ends = [(at, want) for at, want in ((0, first), (-1, last)) if want is not None]; steady = np.array([260, 260, 260, 12, 12, 12, 2.5] * 2)[use] * (n > 2) * (1 if some is None else 1 / 27)
        def cost(flat):
            x = np.zeros((n, self.SIZE)); x[:, use] = flat.reshape(n, -1); c, slope = self.each(x, every, use, some is None); total = c.sum(); y = x[:, use]
            if n > 2:
                # Even over time: what one moment needs, its neighbours prepare for.
                z = np.concatenate([y[-2:-1], y, y[1:2]]) if loop else y; d = z[1:] - z[:-1]; b = z[2:] - 2 * z[1:-1] + z[:-2]; total += (steady * b * b).sum() + (steady * .05 * d * d).sum(); g = np.zeros_like(z); g[2:] += 2 * steady * b; g[1:-1] -= 4 * steady * b; g[:-2] += 2 * steady * b; g[1:] += .1 * steady * d; g[:-1] -= .1 * steady * d
                if loop: slope += g[1:-1]; slope[-2] += g[0]; slope[1] += g[-1]
                else: slope += g
            if loop: d = y[0] - y[-1]; total += 4000 * (d * d).sum(); slope[0] += 8000 * d; slope[-1] -= 8000 * d
            for at, _ in ends: slope[at] = 0  # where this clip meets another one nothing moves
            return total, slope.reshape(-1)
        if start is None:
            start = np.zeros((n, self.SIZE))
            if first is not None: start += first * (1 - np.linspace(0, 1, n)[:, None])
            if last is not None: start += last * np.linspace(0, 1, n)[:, None]
        start = start.copy()
        for at, want in ends: start[at] = want
        got = minimize(cost, start[:, use].reshape(-1), jac=True, method='L-BFGS-B', options=dict(maxiter=tries, maxcor=15, ftol=1e-7)); x = np.zeros((n, self.SIZE)); x[:, use] = got.x.reshape(n, -1); return x
