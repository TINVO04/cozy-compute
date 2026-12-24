"""Sword play. The bamboo sword is drawn as key poses the arms and legs are then solved for; every other blade is acted:
bodies come from the animation libraries, cut into pieces, sped up, mirrored and joined, and the hands are put on the grip.

Places are in metres from the middle of the shoulders, for somebody looking along +Z with the left hand at +X. A key says
where the right hand is (`h`), where the blade points (`d`), what the left hand does (`l`: a place, or None to help on the
grip) and how the body stands.
"""
import numpy as np

# hand, blade, left hand, right and left foot (x, z), then how far the body sinks, leans, twists, shifts, turns round and leaps
PLAIN = dict(l=None, rf=(-.12, .17), lf=(.12, -.17), drop=.05, lean=.05, twist=0., shift=(0., 0.), yaw=0., air=0.)


def K(t, h, d, **more):
    assert not set(more) - set(PLAIN), more
    return t, dict(PLAIN, h=h, d=d, **more)

GUARDS = {
    # wooden: both hands before the belly, the point up and ahead
    'gtre': K(0, (-.06, -.27, .30), (-.66, .80, .52)),
}
LUNGE = dict(rf=(-.12, .48), lf=(.13, -.30), drop=.15, shift=(0., .13))

#: name: (seconds, guard, keys)
MOVES = {
    'tre1': (.46, 'gtre', [K(.30, (-.05, .34, .05), (-.16, .50, -.86), lean=-.08, drop=.03), K(.50, (-.01, -.08, .44), (0, .12, 1), lean=.20, drop=.10, rf=(-.12, .32)), K(.64, (.02, -.36, .34), (.08, -.66, .74), lean=.26, drop=.12, rf=(-.12, .32))]),
    'tre2': (.46, 'gtre', [K(.28, (-.32, .02, .08), (-.80, .36, -.50), twist=-.55), K(.48, (-.02, -.10, .45), (-.10, 0, 1), lean=.14, drop=.09), K(.64, (.28, -.16, .24), (.96, -.12, .10), twist=.55, lean=.14, drop=.10)]),
    'tre3': (.68, 'gtre', [K(.32, (-.26, -.22, -.04), (.10, .06, 1), twist=-.60, shift=(0, -.07), drop=.10), K(.50, (-.04, -.07, .48), (.02, .02, 1), lean=.24, twist=.15, **LUNGE), K(.74, (-.04, -.08, .48), (.02, .02, 1), lean=.24, twist=.15, **LUNGE)]),
}


def between_keys(keys, t):
    """Smooth way through the keys; blade directions stay directions."""
    times = np.array([k[0] for k in keys]); i = int(np.clip(np.searchsorted(times, t, 'right') - 1, 0, len(keys) - 2)); a, b = keys[i][1], keys[i + 1][1]
    u = np.clip((t - times[i]) / (times[i + 1] - times[i]), 0, 1)
    def flow(name, get=lambda k: k):
        v = [np.asarray(get(keys[min(max(j, 0), len(keys) - 1)][1][name]), float) for j in range(i - 1, i + 3)]; T = [times[min(max(j, 0), len(keys) - 1)] for j in range(i - 1, i + 3)]; span = T[2] - T[1]
        # tangents that never overshoot a held pose
        m1 = (v[2] - v[0]) / max(T[2] - T[0], 1e-6) * span if i > 0 else np.zeros_like(v[1]); m2 = (v[3] - v[1]) / max(T[3] - T[1], 1e-6) * span if i + 2 < len(keys) else np.zeros_like(v[1])
        m1 = np.where((v[2] - v[1]) * (v[1] - v[0]) <= 0, 0, m1); m2 = np.where((v[3] - v[2]) * (v[2] - v[1]) <= 0, 0, m2)
        return v[1] * (2 * u ** 3 - 3 * u ** 2 + 1) + m1 * (u ** 3 - 2 * u ** 2 + u) + v[2] * (3 * u ** 2 - 2 * u ** 3) + m2 * (u ** 3 - u ** 2)
    out = {n: flow(n) for n in PLAIN if n != 'l'} | {'h': flow('h')}
    da, db = (np.asarray(k['d'], float) / np.linalg.norm(k['d']) for k in (a, b)); angle = np.arccos(np.clip(da @ db, -1, 1)); e = u * u * (3 - 2 * u) if len(keys) < 4 else u
    out['d'] = da if angle < 1e-3 else (np.sin((1 - e) * angle) * da + np.sin(e * angle) * db) / max(np.sin(angle), 1e-3)
    ea = u * u * (3 - 2 * u); out['help'] = (a['l'] is None) * (1 - ea) + (b['l'] is None) * ea
    free = [k['l'] if k['l'] is not None else None for k in (a, b)]; free = [f if f is not None else free[1 - n] for n, f in enumerate(free)]
    out['l'] = None if free[0] is None else np.asarray(free[0], float) * (1 - ea) + np.asarray(free[1], float) * ea
    return out


