"""Sword play: how every blade is held and what is done with it, as key poses the arms and legs are then solved for.

Places are in metres from the middle of the shoulders, for somebody looking along +Z with the left hand at +X. A key says
where the right hand is (`h`), where the blade points (`d`), what the left hand does (`l`: a place, or None to help on the
grip) and how the body stands. A blow starts and ends in the guard of its own sword.
"""
import numpy as np

# hand, blade, left hand, right and left foot (x, z), then how far the body sinks, leans, twists, shifts, turns round and leaps
PLAIN = dict(l=None, rf=(-.12, .17), lf=(.12, -.17), drop=.05, lean=.05, twist=0., shift=(0., 0.), yaw=0., air=0.)


def K(t, h, d, **more):
    assert not set(more) - set(PLAIN), more
    return t, dict(PLAIN, h=h, d=d, **more)


BACK = (.16, -.44, -.17)   # the free hand behind the back
WIDE = (.42, .02, -.06)    # and thrown out for balance
SEAL = (.03, -.13, .30)    # two fingers raised before the chest

GUARDS = {
    # wooden: both hands before the belly, the point up and ahead
    'gtre': K(0, (-.06, -.27, .30), (-.66, .80, .52)),
    # iron: one hand, the blade low and out, the other hand behind the back
    'giro': K(0, (-.35, -.33, .13), (-.62, -.30, .72), l=BACK, drop=.03, twist=-.15),
    # crystal: low, the blade drawn back at the left hip, ready to flash out
    'gcry': K(0, (.08, -.42, .17), (.72, -.22, -.66), l=(.22, -.42, .10), drop=.13, lean=.20, twist=.42, rf=(-.12, .27), lf=(.13, -.24)),
    # ancient: the great sword over the right shoulder, the left hand on the hip
    'ganc': K(0, (-.21, -.15, .20), (-.36, .62, -.70), l=(.27, -.43, .02), drop=.03, twist=-.12, rf=(-.19, -.06), lf=(.17, .12)),
    # flame: both hands beside the ear, the blade straight up, wide and heavy on the feet
    'gfla': K(0, (-.25, -.05, .13), (-.24, 1., -.16), drop=.11, lean=.08, twist=-.35, rf=(-.20, -.20), lf=(.18, .22)),
    # frost: the blade upright behind the arm, two fingers raised
    'gfro': K(0, (-.30, -.36, -.06), (-.20, 1., -.22), l=SEAL, drop=.02, lean=0., twist=.12, rf=(-.07, -.05), lf=(.07, .10)),
}
LUNGE = dict(rf=(-.12, .48), lf=(.13, -.30), drop=.15, shift=(0., .13))

