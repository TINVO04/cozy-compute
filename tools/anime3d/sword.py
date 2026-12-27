"""Sword play. The bamboo sword is drawn as key poses the arms and legs are then solved for; every other blade is acted:
bodies come from the animation libraries, cut into pieces, sped up, mirrored and joined, and the hands are put on the grip.

Places are in metres from the middle of the shoulders, for somebody looking along +Z with the left hand at +X. A key says
where the right hand is (`h`), where the blade points (`d`), what the left hand does (`l`: a place, or None to help on the
grip) and how the body stands.
"""
import numpy as np
import keepout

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
    'tre1': (.46, 'gtre', [K(.30, (-.05, .24, .30), (-.20, .80, -.56), lean=-.08, drop=.03), K(.50, (-.01, -.08, .44), (0, .12, 1), lean=.20, drop=.10, rf=(-.12, .32)), K(.64, (.02, -.36, .34), (.08, -.66, .74), lean=.26, drop=.12, rf=(-.12, .32))]),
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
SOURCES = {'slam': ('two-handed-overhead-slam', None), 'idle': (1, 'Sword_Idle'), 'cut': (1, 'Sword_Attack'), 'rise': (2, 'Sword_Regular_A'), 'sweep': (2, 'Sword_Regular_B'),
           'turn': (2, 'Sword_Regular_C'), 'dash': (2, 'Sword_Dash_RM'), 'chop': (2, 'TreeChopping_Loop'),
           'stride': (1, 'Walk_Loop'), 'jog': (1, 'Jog_Fwd_Loop'), 'sprint': (1, 'Sprint_Loop'), 'dart': ('run-anime', None), 'glide': ('run-female', None)}
#: Held moments nobody acted, for the secret techniques and the thrust.
POSES = {
    'tail': K(0, (-.21, -.41, .12), (-.48, -.26, -.95), drop=.12, lean=.12, twist=-.6, rf=(-.15, -.24), lf=(.12, .26)),
    'seal': K(0, (-.17, -.22, .27), (-.14, 1, .06), drop=.05, twist=-.35, rf=(-.16, -.14), lf=(.13, .18)),
    'high': K(0, (-.05, .30, .10), (-.06, 1, -.12), drop=.02, lean=-.08, rf=(-.17, -.08), lf=(.15, .14)),
    'salute': K(0, (-.20, -.16, .28), (-.10, 1, .03), l=(.30, -.42, -.08), drop=.04, twist=-.4, rf=(-.14, -.14), lf=(.10, .18)),
    'sky': K(0, (-.16, .42, .04), (-.05, 1, .02), l=(.36, -.20, -.10), drop=.01, lean=-.06, rf=(-.13, -.10), lf=(.10, .14)),
}
#: Half acted, half drawn: legs and hips from a source, on them a chest that leans and twists by this much, and the arms.
#: name: (source, moment, forward, lean, twist, right hand, blade, left hand)
BUILT = {
    'draw': ('dash', .55, -.10, .16, -1.05, (-.36, -.02, -.08), (.10, -.03, 1), (.02, -.02, .44)),
    'thrust': ('cut', .57, .34, .42, .90, (.05, .00, .50), (0, .02, 1), (.40, .16, -.32)),
    'pierce': ('cut', .61, .46, .50, 1.0, (.07, .00, .52), (0, .02, 1), (.38, .20, -.36)),
}
#: Where a built pose stands, since the source's own legs would turn against the chest or cross: how far the hips sink and turn, how far they
#: tip forward, and the right and the left foot (x, z, turned, heel up). A body winds up from the feet, never from the waist.
STANDS = {
    'draw': (.30, -.62, .06, (-.17, .22, -.35, 0.), (.15, -.40, .10, .35)),
    'thrust': (.36, .60, .12, (-.16, .64, .02, 0.), (.22, -.32, .80, .25)),
    'pierce': (.40, .66, .16, (-.16, .78, .02, 0.), (.22, -.20, .85, .30)),
}
#: Which hands hold the sword, and the poses its guard is mixed from.
STANCES = {
    'giro': (2, [('slam', 0, 1.)], dict(r=((-.07, -.25, .41), (-.20, .80, .56)))),        # iron: before the belly, the point at the other's throat
    'gcry': (2, [('slam', 0, 1.)], dict(r=((-.12, -.36, .26), (-.28, .46, .84)))),        # crystal: before the belly, the point at the other's heart; lower than that, wrists wring
    'ganc': (2, [('slam', 0, 1.)], dict(r=((-.17, -.17, .30), (-.52, .62, -.58)))),       # ancient: resting on the shoulder
    'gfla': (2, [('slam', 0, 1.)], dict(r=((-.21, -.11, .32), (-.34, .93, .10)))),        # flame: upright beside the head, like a banner
    'gfro': (1, [('idle', 0, 1.)]),                    # frost: one hand, low and out
}
#: name: (what it starts from, [(second, source, moment in the source)], when the next blow may take over, seconds in all).
#: It starts from a guard or from where the blow before it stopped, and goes home to the guard if nothing follows.
ACTED = {
    'iro1': ('giro', [(.10, 'cut', .28), (.24, 'cut', .56), (.38, 'cut', .66)], .27, .74),
    'iro2': ('iro1', [(.09, '~rise', .17), (.22, '~rise', .36), (.36, '~rise', .43)], .25, .70),
    'iro3': ('iro2', [(.10, '~sweep', .17), (.25, '~sweep', .33), (.42, '~sweep', .53)], .30, .72),
    'iro4': ('giro', [(.18, 'turn', .58), (.26, 'turn', .60), (.40, 'turn', .77), (.62, 'turn', .98)], .48, 1.00),

    'cry1': ('gcry', [(.11, 'rise', .17), (.23, 'rise', .35), (.35, 'rise', .43)], .25, .67),
    'cry2': ('cry1', [(.08, 'sweep', .17), (.20, 'sweep', .32), (.34, 'sweep', .50)], .23, .66),
    'cry3': ('cry2', [(.11, 'cut', .29), (.23, 'cut', .56), (.36, 'cut', .64)], .26, .68),
    'cry4': ('cry3', [(.11, '~rise', .16), (.22, '~rise', .36), (.26, '~sweep', 0), (.32, '~sweep', .17), (.44, '~sweep', .33), (.58, '~sweep', .53)], .50, .86),
    'cry5': ('gcry', [(.11, 'rise', .17), (.19, 'dash', .13), (.30, 'dash', .17), (.42, 'dash', .43), (.68, 'dash', .78)], .52, 1.00),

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
    'fro5': ('fro4', [(.13, 'draw', 0), (.18, 'draw', 0), (.24, 'thrust', 0), (.30, 'pierce', 0), (.42, 'pierce', 0)], .33, .76),
    'fro6': ('fro5', [(.09, 'turn', .12), (.36, 'turn', .58), (.48, 'turn', .77), (.68, 'turn', .98)], .56, 1.00),
    'fro7': ('gfro', [(.14, 'dash', .13), (.26, 'dash', .17), (.38, 'dash', .43), (.48, 'dash', .52), (.60, 'turn', .12), (.86, 'turn', .58), (.98, 'turn', .77), (1.20, 'turn', .98)], 1.06, 1.54),
    'fro8': ('gfro', [(.36, 'salute', 0), (.62, 'salute', 0), (1.05, 'sky', 0), (1.56, 'sky', 0), (1.78, 'draw', 0), (1.89, 'draw', 0), (1.96, 'thrust', 0), (2.04, 'pierce', 0), (2.40, 'pierce', 0)], 2.40, 2.70),
}
#: The moment each source strikes. Up to there the arms stretch and the blade gathers speed; from there it is held a little.
STRIKES = {'cut': .56, 'rise': .35, 'sweep': .32, 'turn': .77, 'dash': .43, 'pierce': 0}
#: High with two hands: before the brow and beside the big head, elbows out, the blade back past the shoulder.
RAISED = dict(r=((-.17, .13, .31), (-.34, .80, -.50), (-1, -.1, .1)))
#: Where such a swing lands, straight ahead with long arms, and where its weight carries it.
LANDED, SUNK = dict(r=((-.03, -.10, .47), (.12, -.20, .97)), snap=1), dict(r=((.02, -.32, .38), (.24, -.62, .75)))