def pose_of(m, rig, every, k, breath=0.):
    """Solves one key pose on a body. `m` is the motion module, for its bone helpers."""
    q = {b: v for b, v in every.items() if b not in m.FINGERS}  # fingers cost time and change nothing here
    size = np.linalg.norm(rig.at['rightHand'] - rig.at['rightUpperArm']) / .468; turned = m.turn_about('y', 2 * np.pi * float(k['yaw'])); air = float(k['air'])
    move = np.array([k['shift'][0], air - k['drop'] + .004 * breath, k['shift'][1]]); level = move / rig.high
    lean, twist = float(k['lean']), float(k['twist'])
    q['hips'] = m.turn_about('y', twist * .25); q['spine'] = m.mul(m.turn_about('y', twist * .3), m.turn_about('x', lean * .55)); q['chest'] = m.mul(m.turn_about('y', twist * .45), m.turn_about('x', lean * .45 + .012 * breath)); q['head'] = m.mul(m.turn_about('y', -twist * .8), m.turn_about('x', -lean * .7 - .03))
    m.fist(every, ('right', 'left') if k['help'] > .5 else ('right',))
    for side, foot, out in (('left', k['lf'], .25), ('right', k['rf'], -.25)):
        R, P = rig.world(q, level); hip = P[side + 'UpperLeg']; ankle = rig.at[side + 'Foot'][1]; tuck = min(.16, air * .7) if side == 'right' else min(.08, air * .3)
        goal = np.array([foot[0] * size, ankle + air * .8 + tuck, foot[1] * size - .03]) + [k['shift'][0] * .3, 0, k['shift'][1] * .3]
        a = np.linalg.norm(rig.at[side + 'LowerLeg'] - rig.at[side + 'UpperLeg']); b = np.linalg.norm(rig.at[side + 'Foot'] - rig.at[side + 'LowerLeg']); d = goal - hip; r = min(np.linalg.norm(d), (a + b) * .998); d = d / np.linalg.norm(d)
        along = (a * a - b * b + r * r) / (2 * r); up = np.sqrt(max(a * a - along * along, 0)); pole = np.array([out, 0, 1.]); pole = pole - d * (pole @ d); pole /= np.linalg.norm(pole); knee = d * along + pole * up
        rig.leg(q, level, side, knee, d * r - knee, m.turn_about('y', out * 1.2))
    base = np.array([0, rig.at['rightUpperArm'][1] - k['drop'] + air, 0]) + [k['shift'][0], 0, k['shift'][1]]; d = k['d'] / np.linalg.norm(k['d'])
    def hold(side, place, pole):
        # The hand carries on from the forearm; the blade lies across it, towards the thumb.
        _, P = rig.world(q, level); arm = place - P[side + 'UpperArm']; arm = arm / max(np.linalg.norm(arm), 1e-6)
        if abs(arm @ d) > .8: arm = arm + np.array([0, -.8, 0]) * (abs(arm @ d) - .8) / .2
        rig.reach(q, level, side, place, pole, d, arm)
    right = base + np.asarray(k['h']) * size; high = float(k['h'][1]) > .12; hold('right', right, [-1, -.25 if high else -1, -.35])
    if k['help'] > .02:
        _, P = rig.world(q, level); grip = P['rightHand'] - d * .13 + np.array([.03, 0, 0])
        if k['help'] > .98 or k['l'] is None: hold('left', grip, [1, -.25 if high else -1, -.35])
        else: hold('left', grip * k['help'] + (base + k['l'] * size) * (1 - k['help']), [1, -1, -.35])
    else:
        place = base + k['l'] * size; _, P = rig.world(q, level); arm = place - P['leftUpperArm']; rig.reach(q, level, 'left', place, [1, -1, -.5], [-.3, 1, .2], arm)
    # Turning round carries everything along.
    q['hips'] = m.mul(turned, q['hips']); every.update(q); return m.turn(turned[None], level[None])[0]