#: name: (seconds, guard, keys)
MOVES = {
    'tre1': (.46, 'gtre', [K(.30, (-.05, .34, .05), (-.16, .50, -.86), lean=-.08, drop=.03), K(.50, (-.01, -.08, .44), (0, .12, 1), lean=.20, drop=.10, rf=(-.12, .32)), K(.64, (.02, -.36, .34), (.08, -.66, .74), lean=.26, drop=.12, rf=(-.12, .32))]),
    'tre2': (.46, 'gtre', [K(.28, (-.32, .02, .08), (-.80, .36, -.50), twist=-.55), K(.48, (-.02, -.10, .45), (-.10, 0, 1), lean=.14, drop=.09), K(.64, (.28, -.16, .24), (.96, -.12, .10), twist=.55, lean=.14, drop=.10)]),
    'tre3': (.68, 'gtre', [K(.32, (-.26, -.22, -.04), (.10, .06, 1), twist=-.60, shift=(0, -.07), drop=.10), K(.50, (-.04, -.07, .48), (.02, .02, 1), lean=.24, twist=.15, **LUNGE), K(.74, (-.04, -.08, .48), (.02, .02, 1), lean=.24, twist=.15, **LUNGE)]),

    'iro1': (.42, 'giro', [K(.26, (-.34, .30, .02), (-.50, .82, -.32), l=(.30, -.10, .26), twist=-.45), K(.45, (-.04, .02, .47), (.25, .10, 1), l=WIDE, lean=.16, drop=.09), K(.62, (.26, -.34, .26), (.82, -.55, .24), l=WIDE, twist=.45, lean=.20, drop=.11)]),
    'iro2': (.42, 'giro', [K(.24, (.26, -.28, .18), (.74, -.46, -.40), l=WIDE, twist=.55, drop=.10), K(.44, (-.02, -.05, .47), (-.05, .05, 1), l=WIDE, drop=.08), K(.62, (-.44, .18, .18), (-.86, .50, .06), l=BACK, twist=-.55, lean=-.04, drop=.05)]),
    'iro3': (.56, 'giro', [K(.30, (-.30, -.16, -.10), (.08, .06, 1), l=(.10, -.06, .40), twist=-.65, drop=.10), K(.48, (-.06, .0, .49), (.02, 0, 1), l=(.36, .05, -.32), twist=.30, lean=.22, **LUNGE), K(.72, (-.06, .0, .49), (.02, 0, 1), l=(.36, .05, -.32), twist=.30, lean=.22, **LUNGE)]),
    'iro4': (.84, 'giro', [K(.18, (-.40, -.10, -.12), (-.86, .10, -.50), l=(.20, -.10, .30), twist=-.5, drop=.12), K(.38, (-.47, -.05, .10), (-1, .06, -.16), l=WIDE, yaw=.30, drop=.10), K(.72, (-.47, -.05, .10), (-1, .06, -.10), l=WIDE, yaw=.98, drop=.08), K(.82, (-.36, -.16, .26), (-.72, -.10, .70), l=WIDE, yaw=1., drop=.10, lean=.10)]),

    'cry1': (.44, 'gcry', [K(.26, (.10, -.28, .30), (.96, .02, .20), l=(.24, -.40, .06), twist=.45, drop=.13), K(.40, (-.16, -.14, .45), (-.16, .06, 1), l=(.30, -.32, -.10), drop=.13, lean=.16), K(.54, (-.47, -.04, .14), (-1, .12, -.12), l=(.34, -.28, -.18), twist=-.60, drop=.13), K(.72, (-.47, -.02, .10), (-.94, .20, -.26), l=(.34, -.28, -.18), twist=-.66, drop=.12)]),
    'cry2': (.44, 'gcry', [K(.24, (-.32, -.46, .08), (-.56, -.66, .22), l=(.28, -.24, .16), drop=.20, lean=.24, twist=-.30), K(.46, (-.04, .02, .47), (.02, .30, 1), l=WIDE, drop=.08), K(.62, (.16, .37, .18), (.56, .82, -.14), l=WIDE, drop=.01, lean=-.12, twist=.35)]),
    'cry3': (.60, 'gcry', [K(.14, (-.30, .28, .06), (-.52, .80, -.30), l=WIDE, twist=-.35), K(.31, (.25, -.30, .30), (.84, -.48, .26), l=WIDE, twist=.45, drop=.12, lean=.16), K(.48, (.28, .27, .10), (.60, .76, -.26), l=(.30, -.30, -.10), twist=.35), K(.66, (-.32, -.31, .28), (-.86, -.44, .28), l=(.30, -.30, -.10), twist=-.45, drop=.13, lean=.18)]),
    'cry4': (.54, 'gcry', [K(.28, (-.38, -.38, -.02), (-.90, -.18, -.40), l=(.24, -.20, .22), twist=-.60, drop=.26, lean=.20, rf=(-.16, .30), lf=(.20, -.30)), K(.48, (-.02, -.46, .42), (0, -.22, 1), l=WIDE, drop=.28, lean=.28, rf=(-.16, .30), lf=(.20, -.30)), K(.64, (.34, -.40, .18), (1, -.12, -.04), l=WIDE, twist=.60, drop=.27, lean=.22, rf=(-.16, .30), lf=(.20, -.30))]),
    'cry5': (.92, 'gcry', [K(.16, (-.10, -.44, -.02), (-.40, -.30, -.86), l=(.20, -.20, .28), twist=-.5, drop=.24, lean=.22), K(.36, (-.42, .14, .10), (-.90, .40, -.10), l=WIDE, yaw=.35, air=.17, drop=0), K(.54, (-.45, .02, .12), (-1, .04, -.10), l=WIDE, yaw=.82, air=.15, drop=.02), K(.70, (-.26, -.34, .32), (-.70, -.52, .52), l=(.36, .06, -.26), yaw=1., drop=.24, lean=.26, rf=(-.14, .36), lf=(.18, -.32)), K(.84, (-.26, -.34, .32), (-.70, -.52, .52), l=(.36, .06, -.26), yaw=1., drop=.24, lean=.26, rf=(-.14, .36), lf=(.18, -.32))]),

    'anc1': (.60, 'ganc', [K(.24, (-.24, .24, -.02), (-.34, .56, -.78), twist=-.60, lean=-.12), K(.46, (-.02, -.06, .45), (-.10, .16, 1), lean=.28, drop=.12, rf=(-.16, .32)), K(.58, (.20, -.42, .28), (.68, -.58, .46), twist=.40, lean=.34, drop=.17, rf=(-.16, .32)), K(.76, (.20, -.43, .28), (.68, -.60, .44), twist=.40, lean=.34, drop=.17, rf=(-.16, .32))]),
    'anc2': (.60, 'ganc', [K(.28, (.30, -.14, .10), (.90, .06, -.46), twist=.70, drop=.10), K(.48, (0, -.14, .45), (.08, 0, 1), drop=.12, lean=.14), K(.62, (-.34, -.10, .22), (-1, .10, -.02), twist=-.70, drop=.12, lean=.10), K(.76, (-.34, -.08, .18), (-.96, .16, -.20), twist=-.76, drop=.11, lean=.08)]),
    'anc3': (.66, 'ganc', [K(.30, (-.18, -.45, .02), (-.44, -.52, -.74), twist=-.45, drop=.22, lean=.32), K(.50, (0, -.10, .46), (0, .20, 1), drop=.10, lean=.10, rf=(-.16, .30)), K(.64, (.03, .37, .18), (.18, .90, -.38), drop=0, lean=-.16, rf=(-.16, .30)), K(.78, (.03, .38, .16), (.18, .88, -.44), drop=0, lean=-.17, rf=(-.16, .30))]),
    'anc4': (.82, 'ganc', [K(.20, (0, .10, .24), (-.10, .90, -.40), drop=.22, lean=.16), K(.40, (0, .40, .04), (0, .50, -.86), air=.26, drop=0, lean=-.16), K(.54, (0, .02, .46), (0, .16, 1), air=.06, lean=.24), K(.62, (0, -.42, .36), (0, -.50, .86), drop=.27, lean=.40, rf=(-.18, .34), lf=(.18, -.26)), K(.82, (0, -.42, .36), (0, -.52, .86), drop=.27, lean=.40, rf=(-.18, .34), lf=(.18, -.26))]),
    'anc5': (1.16, 'ganc', [K(.12, (-.34, -.10, -.10), (-.86, .10, -.50), twist=-.60, drop=.14), K(.28, (-.36, -.10, .22), (-1, .02, .10), yaw=.45, drop=.13), K(.46, (-.36, -.08, .22), (-1, .04, .10), yaw=1.05, drop=.10), K(.60, (-.04, .38, .04), (-.10, .48, -.86), yaw=1., air=.18, drop=0, lean=-.14), K(.71, (0, -.42, .36), (0, -.50, .86), yaw=1., drop=.28, lean=.42, rf=(-.18, .36), lf=(.18, -.28)), K(.88, (0, -.42, .36), (0, -.52, .86), yaw=1., drop=.28, lean=.42, rf=(-.18, .36), lf=(.18, -.28))]),

    'fla1': (.44, 'gfla', [K(.24, (-.28, .24, -.02), (-.40, .66, -.62), twist=-.60, lean=-.08, drop=.08), K(.44, (-.02, -.04, .46), (.05, .10, 1), lean=.24, drop=.13, rf=(-.16, .32)), K(.60, (.26, -.38, .26), (.82, -.54, .24), twist=.50, lean=.28, drop=.16, rf=(-.16, .32))]),
    'fla2': (.44, 'gfla', [K(.22, (.26, -.40, .16), (.70, -.60, -.34), twist=.60, drop=.18, lean=.20, rf=(-.16, .32)), K(.44, (-.02, .0, .46), (-.05, .26, 1), drop=.10), K(.60, (-.34, .30, .10), (-.70, .72, -.12), twist=-.60, lean=-.12, drop=.04)]),
    'fla3': (.62, 'gfla', [K(.20, (-.34, -.20, -.06), (-.90, -.10, -.44), twist=-.60, drop=.20, lean=.16), K(.42, (-.36, -.26, .24), (-1, -.14, .10), yaw=.42, drop=.21, lean=.16), K(.70, (-.36, -.22, .24), (-1, -.04, .10), yaw=.98, drop=.18, lean=.16), K(.80, (.10, -.20, .40), (.55, -.10, .84), yaw=1., drop=.16, lean=.18)]),
    'fla4': (.50, 'gfla', [K(.28, (-.02, .39, .02), (-.05, .40, -.90), lean=-.16, drop=.02), K(.46, (0, 0, .46), (0, .14, 1), lean=.26, drop=.13, rf=(-.16, .34)), K(.58, (0, -.40, .34), (.04, -.58, .80), lean=.36, drop=.20, rf=(-.16, .34)), K(.74, (0, -.40, .34), (.04, -.60, .78), lean=.36, drop=.20, rf=(-.16, .34))]),
    'fla5': (.88, 'gfla', [K(.16, (-.30, -.34, -.02), (-.70, -.30, -.64), twist=-.60, drop=.24, lean=.20), K(.34, (-.34, .20, .12), (-.86, .50, -.10), yaw=.40, air=.24, drop=0), K(.50, (-.10, .38, .06), (-.20, .62, -.74), yaw=1., air=.26, drop=0, lean=-.12), K(.62, (0, -.40, .36), (0, -.52, .86), yaw=1., drop=.28, lean=.42, rf=(-.20, .34), lf=(.18, -.30)), K(.82, (0, -.40, .36), (0, -.54, .84), yaw=1., drop=.28, lean=.42, rf=(-.20, .34), lf=(.18, -.30))]),
    'fla6': (1.04, 'gfla', [K(.20, (-.22, -.46, -.10), (-.34, -.46, -.82), twist=-.65, drop=.28, lean=.34, shift=(0, -.06)), K(.34, (-.22, -.46, -.04), (-.40, -.50, -.76), twist=-.60, drop=.28, lean=.36, shift=(0, .02)), K(.48, (0, -.06, .46), (0, .10, 1), drop=.12, lean=.10, shift=(0, .12), rf=(-.16, .36)), K(.58, (.05, .40, .12), (.16, .92, -.30), air=.24, drop=0, lean=-.18, shift=(0, .14)), K(.74, (.05, .40, .10), (.20, .86, -.44), air=.16, drop=0, lean=-.18, shift=(0, .14))]),
    'fla7': (2.40, 'gfla', [K(.10, (-.06, -.20, .32), (-.10, 1, .10), drop=.10), K(.26, (-.03, .42, .08), (-.04, 1, -.04), lean=-.10, drop=0), K(.42, (-.03, .43, .06), (.05, 1, -.10), lean=-.12, drop=0), K(.47, (-.10, .38, .10), (-.90, .40, .10), yaw=.0, drop=.04), K(.55, (-.10, .38, .10), (-.90, .36, .10), yaw=1., drop=.04), K(.63, (-.10, .38, .10), (-.90, .40, -.20), yaw=2., drop=.16, lean=.06), K(.70, (-.02, .41, .02), (0, .44, -.90), yaw=2., air=.42, lean=-.20, drop=0), K(.755, (0, .02, .46), (0, .14, 1), yaw=2., air=.10, lean=.24), K(.785, (0, -.42, .35), (0, -.55, .84), yaw=2., drop=.33, lean=.46, rf=(-.22, .36), lf=(.20, -.32)), K(.94, (0, -.42, .35), (0, -.56, .83), yaw=2., drop=.33, lean=.46, rf=(-.22, .36), lf=(.20, -.32))]),

    'fro1': (.42, 'gfro', [K(.28, (-.30, -.06, -.12), (.10, .04, 1), l=(.08, -.02, .42), twist=-.60, drop=.08), K(.46, (-.06, .03, .49), (.02, .02, 1), l=(.40, .10, -.26), twist=.30, lean=.18, rf=(-.10, .44), lf=(.10, -.28), drop=.13, shift=(0, .12)), K(.68, (-.06, .03, .49), (.02, .02, 1), l=(.40, .10, -.26), twist=.30, lean=.18, rf=(-.10, .44), lf=(.10, -.28), drop=.13, shift=(0, .12))]),
    'fro2': (.60, 'gfro', [K(.12, (-.34, .04, .22), (-.30, .90, .30), l=BACK), K(.24, (-.34, .06, .22), (-.30, -.10, 1), l=BACK), K(.36, (-.34, .04, .20), (-.30, -.95, .0), l=BACK), K(.48, (-.34, .08, .16), (-.36, .20, -.92), l=BACK, twist=-.30), K(.60, (-.24, .28, .10), (-.36, .90, -.20), l=BACK, twist=-.30), K(.76, (.16, -.24, .38), (.70, -.42, .60), l=WIDE, twist=.40, lean=.16, drop=.10)]),
    'fro3': (.44, 'gfro', [K(.24, (.24, -.04, .24), (.96, .16, -.10), l=(.32, -.24, .10), twist=.55, drop=.06), K(.44, (-.14, .02, .46), (-.10, .06, 1), l=WIDE, drop=.06), K(.60, (-.48, .10, .08), (-1, .22, -.08), l=(.46, .14, .02), twist=-.45, lean=-.04, drop=.05)]),
    'fro4': (.70, 'gfro', [K(.18, (-.38, -.40, -.06), (-.90, -.20, -.40), l=SEAL, twist=-.5, drop=.28, lean=.20, rf=(-.20, .24), lf=(.24, -.24)), K(.40, (-.42, -.42, .14), (-1, -.16, .0), l=WIDE, yaw=.38, drop=.30, lean=.20, rf=(-.20, .24), lf=(.24, -.24)), K(.70, (-.42, -.36, .14), (-1, -.06, .0), l=WIDE, yaw=.98, drop=.24, lean=.14), K(.80, (-.36, -.24, .26), (-.84, .06, .54), l=WIDE, yaw=1., drop=.14)]),
    'fro5': (.54, 'gfro', [K(.22, (-.24, -.46, .16), (-.46, -.76, .36), l=(.26, -.26, .20), drop=.20, lean=.22), K(.42, (-.04, .08, .47), (.0, .40, .92), l=WIDE, air=.10, drop=0), K(.56, (.02, .43, .12), (.16, .98, -.14), l=(.30, -.44, -.10), air=.16, drop=0, lean=-.12), K(.72, (.02, .43, .12), (.18, .96, -.22), l=(.30, -.44, -.10), air=.08, drop=0, lean=-.12)]),
    'fro6': (.80, 'gfro', [K(.16, (-.20, -.10, .34), (-.30, .20, .92), l=SEAL, twist=.30, drop=.08), K(.40, (-.20, -.06, .10), (-.30, .10, -.94), l=SEAL, yaw=.50, drop=.16, lean=.06), K(.58, (-.16, -.04, .18), (.0, .04, 1), l=(.08, 0, .40), yaw=.92, drop=.14), K(.68, (-.05, .04, .49), (.02, 0, 1), l=(.38, .12, -.30), yaw=1., twist=.30, lean=.24, **LUNGE), K(.84, (-.05, .04, .49), (.02, 0, 1), l=(.38, .12, -.30), yaw=1., twist=.30, lean=.24, **LUNGE)]),
    'fro7': (1.10, 'gfro', [K(.10, (-.30, -.04, -.08), (.08, .04, 1), l=(.10, 0, .40), twist=-.55, drop=.10), *[K(.10 + .13 * n + .065, (-.05 + side, .05 + up, .48), (.02 + side * 1.4, up * 1.4, 1), l=(.36, .06, -.24), twist=.20, lean=.16, drop=.11, rf=(-.10, .34), lf=(.10, -.24), shift=(0, .07 + .012 * n)) for n, (side, up) in enumerate(((0, 0), (-.13, .14), (.14, .10), (-.11, -.15), (.12, -.13)))], *[K(.10 + .13 * n + .13, (-.24, -.04, .10), (.06, .04, 1), l=(.20, .02, .10), twist=-.25, lean=.08, drop=.10, rf=(-.10, .34), lf=(.10, -.24), shift=(0, .07 + .012 * n)) for n in range(4)], K(.86, (-.05, .03, .49), (.02, .02, 1), l=(.40, .12, -.28), twist=.30, lean=.24, **LUNGE)]),
    'fro8': (2.70, 'gfro', [K(.10, (-.06, -.22, .34), (-.03, 1, .06), l=(.10, -.14, .32), drop=0, lean=0), K(.24, (-.06, -.20, .34), (-.03, 1, .06), l=(.05, -.02, .34), drop=0, lean=0), K(.38, (-.34, .14, .12), (-.46, .88, .0), l=(.36, .12, .12), air=.12, drop=0, lean=-.06), K(.54, (-.05, .44, .06), (-.03, 1, -.03), l=(.05, .10, .36), air=.30, drop=0, lean=-.10), K(.66, (-.05, .44, .06), (-.03, 1, -.03), l=(.05, .10, .36), air=.32, drop=0, lean=-.10), K(.73, (-.05, .06, .49), (0, .02, 1), l=(.40, .10, -.24), air=.24, drop=0, lean=.14, twist=.25), K(.90, (-.05, .05, .49), (0, -.02, 1), l=(.40, .10, -.24), air=.10, drop=.02, lean=.12, twist=.25)]),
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


def clips(m, rig):
    """Every guard and blow on one body, as `name: [seconds, hips, bones]`."""
    out = {}
    for name, (_, key) in GUARDS.items():
        k = dict(key, help=float(key['l'] is None)); k['l'] = None if key['l'] is None else np.asarray(key['l'], float)
        def stand(rig, q, t, k=k):
            w = m.wave(t); return pose_of(m, rig, q, dict(k, h=np.asarray(k['h']) + [0, .006 * w, 0]), w)
        out[name] = m.drawn(rig, 1.8, stand)
    for name, (long, guard, keys) in MOVES.items():
        rest = GUARDS[guard][1]; last = keys[-1][1]; way = [(0., rest), *sorted(keys, key=lambda k: k[0]), (1., dict(rest, yaw=last['yaw']))]
        out[name] = m.drawn(rig, long, lambda rig, q, t, way=way: pose_of(m, rig, q, between_keys(way, t)))
    return out