def struck(name, start, keys, link, long):
    """The same blow with stretched arms where it lands and, for two hands, a proper swing from above."""
    out = []
    for t, source, s, *_ in keys:
        at = STRIKES.get(source.lstrip('~=')); more = {}
        if at is not None and s >= at - .005: more = dict(far=1., snap=1) if s <= at + .015 and (not out or out[-1][1:3] != (source, s)) else dict(far=.85)
        if source.lstrip('~=') == 'cut' and STANCES['g' + name[:3]][0] == 2: more = RAISED if s <= .31 else LANDED if s <= .575 else SUNK
        out.append((t, source, s, more))
    return start, out, link, long


ACTED = {name: struck(name, *blow) for name, blow in ACTED.items()}
WAIST = .78  # how far a chest turns on its hips before they come along
STEPS = {'stride', 'jog', 'sprint', 'dart', 'glide'}  # sources that go somewhere
LEANS = {}  # sources that tip over further than anybody here would, and how much of it is kept
LINED = set()  # sources whose two hands hold one shaft apart
STILL = .30  # how far a body may travel over the ground, in heights of its hips: the game moves people, not the clip
GRIP = .088  # from one hand to the other along the grip
KNEES = .12  # how far a knee looks out, as a share of how far it is bent
LEAPS = .28  # how much of the height between two running steps is kept
TRACK = {'nu': .062, 'nam': .076}  # how far beside the middle feet come down, so that legs never cross