# ---- acted blows ----

#: name: (library, clip). `~` before a name is its mirror image: the same body, struck from the other side.
SOURCES = {'idle': (1, 'Sword_Idle'), 'cut': (1, 'Sword_Attack'), 'rise': (2, 'Sword_Regular_A'), 'sweep': (2, 'Sword_Regular_B'),
           'turn': (2, 'Sword_Regular_C'), 'dash': (2, 'Sword_Dash_RM'), 'chop': (2, 'TreeChopping_Loop')}
#: Held moments nobody acted, for the secret techniques and the thrust.
POSES = {
    'tail': K(0, (-.21, -.41, .12), (-.48, -.26, -.95), drop=.12, lean=.12, twist=-.6, rf=(-.15, -.24), lf=(.12, .26)),
    'seal': K(0, (-.17, -.22, .27), (-.14, 1, .06), drop=.05, twist=-.35, rf=(-.16, -.14), lf=(.13, .18)),
    'high': K(0, (-.05, .30, .10), (-.06, 1, -.12), drop=.02, lean=-.08, rf=(-.17, -.08), lf=(.15, .14)),
    'salute': K(0, (-.20, -.16, .28), (-.10, 1, .03), l=(.30, -.42, -.08), drop=.04, twist=-.4, rf=(-.14, -.14), lf=(.10, .18)),
    'sky': K(0, (-.16, .42, .04), (-.05, 1, .02), l=(.36, -.20, -.10), drop=.01, lean=-.06, rf=(-.13, -.10), lf=(.10, .14)),
    'draw': K(0, (-.30, -.06, -.12), (.10, .04, 1), l=(.10, -.04, .40), twist=-1.2, drop=.20, lean=.06, rf=(-.15, -.36), lf=(.10, .24)),
    'thrust': K(0, (-.03, .02, .50), (.02, .0, 1), l=(.36, .06, -.30), twist=.85, lean=.32, rf=(-.08, .62), lf=(.14, -.40), drop=.27, shift=(0, .18)),
}
#: Which hands hold the sword, and the poses its guard is mixed from.
STANCES = {
    'giro': (2, [('chop', .30, .7), ('idle', 0, .3)]),    # iron: before the hip, the point at the other's throat
    'gcry': (2, [('tail', 0, 1.)]),                 # crystal: low behind the right hip
    'ganc': (2, [('chop', .80, 1.)]),                  # ancient: resting on the shoulder
    'gfla': (2, [('chop', .60, 1.)]),                  # flame: upright beside the ear
    'gfro': (1, [('idle', 0, 1.)]),                    # frost: one hand, low and out
}
#: name: (what it starts from, [(second, source, moment in the source)], when the next blow may take over, seconds in all).
#: It starts from a guard or from where the blow before it stopped, and goes home to the guard if nothing follows.
ACTED = {
    'iro1': ('giro', [(.10, 'cut', .28), (.24, 'cut', .56), (.38, 'cut', .66)], .27, .74),
    'iro2': ('iro1', [(.09, '~rise', .17), (.22, '~rise', .36), (.36, '~rise', .43)], .25, .70),
    'iro3': ('iro2', [(.10, '~sweep', .17), (.25, '~sweep', .33), (.42, '~sweep', .53)], .30, .72),
    'iro4': ('giro', [(.18, 'turn', .58), (.26, 'turn', .60), (.40, 'turn', .77), (.62, 'turn', .98)], .48, 1.00),

    'cry1': ('gcry', [(.05, 'rise', .17), (.18, 'rise', .35), (.30, 'rise', .43)], .20, .62),
    'cry2': ('cry1', [(.08, 'sweep', .17), (.20, 'sweep', .32), (.34, 'sweep', .50)], .23, .66),
    'cry3': ('cry2', [(.11, 'cut', .29), (.23, 'cut', .56), (.36, 'cut', .64)], .26, .68),
    'cry4': ('cry3', [(.08, '~rise', .16), (.20, '~rise', .36), (.24, '~sweep', 0), (.32, '~sweep', .17), (.44, '~sweep', .33), (.58, '~sweep', .53)], .50, .86),
    'cry5': ('gcry', [(.14, 'dash', .13), (.26, 'dash', .17), (.38, 'dash', .43), (.64, 'dash', .78)], .48, .96),

    'anc1': ('ganc', [(.14, 'cut', .27), (.32, 'cut', .56), (.50, 'cut', .68)], .36, .92),
    'anc2': ('anc1', [(.13, '~rise', .17), (.31, '~rise', .36), (.46, '~rise', .43)], .35, .86),
    'anc3': ('anc2', [(.14, '~sweep', .17), (.33, '~sweep', .33), (.52, '~sweep', .53)], .38, .92),
    'anc4': ('anc3', [(.22, 'turn', .58), (.28, 'turn', .60), (.42, 'turn', .77), (.66, 'turn', 1.0)], .50, 1.02),
    'anc5': ('ganc', [(.16, '~rise', .16), (.32, '~rise', .36), (.38, '~rise', .43), (.60, 'turn', .58), (.68, 'turn', .60), (.82, 'turn', .77), (1.10, 'turn', 1.0)], .92, 1.50),

    'fla1': ('gfla', [(.08, 'cut', .28), (.20, 'cut', .56), (.32, 'cut', .64)], .23, .64),
    'fla2': ('fla1', [(.07, '~rise', .16), (.19, '~rise', .36), (.30, '~rise', .43)], .21, .60),
    'fla3': ('fla2', [(.08, '~sweep', .17), (.20, '~sweep', .33), (.34, '~sweep', .52)], .24, .66),
    'fla4': ('fla3', [(.10, 'sweep', .15), (.23, 'sweep', .32), (.36, 'sweep', .50)], .26, .68),
    'fla5': ('fla4', [(.11, 'turn', .58), (.15, 'turn', .60), (.28, 'turn', .77), (.48, 'turn', .98)], .36, .80),
    'fla6': ('gfla', [(.13, 'dash', .13), (.24, 'dash', .17), (.36, 'dash', .43), (.44, 'dash', .52), (.60, 'cut', .28), (.64, 'cut', .30), (.76, 'cut', .56), (.96, 'cut', .70)], .84, 1.30),
    'fla7': ('gfla', [(.34, 'seal', 0), (.60, 'seal', 0), (1.05, 'high', 0), (1.62, 'high', 0), (1.94, 'turn', .58), (2.07, 'turn', .60), (2.20, 'turn', .77), (2.52, 'turn', 1.0)], 2.52, 2.80),

    'fro1': ('gfro', [(.07, 'rise', .17), (.19, 'rise', .35), (.30, 'rise', .43)], .21, .62),
    'fro2': ('fro1', [(.07, 'sweep', .17), (.19, 'sweep', .32), (.32, 'sweep', .50)], .22, .64),
    'fro3': ('fro2', [(.10, 'cut', .28), (.22, 'cut', .56), (.34, 'cut', .64)], .25, .66),
    'fro4': ('fro3', [(.08, 'dash', .18), (.20, 'dash', .43), (.34, 'dash', .55)], .24, .68),
    'fro5': ('fro4', [(.10, 'draw', 0), (.19, 'thrust', 0), (.32, 'thrust', 0)], .23, .64),
    'fro6': ('fro5', [(.09, 'turn', .12), (.36, 'turn', .58), (.48, 'turn', .77), (.68, 'turn', .98)], .56, 1.00),
    'fro7': ('gfro', [(.14, 'dash', .13), (.26, 'dash', .17), (.38, 'dash', .43), (.50, 'dash', .60), (.64, 'draw', 0), (.74, 'thrust', 0), (.96, 'thrust', 0)], .80, 1.30),
    'fro8': ('gfro', [(.36, 'salute', 0), (.62, 'salute', 0), (1.05, 'sky', 0), (1.56, 'sky', 0), (1.78, 'draw', 0), (1.86, 'draw', 0), (1.97, 'thrust', 0), (2.40, 'thrust', 0)], 2.40, 2.70),
}
STILL = .30  # how far a body may travel over the ground, in heights of its hips: the game moves people, not the clip
GRIP = .088  # from one hand to the other along the grip; the page closes the last gap for whoever wears the clip