class Acted:
    """Moments of the libraries' sword play on our bones, and the way from one to the next."""

    def __init__(self, m, rig, libs, body):
        self.m, self.rig, self.libs, self.body, self.clips, self.ends, self.moves, self.left_over = m, rig, libs, body, {}, {}, {}, {}

    def source(self, name):
        """A whole source at 120 pictures a second: how the hips move and how every bone turns."""
        if name in self.clips: return self.clips[name]
        m, rig = self.m, self.rig
        if name[0] in '~=':
            move, q = self.source(name[1:]); swap = lambda b: b.replace('left', '#').replace('right', 'left').replace('#', 'right')
            move, q = move * [-1, 1, 1], {b: q[swap(b)] * [1, -1, -1, 1] for b in q}
            for i in range(len(move) if name[0] == '~' else 0):  # the sword goes from the mirrored hand back to the right one
                now = {b: v[i] for b, v in q.items()}; R, P = rig.world(now, move[i]); blade = m.turn(R['leftHand'], np.array([0, 0, 1.])); self.put(now, move[i], 'right', P['leftHand'], blade, [-.5, -1, -.35]); [q[b].__setitem__(i, now[b]) for b in now]
        elif name in BUILT:
            source, t, ahead, lean, twist, h, d, l = BUILT[name]; move, q = self.moment(source, t); move[2] = ahead
            if name in STANDS: self.planted(move, q, *STANDS[name])
            move, q = self.built(move, q, lean, twist, h, d, l); move, q = np.repeat(move[None], 2, 0), {b: np.repeat(v[None], 2, 0) for b, v in q.items()}
        elif name in POSES:
            q = {b: m.IDENTITY.copy() for b in m.PARENT}; k = POSES[name][1]; move = pose_of(m, rig, q, dict(k, help=float(k['l'] is None), l=None if k['l'] is None else np.asarray(k['l'], float))); move, q = np.repeat(move[None], 2, 0), {b: np.repeat(v[None], 2, 0) for b, v in q.items()}
        else:
            lib, clip = SOURCES[name]; L = self.libs[lib]; clip = clip or L.g['animations'][0]['name']; n = round(L.length(clip) * 120) + 1; move, q = L.ours(clip, np.linspace(0, L.length(clip), n))
            if isinstance(lib, str): move[:, [0, 2]] -= move[:1, [0, 2]]
            move[:, 2] = STILL * np.tanh(move[:, 2] / STILL)
            if name in LINED:  # both hands are on one shaft: it runs from the right palm to the left one
                for i in range(n):
                    now = {b: v[i] for b, v in q.items() if b not in m.FINGERS}; _, P = rig.world(now, move[i]); a, b = (self.held(now, move[i], s) for s in ('right', 'left')); self.put(now, move[i], 'right', P['rightHand'], (b - a) / np.linalg.norm(b - a), P['rightLowerArm'] - (P['rightUpperArm'] + P['rightHand']) / 2); [q[b].__setitem__(i, now[b]) for b in ('rightUpperArm', 'rightLowerArm', 'rightHand')]
            if name not in STEPS:
                for i in range(n):
                    now = {b: v[i] for b, v in q.items()}; self.unwound(move[i], now); self.balanced(now, move[i], LEANS.get(name, 1.)); self.kneed(now, move[i])
                    for b in now: q[b][i] = now[b]
        self.clips[name] = move, q; return move, q

    def held(self, q, move, side):
        """Where the middle of a hand is, and with it whatever it holds."""
        R, P = self.rig.world(q, move); return P[side + 'Hand'] + self.m.turn(R[side + 'Hand'], self.m.palm(self.rig.at, side))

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

    def foot(self, q, move, side, goal, pole, flat):
        """Bends one leg, the knee towards `pole`, until its ankle is at `goal`."""
        rig = self.rig; _, P = rig.world({b: v for b, v in q.items() if b not in self.m.FINGERS}, move); d = goal - P[side + 'UpperLeg']
        a = np.linalg.norm(rig.at[side + 'LowerLeg'] - rig.at[side + 'UpperLeg']); b = np.linalg.norm(rig.at[side + 'Foot'] - rig.at[side + 'LowerLeg']); r = min(np.linalg.norm(d), (a + b) * .998); d = d / np.linalg.norm(d)
        along = (a * a - b * b + r * r) / (2 * r); pole = pole - d * (pole @ d); knee = d * along + pole / max(np.linalg.norm(pole), 1e-6) * np.sqrt(max(a * a - along * along, 0)); rig.leg(q, move, side, knee, d * r - knee, flat)

    def planted(self, move, q, drop, turn, tip, *feet):
        """Turns the hips and sets both feet on the ground under them, the knees over the toes."""
        m = self.m; move[0] = 0; move[1] = -drop; q['hips'] = m.mul(m.turn_about('y', turn), m.turn_about('x', tip))
        for s, (x, z, way, heel) in zip(('right', 'left'), feet):
            self.foot(q, move, s, np.array([x, self.rig.at[s + 'Foot'][1] + .14 * np.sin(heel), z]), np.array([np.sin(way), 0, np.cos(way)]), m.mul(m.turn_about('y', way), m.turn_about('x', heel)))

    def unwound(self, move, q):
        """A chest that would turn further on the hips than `WAIST` takes them along. The feet stay where they are and pivot a little."""
        m = self.m; waist = m.mul(m.mul(q['spine'], q['chest']), q['upperChest']); over = (2 * np.arctan2(waist[1], waist[3]) + np.pi) % (2 * np.pi) - np.pi; over = np.sign(over) * max(0., abs(over) - WAIST)
        if not over: return
        R, P = self.rig.world({b: v for b, v in q.items() if b not in m.FINGERS}, move); by = m.turn_about('y', over); q['hips'] = m.mul(by, q['hips']); q['spine'] = m.mul(m.inv(q['hips']), R['spine'])
        for s in ('right', 'left'): self.foot(q, move, s, P[s + 'Foot'], m.turn(by, P[s + 'LowerLeg'] - (P[s + 'UpperLeg'] + P[s + 'Foot']) / 2), m.mul(m.turn_about('y', over * .5), R[s + 'Foot']))

    def kneed(self, q, move):
        """Knees over the feet, never knocked together: a bent knee points at least a little outside the line from hip to ankle."""
        m = self.m; R, P = self.rig.world({b: v for b, v in q.items() if b not in m.FINGERS}, move); aside = m.turn(R['hips'], np.array([1., 0, 0])); aside[1] = 0; aside /= max(np.linalg.norm(aside), 1e-6)
        for s, side in (('left', 1), ('right', -1)):
            hip, foot = P[s + 'UpperLeg'], P[s + 'Foot']; way = (foot - hip) / np.linalg.norm(foot - hip); pole = P[s + 'LowerLeg'] - hip; pole = pole - way * (pole @ way); long = np.linalg.norm(pole); out = aside * side - way * (way @ aside) * side; out /= max(np.linalg.norm(out), 1e-6); less = KNEES * max(long, .03) - pole @ out
            if less > 0: self.foot(q, move, s, foot, pole + out * less, R[s + 'Foot'])

    def balanced(self, q, move, share):
        """Nobody falls on their face: keeps this share of how far the hips tip over and steps ahead under a chest that has none of
        its feet below it. Whoever is in the air is left alone."""
        m = self.m; still = lambda: {b: v for b, v in q.items() if b not in m.FINGERS}; R, P = self.rig.world(still(), move); feet = {s: (P[s + 'Foot'].copy(), R[s + 'Foot'], P[s + 'LowerLeg'] - (P[s + 'UpperLeg'] + P[s + 'Foot']) / 2) for s in ('left', 'right')}; floor = self.rig.at['leftFoot'][1]
        if share < 1: way = 2 * np.arctan2(q['hips'][1], q['hips'][3]); turned = m.turn_about('y', way); q['hips'] = m.mul(m.mix(m.IDENTITY[None], m.mul(q['hips'], m.inv(turned))[None], share)[0], turned); R, P = self.rig.world(still(), move)
        ahead = max(feet, key=lambda s: feet[s][0][2]); low = np.clip(1 - (feet[ahead][0][1] - floor - .05) / .10, 0, 1); hip = P['hips'][2]; step = max(0., hip + (P['upperChest'][2] - hip) / keepout.LEG_LENGTH - feet[ahead][0][2]) * low  # the page's shorter legs step shorter
        if share == 1 and step < .005: return
        apart = feet['left'][0][2] - feet['right'][0][2]
        for s, side in (('left', 1), ('right', -1)):  # as feet pass each other the step goes over from one to the other
            on = step / (1 + np.exp(-side * apart / .04)); at, flat, knee = feet[s]; self.foot(q, move, s, at + np.array([0, 0, on]), knee + np.array([0, 0, .06 + on]), flat)

    def built(self, move, q, lean, twist, h, d, l, roll=0., elbow=(-1, -.6, -.5)):
        """New chest and arms on acted legs. Places are in metres from the middle of the shoulders, as in the keys above."""
        m, rig = self.m, self.rig; q = dict(q); size = np.linalg.norm(rig.at['rightHand'] - rig.at['rightUpperArm']) / .468; chest = m.mul(m.mul(m.turn_about('y', twist), m.turn_about('x', lean)), m.turn_about('z', roll))
        half = m.mix(q['hips'][None], chest[None], .5)[0]; q['spine'] = m.mul(m.inv(q['hips']), half); q['chest'] = m.mul(m.inv(half), chest); q['upperChest'] = m.IDENTITY.copy(); q['neck'] = m.IDENTITY.copy(); q['head'] = m.mul(m.inv(chest), m.turn_about('x', .04))
        for s in ('left', 'right'): q[s + 'Shoulder'] = m.IDENTITY.copy()
        _, P = rig.world(q, move); mid = (P['leftUpperArm'] + P['rightUpperArm']) / 2; blade = np.asarray(d, float) / np.linalg.norm(d); self.put(q, move, 'right', mid + np.asarray(h) * size, blade, elbow)
        if isinstance(l, dict):  # a left hand with something of its own in it
            place = mid + np.asarray(l['h']) * size; d = np.asarray(l['d'], float) / np.linalg.norm(l['d'])
            if l['f'] is None: self.put(q, move, 'left', place, d, l['pole'])
            else: rig.reach(q, move, 'left', place, l['pole'], d, l['f'])
        elif l is not None:
            place = mid + np.asarray(l) * size; arm = place - P['leftUpperArm']; rig.reach(q, move, 'left', place, [1, -.8, -.5], [-.2, 1, .3], arm)
        return move, q

    def looking(self, q, move, gaze):
        """Lifts the eyes towards whoever is being fought."""
        m = self.m; R, _ = self.rig.world(q, move); ahead = m.turn(R['head'], np.array([0, 0, 1.]))[2]
        q['head'] = m.mul(m.inv(R['neck']), m.mix(R['head'][None], m.IDENTITY[None], gaze * float(np.clip(ahead * 2, 0, 1)))[0])

    def gripped(self, pose, gaze):
        """Lifts the eyes and closes both hands round a grip, no more: the way of the bamboo sword."""
        m, rig = self.m, self.rig; move, q = pose; q = {b: v for b, v in q.items() if b not in m.FINGERS}; self.looking(q, move, gaze)
        R, P = rig.world(q, move); blade = m.turn(R['rightHand'], np.array([0, 0, 1.])); middle = {s: m.palm(rig.at, s) for s in ('right', 'left')}; held = P['rightHand'] + m.turn(R['rightHand'], middle['right'])
        bend = P['rightLowerArm'] - (P['rightUpperArm'] + P['rightHand']) / 2; bend = bend if np.linalg.norm(bend) > .02 else np.array([-.5, -1, -.3]); far = {s: np.linalg.norm(rig.at[s + 'LowerArm'] - rig.at[s + 'UpperArm']) + np.linalg.norm(rig.at[s + 'Hand'] - rig.at[s + 'LowerArm']) for s in middle}
        for _ in range(5):  # a palm's way from its wrist depends on how the arm comes in, so close in on it
            for side, back, pole in (('right', 0, bend), ('left', GRIP, [.5, -1, -.35])):
                R, P = rig.world(q, move); wrist = held - blade * back - m.turn(R[side + 'Hand'], middle[side]); way = wrist - P[side + 'UpperArm']; over = np.linalg.norm(way) - far[side] * .97
                if over > 0: held = held - way / np.linalg.norm(way) * over; wrist = wrist - way / np.linalg.norm(way) * over  # drawn in until both hands reach
                self.put(q, move, side, wrist, blade, pole)
        m.fist(q); return move, q

    def gait(self, t, build, legs, wide=0., drop=0., stride=1., lean=0., turn=0., swing=.2, sway=.0, h=None, d=None, bob=.015, free=(), tilt=.06, arm=.0, elbow=(-1, -.6, -.5), bounce=1., left=None):
        """One moment, 0 to 1, of going somewhere with a sword: acted legs set wider, lower and longer, a chest that answers every
        step, and the weapon carried its own way, a little behind the beat. `arm` is how far the sword arm swings, in metres; as with
        anybody walking, each arm goes with the leg of the other side. `bounce` is the share of the source's own ups and downs that is kept."""
        m, rig = self.m, self.rig; ups, q = self.source(legs); n = len(q['hips']) - 1; move, q = self.moment(legs, t * n / 120); move[2] = 0; move[1] = ups[:, 1].mean() * (1 - bounce) + move[1] * bounce; R, P = rig.world(q, move); beat = 2 * np.pi * t
        # which leg is ahead tells which shoulder is
        step = float(P['leftFoot'][2] - P['rightFoot'][2]); reach = max(1e-3, self.widest(legs)); step /= reach; feet = {s: (P[s + 'Foot'].copy(), R[s + 'Foot'], P[s + 'LowerLeg'] - (P[s + 'UpperLeg'] + P[s + 'Foot']) / 2) for s in ('left', 'right')}
        # Seen this small, a leap between two steps looks like floating: most of it goes, and no foot sinks into the ground.
        low = min(P[s + b][1] - rig.at[s + b][1] for s in feet for b in ('Foot', 'Toes')); down = low - max(0., low) * LEAPS; move[1] -= down / rig.high; feet = {s: (at - [0, down, 0], flat, knee) for s, (at, flat, knee) in feet.items()}
        move[0] += sway * step; move[1] -= drop; hips = m.mul(m.mul(m.turn_about('y', -.10 * step + turn * .3), m.turn_about('x', max(0., lean - .25) * .6)), m.turn_about('z', (.05 if build == 'nu' else .02) * step)); q['hips'] = hips
        for s, out in (('left', 1), ('right', -1)):
            _, P = rig.world(q, move); hip = P[s + 'UpperLeg']; foot, flat, knee = feet[s]; goal = np.array([out * max(out * foot[0] + wide, TRACK[build] + wide * .5), foot[1], foot[2] * stride]); a = np.linalg.norm(rig.at[s + 'LowerLeg'] - rig.at[s + 'UpperLeg']); b = np.linalg.norm(rig.at[s + 'Foot'] - rig.at[s + 'LowerLeg'])
            way = goal - hip; r = min(np.linalg.norm(way), (a + b) * .997); way = way / np.linalg.norm(way); along = (a * a - b * b + r * r) / (2 * r); pole = np.cross(way, [1., 0, 0]); pole = pole / np.linalg.norm(pole) + [out * (.05 + wide), 0, 0]; pole = pole - way * (pole @ way); pole /= np.linalg.norm(pole); joint = way * along + pole * np.sqrt(max(0, a * a - along * along))
            rig.leg(q, move, s, joint, way * r - joint, m.mul(m.turn_about('y', out * wide * 1.6), flat))
        late = np.sin(2 * beat - .9); arms = {b: q[b] for b in ('leftShoulder', 'leftUpperArm', 'leftLowerArm', 'rightShoulder', 'rightUpperArm', 'rightLowerArm')}; twist = turn + swing * step; blade = np.asarray(d, float) + [0, tilt * late, 0]
        place = np.asarray(h, float) + [.05 * step * (swing > .1), bob * late, .10 * swing * step + arm * step]; move, q = self.built(move, q, lean, twist, place, blade, left and dict(left, h=np.asarray(left['h'], float) + [.05 * step * (swing > .1), bob * late, -(.10 * swing + arm) * step * left.get('swings', 1.)]), roll=(.07 if build == 'nam' else .06) * step, elbow=elbow)
        for s in free:  # an empty hand swings as it did for whoever acted the steps
            q.update({b: v for b, v in arms.items() if b.startswith(s)}); q[s + 'Hand'] = m.IDENTITY.copy()
        return move, q

    def widest(self, legs):
        """How far apart the feet get in one step."""
        if legs not in self.ends:
            move, q = self.source(legs); self.ends[legs] = max(abs(np.subtract(*(self.rig.world({b: v[i] for b, v in q.items() if b not in self.m.FINGERS}, move[i])[1][s + 'Foot'][2] for s in ('left', 'right')))) for i in range(0, len(move), 6))
        return self.ends[legs]

    def guard(self, name):
        (first, t, _), *more = STANCES[name][1]; pose = self.moment(first, t); sum_ = STANCES[name][1][0][2]
        for source, t, share in more: sum_ += share; pose = self.mixed(pose, self.moment(source, t), share / sum_)
        lead = STANCES[name][2] if len(STANCES[name]) > 2 else {}; return self.led(pose, lead, lead, 1.)

    def blow(self, name, t):
        """The pose `t` seconds into a blow and how far its arms are stretched, before the weapon is led clear of the body."""
        start, keys, link, long = ACTED[name]; home = 'g' + name[:3]; keys = [(*k, {})[:4] for k in keys]
        way = [(0., None, 0, {}), *keys, (long, home, 0, {})]; i = min(max(k for k, key in enumerate(way) if key[0] <= t + 1e-9), len(way) - 2); (t0, a, s0, o0), (t1, b, s1, o1) = way[i], way[i + 1]; u = min(1., max(0., (t - t0) / (t1 - t0))); k = u ** 1.6 if o1.get('snap') else u * (2 - u) if a is None else u * u * (3 - 2 * u)
        if a is None: one, far = (self.guard(start), 0.) if start in STANCES else self.blow(start, ACTED[start][2])[:2]
        else: one, far = self.moment(a, s0), o0.get('far', 0.)
        if a == b: pose = self.moment(a, s0 + (s1 - s0) * (k if o1.get('snap') else u))
        else:
            two = self.guard(b) if b in STANCES else self.moment(b, s1); drawn = {a or start, b} & (set(POSES) | set(BUILT) | {'gcry'}) or a is None and start in ACTED and ACTED[start][1][-1][1] in {**POSES, **BUILT}
            pose = (self.steered if drawn and 0 < k < 1 else self.mixed)(one, two, k)
        apart = STANCES[home][0]; grip = lambda key: key.get('grip', apart) if isinstance(apart, float) else apart
        if a is None and start in ACTED and isinstance(apart, float): was = self.blow(start, ACTED[start][2])[2]
        else: was = grip(o0)
        return self.led(pose, o0, o1, k), far * (1 - k) + o1.get('far', 0.) * k, was * (1 - k) + grip(o1) * k if isinstance(apart, float) else apart

    def led(self, pose, one, two, k):
        """Hands that go where a key says instead of where the source had them: `r` for the right one and `l` for the left. Each is a
        place in metres from the middle of the shoulders (None: where it is), where what it holds points, where the elbow goes and,
        for a shield, where the fingers point."""
        m, rig = self.m, self.rig; move, q = pose
        for name, side in (('r', 'right'), ('l', 'left')):
            a, b = one.get(name), two.get(name); w = (1 - k) * (a is not None) + k * (b is not None)
            if not w: continue
            a, b = a or b, b or a; q = dict(q); R, P = rig.world({x: v for x, v in q.items() if x not in m.FINGERS}, move); mid = (P['leftUpperArm'] + P['rightUpperArm']) / 2; size = np.linalg.norm(rig.at['rightHand'] - rig.at['rightUpperArm']) / .468; hand = side + 'Hand'; unit = lambda v: v / max(np.linalg.norm(v), 1e-6)
            goal = [P[hand] if x[0] is None else mid + np.asarray(x[0], float) * size for x in (a, b)]; place = P[hand] * (1 - w) + (goal[0] * (1 - k) + goal[1] * k) * w; da, db = (unit(np.asarray(x[1], float)) for x in (a, b)); angle = np.arccos(np.clip(da @ db, -1, 1)); aim = da if angle < 1e-3 else (np.sin((1 - k) * angle) * da + np.sin(k * angle) * db) / max(np.sin(angle), 1e-3); aim = unit(m.turn(R[hand], np.array([0, 0, 1.])) * (1 - w) + aim * w)
            pole = lambda x: np.asarray(x[2] if len(x) > 2 and x[2] else (-.7 if side == 'right' else .7, -1, -.4), float); bend = unit(P[side + 'LowerArm'] - (P[side + 'UpperArm'] + P[hand]) / 2) * (1 - w) + unit(pole(a) * (1 - k) + pole(b) * k) * w
            if len(a) > 3 or len(b) > 3:
                along = m.turn(R[hand], np.array([1. if side == 'left' else -1., 0, 0])); fingers = lambda x: np.asarray(x[3], float) if len(x) > 3 else along; rig.reach(q, move, side, place, bend, aim, unit(along * (1 - w) + unit(fingers(a) * (1 - k) + fingers(b) * k) * w))
            else: self.put(q, move, side, place, aim, bend)
        return move, q

    def fronted(self, q, move):
        """Two hands on one short grip stay before the chest: the acted swings were made with one hand, which gets to places the
        other arm could only follow to through the body. The blade keeps its way."""
        m = self.m; R, P = self.rig.world(q, move); mid = (P['leftUpperArm'] + P['rightUpperArm']) / 2; chest = R['upperChest']; x, y, z = m.turn(m.inv(chest), P['rightHand'] - mid); far = np.hypot(x, z); a = np.arctan2(x, z)
        soft = lambda v, most: most * np.tanh(v / most); a = soft(a + .10, .72) - .10; far = max(far, .35); high = soft(y - .0, .24)
        self.put(q, move, 'right', mid + m.turn(chest, np.array([np.sin(a) * far, high if y > 0 else y, np.cos(a) * far])), m.turn(R['rightHand'], np.array([0, 0, 1.])), P['rightLowerArm'] - (P['rightUpperArm'] + P['rightHand']) / 2 + m.turn(chest, np.array([-.10, -.06, 0])))

    def settled(self, poses, weapon, gaze=.55, loop=False, name=None, start=None, after=None, home=None, drawn=False, slide=0.):
        """Finishes a whole clip: stretches the arms where a blow lands, keeps arms and weapon out of the body and closes the hands.
        `poses` are a pose, how far its arms are stretched and how the hands hold: 1, 2, how far down a longer handle the left one
        is, `each` when both have something of their own, or `off` when only the left one has. A blow of a chain starts as the
        blow `start` was in its frame `after`, and all of them end as the guard `home` stands. What is `drawn` keeps its way but for
        what would touch."""
        m, rig, body = self.m, self.rig, self.body; out, holds = [], poses[0][2]; held = slid(WEAPONS[weapon][0], slide) if holds != 'off' else None
        left = {'dao': 'blade', 'khi': 'shield', 'cun': 'bow'}[weapon] if holds in ('each', 'off') else 'free' if holds == 1 else 'shaft'
        for (move, q), reach, hands in poses:
            q = {b: v for b, v in q.items() if b not in m.FINGERS}
            if reach > 0:
                for s in ('right', 'left') if left == 'blade' else ('right',):
                    R, P = rig.world(q, move); mid = (P['leftUpperArm'] + P['rightUpperArm']) / 2; way = P[s + 'Hand'] - mid; blade = m.turn(R[s + 'Hand'], np.array([0, 0, 1.])); k = 1.
                    while k < 2.2:
                        at = mid + way * (k + .03); other = at - blade * (GRIP if hands == 2 else hands) if left == 'shaft' else None
                        if np.linalg.norm(at - P[s + 'UpperArm']) > sum(body.long[s]) * .965 or other is not None and np.linalg.norm(other - P['leftUpperArm']) > sum(body.long['left']) * .985: break
                        k += .03
                    self.put(q, move, s, mid + way * (1 + (k - 1) * reach), blade, P[s + 'LowerArm'] - (P[s + 'UpperArm'] + P[s + 'Hand']) / 2 + [0, -.02, 0])
            if not drawn and (hands == 2 or weapon == 'riu'): self.fronted(q, move)
            if not drawn: self.looking(q, move, gaze)
            out.append((move, q))
        scene = keepout.Scene(body, [rig.world(q, move) for move, q in out], held, left, [GRIP if hands == 2 else hands if left == 'shaft' else 0. for *_, hands in poses])
        moves = scene.solve(loop, self.moves[start][after] if after is not None else None, self.moves[home][0] if home else None); arms = scene.arms(moves, np.arange(len(out)))
        if name: self.moves[name] = moves; self.left_over[name] = scene.deep(arms, np.arange(len(out)), True)
        for i, (move, q) in enumerate(out):
            for s in ('right', 'left'):
                g = arms[s]; rig.reach(q, move, s, g['W'][i], g['pole'][i], g['thumb'][i], g['finger'][i], True)
            m.fist(q, ('right',) if left == 'free' else ('left',) if holds == 'off' else ('left', 'right'))
        return out


#: How far a weapon goes below and above the hand, and how thick it is; the second is what the left hand has.
WEAPONS = {'tre': ((-.14, .91, .02),), 'iro': ((-.34, 1., .03),), 'cry': ((-.17, 1.02, .04),), 'anc': ((-.36, 1.14, .05),), 'fla': ((-.21, 1.12, .045),), 'fro': ((-.41, 1.16, .035),)}


#: How every sword goes places. `h` and `d` are where the right hand carries it and where the blade points; the rest shapes the
#: step. The second line of each is what differs for women.
SHOULDER = dict(h=(-.22, -.24, .20), d=(-.50, .62, -.60), elbow=(-.6, -1, -.1))
GAITS = {
    # bamboo: a student's steady advance behind the point
    'gtre_walk': (.84, 2, dict(legs='stride', wide=.03, drop=.03, lean=.05, swing=.10, h=(-.06, -.29, .29), d=(-.30, .80, .62)), dict(wide=.01)),
    'gtre_run': (.60, 1, dict(legs='jog', bounce=.7, drop=.02, stride=.80, lean=.30, swing=.22, h=(-.28, -.24, .16), d=(-.24, .84, .46), arm=.09, elbow=(-.5, -.5, -.8), bob=.02), dict(lean=.27)),
    # Nobody walks far with both hands on a sword: from here on the right one carries it and the left arm swings.
    # iron: a soldier, square and steady, the point low and ahead; at a run the blade trails
    'giro_walk': (.86, 1, dict(legs='stride', wide=.03, drop=.03, stride=1.10, lean=.05, swing=.18, sway=.012, h=(-.30, -.40, .08), d=(-.36, -.36, .86), arm=.10, elbow=(-.4, -.2, -1)), dict(wide=.01, drop=.02, sway=.02)),
    'giro_run': (.60, 1, dict(legs='jog', bounce=.7, drop=.03, stride=.82, lean=.36, swing=.24, h=(-.31, -.34, -.04), d=(-.44, -.10, -.89), arm=.09, elbow=(-.5, 0, -1), bob=.02), dict(lean=.32)),
    # crystal: a hunter, light on the feet, the blade trailing low behind
    'gcry_walk': (.88, 1, dict(legs='stride', wide=.01, drop=.03, stride=1.04, lean=.08, swing=.16, sway=.012, h=(-.27, -.42, .0), d=(-.40, -.34, -.85), arm=.09, bob=.018, elbow=(-.4, 0, -1)), dict(wide=.0, sway=.022)),
    'gcry_run': (.54, 1, dict(legs='dart', stride=.84, bounce=.7, drop=.05, lean=.62, swing=.20, turn=-.16, h=(-.31, -.30, -.16), d=(-.52, .06, -.85), arm=.05, elbow=(-.5, .1, -1)), dict(lean=.56)),
    # ancient: no hand can hold it up for long, so it lies on the shoulder; at a run its point drags over the ground behind
    'ganc_walk': (1.02, 1, dict(legs='stride', wide=.02, drop=.04, stride=1.10, lean=.03, swing=.24, sway=.040, bob=.02, tilt=.02, h=(-.17, -.15, .31), d=(-.44, .77, -.46)), dict(wide=.01, sway=.030, swing=.20)),
    'ganc_run': (.70, 1, dict(legs='jog', bounce=.8, drop=.06, stride=.80, lean=.52, swing=.16, turn=-.34, h=(-.31, -.38, -.18), d=(-.24, -.50, -.83), elbow=(-.4, .1, -1), bob=.0, tilt=.0), dict(lean=.46)),
    # flame: a warlord, chest out, the blade low beside; at a run both hands at the right hip, the fire flying out behind
    'gfla_walk': (.92, 1, dict(legs='stride', wide=.015, drop=.02, stride=1.12, lean=-.04, swing=.20, sway=.016, h=(-.29, -.42, .0), d=(-.44, -.38, -.81), arm=.08, elbow=(-.4, -.1, -1)), dict(wide=.0, sway=.026)),
    'gfla_run': (.60, 2, dict(legs='jog', bounce=.7, drop=.04, stride=.82, lean=.44, swing=.18, turn=-.42, h=(-.19, -.34, .16), d=(-.66, -.08, -.75), bob=.02), dict(lean=.40)),
    # frost: a duellist, upright and loose, the arm hanging and the blade trailing in line with it; at a run it streams behind
    'gfro_walk': (.90, 1, dict(legs='stride', wide=.01, drop=.0, stride=1.06, lean=.0, swing=.20, sway=.012, h=(-.24, -.43, -.02), d=(-.30, -.44, -.85), arm=.10, elbow=(-.35, -.2, -1)), dict(wide=.0, sway=.024)),
    'gfro_run': (.54, 1, dict(legs='dart', stride=.84, bounce=.7, drop=.04, lean=.58, swing=.26, turn=-.10, h=(-.30, -.32, -.18), d=(-.40, -.06, -.91), arm=.06, elbow=(-.35, .1, -1)), dict(lean=.52)),
}
FPS = 40  # a cut is over in a tenth of a second