class Acted:
    """Moments of the libraries' sword play on our bones, and the way from one to the next."""

    def __init__(self, m, rig, libs):
        self.m, self.rig, self.libs, self.clips, self.ends = m, rig, libs, {}, {}

    def source(self, name):
        """A whole source at 120 pictures a second: how the hips move and how every bone turns."""
        if name in self.clips: return self.clips[name]
        m, rig = self.m, self.rig
        if name[0] == '~':
            move, q = self.source(name[1:]); swap = lambda b: b.replace('left', '#').replace('right', 'left').replace('#', 'right')
            move, q = move * [-1, 1, 1], {b: q[swap(b)] * [1, -1, -1, 1] for b in q}
            for i in range(len(move)):  # the sword goes from the mirrored hand back to the right one
                now = {b: v[i] for b, v in q.items()}; R, P = rig.world(now, move[i]); blade = m.turn(R['leftHand'], np.array([0, 0, 1.])); self.put(now, move[i], 'right', P['leftHand'], blade, [-.5, -1, -.35]); [q[b].__setitem__(i, now[b]) for b in now]
        elif name in POSES:
            q = {b: m.IDENTITY.copy() for b in m.PARENT}; k = POSES[name][1]; move = pose_of(m, rig, q, dict(k, help=float(k['l'] is None), l=None if k['l'] is None else np.asarray(k['l'], float))); move, q = np.repeat(move[None], 2, 0), {b: np.repeat(v[None], 2, 0) for b, v in q.items()}
        else:
            lib, clip = SOURCES[name]; L = self.libs[lib]; n = round(L.length(clip) * 120) + 1; ids = {b: L.id[(one, two)[lib - 1]] for b, _, one, two in m.BONES}; R, P = L.pose(clip, np.linspace(0, L.length(clip), n)); hip = ids['hips']
            world = {b: m.mul(R[i], np.repeat(m.inv(L.rest[i]), n, 0)) for b, i in ids.items()}; q = {b: m.mul(m.inv(world[p]), world[b]) if p else world[b] for b, p in m.PARENT.items()}
            move = (P[hip] - L.at[hip]) / L.at[hip][0, 1]; move[:, 2] = STILL * np.tanh(move[:, 2] / STILL)
        self.clips[name] = move, q; return move, q

    def moment(self, name, t):
        move, q = self.source(name); i = min(int(round(t * 120)), len(move) - 1); return move[i].copy(), {b: v[i].copy() for b, v in q.items()}

    def mixed(self, a, b, k):
        return a[0] * (1 - k) + b[0] * k, {x: self.m.mix(a[1][x][None], b[1][x][None], k)[0] for x in a[1]}

    def steered(self, a, b, k):
        """The same, with the sword led straight over: drawn and acted wrists are rolled differently and would swing it round."""
        m = self.m; move, q = self.mixed(a, b, k); ends = []
        for mv, pose in (a, b): R, P = self.rig.world(pose, mv); ends.append((P['rightHand'], m.turn(R['rightHand'], np.array([0, 0, 1.]))))
        (p0, d0), (p1, d1) = ends; angle = np.arccos(np.clip(d0 @ d1, -1, 1)); blade = d0 if angle < 1e-3 else (np.sin((1 - k) * angle) * d0 + np.sin(k * angle) * d1) / max(np.sin(angle), 1e-3)
        _, P = self.rig.world(q, move); elbow = P['rightLowerArm'] - (P['rightUpperArm'] + P['rightHand']) / 2; self.put(q, move, 'right', p0 * (1 - k) + p1 * k, blade / np.linalg.norm(blade), elbow if np.linalg.norm(elbow) > .02 else [-.5, -1, -.3]); return move, q

    def put(self, q, move, side, place, blade, pole):
        _, P = self.rig.world(q, move); arm = place - P[side + 'UpperArm']; arm = arm / max(np.linalg.norm(arm), 1e-6)
        if abs(arm @ blade) > .8: arm = arm + np.array([0, -.8, 0]) * (abs(arm @ blade) - .8) / .2
        self.rig.reach(q, move, side, place, pole, blade, arm)

    def finish(self, pose, hands):
        """Lifts the eyes towards whoever is being fought and closes the hands round the grip."""
        m, rig = self.m, self.rig; move, q = pose; q = {b: v for b, v in q.items() if b not in m.FINGERS or hands == 1}; R, _ = rig.world(q, move); ahead = m.turn(R['head'], np.array([0, 0, 1.]))[2]
        q['head'] = m.mul(m.inv(R['neck']), m.mix(R['head'][None], m.IDENTITY[None], .55 * float(np.clip(ahead * 2, 0, 1)))[0])
        if hands == 1: m.fist(q, ('right',)); return move, q
        R, P = rig.world(q, move); blade = m.turn(R['rightHand'], np.array([0, 0, 1.])); middle = {s: m.palm(rig.at, s) for s in ('right', 'left')}; held = P['rightHand'] + m.turn(R['rightHand'], middle['right'])
        bend = P['rightLowerArm'] - (P['rightUpperArm'] + P['rightHand']) / 2; bend = bend if np.linalg.norm(bend) > .02 else np.array([-.5, -1, -.3]); far = {s: np.linalg.norm(rig.at[s + 'LowerArm'] - rig.at[s + 'UpperArm']) + np.linalg.norm(rig.at[s + 'Hand'] - rig.at[s + 'LowerArm']) for s in middle}
        for _ in range(5):  # a palm's way from its wrist depends on how the arm comes in, so close in on it
            for side, back, pole in (('right', 0, bend), ('left', GRIP, [.5, -1, -.35])):
                R, P = rig.world(q, move); wrist = held - blade * back - m.turn(R[side + 'Hand'], middle[side]); way = wrist - P[side + 'UpperArm']; over = np.linalg.norm(way) - far[side] * .97
                if over > 0: held = held - way / np.linalg.norm(way) * over; wrist = wrist - way / np.linalg.norm(way) * over  # drawn in until both hands reach
                self.put(q, move, side, wrist, blade, pole)
        m.fist(q); return move, q

    def guard(self, name):
        (first, t, _), *more = STANCES[name][1]; pose = self.moment(first, t); sum_ = STANCES[name][1][0][2]
        for source, t, share in more: sum_ += share; pose = self.mixed(pose, self.moment(source, t), share / sum_)
        return pose

    def blow(self, name, t):
        """The pose `t` seconds into a blow, before the hands are closed."""
        start, keys, link, long = ACTED[name]; home = 'g' + name[:3]
        first = self.guard(start) if start in STANCES else self.blow(start, ACTED[start][2])
        way = [(0., None, 0), *keys, (long, home, 0)]; i = min(max(k for k, key in enumerate(way) if key[0] <= t + 1e-9), len(way) - 2); (t0, a, s0), (t1, b, s1) = way[i], way[i + 1]; u = (t - t0) / (t1 - t0)
        if a == b: return self.moment(a, s0 + (s1 - s0) * u)
        one = first if a is None else self.moment(a, s0); two = self.guard(b) if b in STANCES else self.moment(b, s1)
        k = u * (2 - u) if a is None else u * u * (3 - 2 * u); drawn = {a or start, b} & (set(POSES) | {'gcry'}) or a is None and start in ACTED and ACTED[start][1][-1][1] in POSES
        return (self.steered if drawn and 0 < k < 1 else self.mixed)(one, two, k)