#: Weapons whose edge leads the swing: how far round a blade looks the same again. A sabre and an axe have a back, a sword has not.
EDGED = {'iro': np.pi, 'cry': np.pi, 'anc': np.pi, 'fla': np.pi, 'fro': np.pi, 'khi': np.pi, 'riu': 2 * np.pi, 'dao': 2 * np.pi}


#: Where the edge of an axe looks while it is only held.
AHEAD = {'riu': np.array([0, -.3, 1.]), 'dao': np.array([0, -1., .3])}


#: Which hands turn what they hold, and the names of these tracks.
ROLLS = {'riu': (('roll', 'right'),), 'dao': (('roll', 'right'), ('offRoll', 'left'))}


def slid(weapon, by):
    """A weapon held this much further up its shaft."""
    low, high, thick, *head = weapon; return low - by, high - by, thick, *((a - by, b - by, wide) for a, b, wide in head)


def facing(m, rig, move, q, side, way):
    """How far what a hand holds has to be turned about its own length to look a certain way."""
    R, _ = rig.world({b: v for b, v in q.items() if b not in m.FINGERS}, move); hand = R[side + 'Hand']; return np.arctan2(-(way @ m.turn(hand, np.array([0, 1., 0]))), way @ m.turn(hand, np.array([-1., 0, 0])))


def edges(m, rig, move, q, long, link, hits, side, period, first, home=0.):
    """How far a weapon is turned about its own length in the hand, so that it strikes with the edge and not with the flat. As it
    has struck it stays, until it is lifted again after `link`."""
    n = len(move); at = np.linspace(0, long, n); tips, across, flat = [], [], []
    for i in range(n):
        R, P = rig.world({b: v[i] for b, v in q.items() if b not in m.FINGERS}, move[i]); hand = R[side + 'Hand']; tips.append(P[side + 'Hand'] + m.turn(hand, np.array([0, 0, .7]))); across.append(m.turn(hand, np.array([-1., 0, 0]))); flat.append(m.turn(hand, np.array([0, 1., 0])))
    way = np.gradient(np.array(tips), axis=0); keys = [(0., first)]
    for hit in hits:
        near = [i for i in range(n) if hit - .11 <= at[i] <= hit + .012]; x = sum(way[i] @ across[i] for i in near); z = sum(way[i] @ flat[i] for i in near)
        if np.hypot(x, z) < .08: continue  # a thrust has no edge
        fast = max(np.hypot(way[i] @ across[i], way[i] @ flat[i]) for i in near)
        for i in range(n):  # the wrist turns while the blade flies, so the edge is looked for in every moment of it
            x, z = way[i] @ across[i], way[i] @ flat[i]
            if not max(hit - .10, keys[-1][0] + .012) <= at[i] <= hit + .02 or np.hypot(x, z) < fast * .25: continue
            a = np.arctan2(-z, x); keys.append((at[i], keys[-1][1] + (a - keys[-1][1] + period / 2) % period - period / 2))
    last = home + round((keys[-1][1] - home) / period) * period; keys += [(link, keys[-1][1])] if keys[-1][0] + .01 < link else []; keys += [(long, last)] if keys[-1][0] + .02 < long else []
    t, a = np.array(keys).T; out = []
    for x in at:
        i = int(np.clip(np.searchsorted(t, x, 'right') - 1, 0, len(t) - 1)); j = min(i + 1, len(t) - 1); u = 0 if i == j else np.clip((x - t[i]) / max(t[j] - t[i], 1e-6), 0, 1); out.append(a[i] + (a[j] - a[i]) * u * u * (3 - 2 * u))
    return out