FPS = 40  # a cut is over in a tenth of a second


def pictures(m, rig, move, q, long, link):
    """The moments worth a picture, as shares of the blow: many while the blade flies, few while it rests. The one the next
    blow starts from is always among them."""
    n = len(move); hand, tip = [], []
    for i in range(n): R, P = rig.world({b: v[i] for b, v in q.items() if b not in m.FINGERS}, move[i]); hand.append(P['rightHand']); tip.append(P['rightHand'] + m.turn(R['rightHand'], np.array([0, 0, 1.])))
    way = np.r_[0, np.linalg.norm(np.diff(tip, axis=0), axis=1) + np.linalg.norm(np.diff(hand, axis=0), axis=1)]; dt = long / (n - 1); fine = np.where(np.linspace(0, long, n) <= link, .68, 1.0); cost = np.cumsum(np.clip(way / fine, dt / .15, dt / .036)); at = np.linspace(0, long, n); out = []
    for a, b in ((0, link), (link, long)):
        c0, c1 = np.interp((a, b), at, cost); k = max(2, round(c1 - c0)); out += [float(np.interp(c0 + (c1 - c0) * j / k, cost, at)) for j in range(k)]
    return [round(t / long, 3) for t in out] + [1]


def clips(m, rig, libs):
    """Every guard and blow on one body, as `name: [seconds, hips, bones]`, and for each blow its timing."""
    out, timing = {}, {}
    for name, (_, key) in GUARDS.items():
        k = dict(key, help=float(key['l'] is None)); k['l'] = None if key['l'] is None else np.asarray(key['l'], float)
        def stand(rig, q, t, k=k):
            w = m.wave(t); return pose_of(m, rig, q, dict(k, h=np.asarray(k['h']) + [0, .006 * w, 0]), w)
        out[name] = m.drawn(rig, 1.8, stand)
    for name, (long, guard, keys) in MOVES.items():
        rest = GUARDS[guard][1]; last = keys[-1][1]; way = [(0., rest), *sorted(keys, key=lambda k: k[0]), (1., dict(rest, yaw=last['yaw']))]
        out[name] = m.drawn(rig, long, lambda rig, q, t, way=way: pose_of(m, rig, q, between_keys(way, t))); timing[name] = long, long * .8
    acted = Acted(m, rig, libs)
    def play(hands, pose):
        def at(rig, q, t): move, new = acted.finish(pose(t), hands); q.update(new); return move
        return at
    for name, (hands, _) in STANCES.items():
        move, still = acted.guard(name)
        def breathe(t, move=move, still=still): w = m.wave(t); return move + [0, .004 * w, 0], dict(still, chest=m.mul(still['chest'], m.turn_about('x', .014 * w)))
        out[name] = m.drawn(rig, 1.8, play(hands, breathe))
    for name, (_, _, _, long) in ACTED.items(): out[name] = m.drawn(rig, long, play(STANCES['g' + name[:3]][0], lambda t, name=name, long=long: acted.blow(name, t * long)), fps=FPS); timing[name] = long, ACTED[name][2]
    return out, {k: {'seconds': long, 'link': round(link, 3), 'at': pictures(m, rig, *out[k][1:], long, link)} for k, (long, link) in timing.items()}