def pictures(m, rig, move, q, long, link):
    """The moments worth a picture, as shares of the blow: many while the blade flies, few while it rests. The one the next
    blow starts from is always among them."""
    n = len(move); hand, tip = [], []
    for i in range(n): R, P = rig.world({b: v[i] for b, v in q.items() if b not in m.FINGERS}, move[i]); hand.append(P['rightHand']); tip.append(P['rightHand'] + m.turn(R['rightHand'], np.array([0, 0, 1.])))
    way = np.r_[0, np.linalg.norm(np.diff(tip, axis=0), axis=1) + np.linalg.norm(np.diff(hand, axis=0), axis=1)]; dt = long / (n - 1); fine = np.where(np.linspace(0, long, n) <= link, .68, 1.0); cost = np.cumsum(np.clip(way / fine, dt / .15, dt / .036)); at = np.linspace(0, long, n); out = []
    for a, b in ((0, link), (link, long)):
        c0, c1 = np.interp((a, b), at, cost); k = max(2, round(c1 - c0)); out += [float(np.interp(c0 + (c1 - c0) * j / k, cost, at)) for j in range(k)]
    return [round(t / long, 3) for t in out] + [1]


def gaits(m, rig, libs, body, build, only=()):
    """Every way of walking and running with a weapon, for one build."""
    acted = Acted(m, rig, libs, body); out = {}
    for name, (long, hands, his, hers) in GAITS.items():
        if only and name[1:4] not in only: continue
        k = dict(his, **(hers if build == 'nu' else {})); free = () if k.pop('busy', 0) else {1: ('left',), 'off': ('right',)}.get(hands, ()); slide = k.pop('slide', 0.); n = round(long * m.FPS) + 1
        steps = [acted.gait(i / (n - 1) % 1, build, free=free, **k) for i in range(n)]
        out[f'{name}@{build}'] = whole(m, acted.settled([(acted.gripped(pose, .9) if name.startswith('gtre') and hands == 2 else pose, 0., hands) for pose in steps], name[1:4], .9, True, name, drawn=name.startswith('gtre') and hands == 2, slide=slide), long)
        if name[1:4] in AHEAD:
            c = out[f'{name}@{build}']; c.append({key: np.unwrap([facing(m, rig, c[1][i], {b: v[i] for b, v in c[2].items()}, side, np.array([0, -1., 0])) for i in range(n)]) for key, side in ROLLS.get(name[1:4], ROLLS['riu'])})
            if slide: c[-1]['slide'] = [slide, slide]
    return out


def whole(m, poses, long):
    """A clip made of finished poses, with every bone in it."""
    n = len(poses); out = {b: np.repeat(m.IDENTITY[None], n, 0) for b in m.PARENT}; out.update(m.relaxed(n))
    for i, (_, q) in enumerate(poses):
        for b, v in q.items(): out[b][i] = v
    return [long, np.array([move for move, _ in poses]), out]


def clips(m, rig, libs, body, only=()):
    """Every guard and blow on one body, as `name: [seconds, hips, bones]`, and for each blow its timing."""
    out, timing = {}, {}; acted = Acted(m, rig, libs, body)
    def cleared(name, clip, loop=False, home=None):
        long, move, q = clip; return whole(m, acted.settled([((move[i], {b: v[i] for b, v in q.items()}), 0., 2) for i in range(len(move))], 'tre', loop=loop, name=name, home=home, drawn=True), long)
    for name, (_, key) in GUARDS.items():
        if only and name[1:] not in only: continue
        k = dict(key, help=float(key['l'] is None)); k['l'] = None if key['l'] is None else np.asarray(key['l'], float)
        def stand(rig, q, t, k=k):
            w = m.wave(t); return pose_of(m, rig, q, dict(k, h=np.asarray(k['h']) + [0, .006 * w, 0]), w)
        out[name] = cleared(name, m.drawn(rig, 1.8, stand), True)
    for name, (long, guard, keys) in MOVES.items():
        if only and name[:3] not in only: continue
        rest = GUARDS[guard][1]; last = keys[-1][1]; way = [(0., rest), *sorted(keys, key=lambda k: k[0]), (1., dict(rest, yaw=last['yaw']))]
        out[name] = cleared(name, m.drawn(rig, long, lambda rig, q, t, way=way: pose_of(m, rig, q, between_keys(way, t))), home=guard); timing[name] = long, long * .8, [long * .8 * (.87 if name == 'tre3' else .75)]
    for name, (hands, *_) in STANCES.items():
        if only and name[1:] not in only: continue
        move, still = acted.guard(name); breathe = lambda w: (move + [0, .004 * w, 0], dict(still, chest=m.mul(still['chest'], m.turn_about('x', .014 * w)))); n = round(1.8 * m.FPS) + 1
        out[name] = whole(m, acted.settled([(breathe(m.wave(i / (n - 1))), 0., hands) for i in range(n)], name[1:], loop=True, name=name), 1.8)
        if name[1:] in AHEAD: out[name].append({key: np.unwrap([facing(m, rig, out[name][1][i], {b: v[i] for b, v in out[name][2].items()}, side, AHEAD[name[1:]]) for i in range(n)]) for key, side in ROLLS[name[1:]]})
    for name, (start, keys, link, long) in ACTED.items():
        if only and name[:3] not in only: continue
        n = round(long * FPS) + 1; poses = [acted.blow(name, long * i / (n - 1)) for i in range(n)]; after = round(ACTED[start][2] / ACTED[start][3] * (round(ACTED[start][3] * FPS))) if start in ACTED else None  # a blow of a chain goes on from the one before it
        out[name] = whole(m, acted.settled(poses, name[:3], name=name, start=start, after=after, home='g' + name[:3]), long); timing[name] = long, link, [k[0] for k in keys if len(k) > 3 and (k[3].get('snap') or k[3].get('hit'))]
        extra = {'apart': [p[2] for p in poses]} if any(p[2] != poses[0][2] for p in poses) else {}
        if name[:3] in EDGED:
            for key, side in (('roll', 'right'), *([('offRoll', 'left')] if name[:3] == 'dao' else [])):
                rest = [facing(m, rig, *(lambda c, i: (c[1][i], {b: v[i] for b, v in c[2].items()}))(out[name], i), side, AHEAD[name[:3]]) if name[:3] in AHEAD else 0. for i in (0, -1)]
                turns = edges(m, rig, *out[name][1:3], long, link, timing[name][2], side, EDGED[name[:3]], out[start][3].get(key, [0.] * 999)[after] if after is not None else rest[0], rest[1])
                if np.ptp(turns) > .02 or abs(turns[0]) > .02: extra[key] = turns
        out[name].append(extra)
    return out, {k: {'seconds': long, 'link': round(link, 3), 'hits': [round(t, 3) for t in hits], 'at': pictures(m, rig, *out[k][1:3], long, link)} for k, (long, link, hits) in timing.items()}
