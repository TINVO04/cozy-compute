"""What is not a sword: spear, great axe, twin sabres, sword and shield, staff and bow. Like the blades in `sword.py`, whose
tables this file adds to, every one of them is acted: whole blows of clips made for that very weapon, sped up where they strike
and held where they have struck. Names are the first letters of what they are called in the game: `thu`ong, `riu`, `dao`,
`khi`en, `tru`ong, `cun`g.

A key is (second, source, moment, more). In `more`, `far` says how far the arms are stretched, up to 1, `snap` that the way
there gathers speed, and `r` and `l` lead a hand: where it goes, in metres from the middle of the shoulders, where the thing in
it points, and where the elbow goes.
"""
import numpy as np

import sword

sword.SOURCES.update({
    'sp': ('spear-thrust', None), 'sc': ('staff-combo', None), 'wheel': ('staff-spin', None), 'pole': ('polearm-idle', None), 'prun': ('polearm-run', None),
    'wide': ('two-handed-horizontal-swing', None), 'leap': ('jump-attack', None), 'whirl': ('km', 'Melee_2H_Attack_Spin'),
    'duo': ('dual-wield-combo', None), 'cross': ('dual-wield-cross-slash', None), 'fan': ('km', 'Melee_Dualwield_Attack_Slice'),
    'brace': ('idle-shield', None), 'bash': (2, 'Shield_OneShot'), 'ram': (2, 'Shield_Dash_RM'), 'poke': ('km', 'Melee_Block_Attack'), 'slash': ('one-hand-slash-combo', None), 'hop': ('km', 'Melee_1H_Attack_Jump_Chop'),
    'bolt': ('kr', 'Ranged_Magic_Shoot'), 'raise': ('kr', 'Ranged_Magic_Raise'), 'summon': ('kr', 'Ranged_Magic_Summon'), 'palm': (1, 'Spell_Simple_Shoot'),
    'bow': ('kr', 'Ranged_Bow_Idle'), 'draw_': ('kr', 'Ranged_Bow_Draw'), 'loose': ('kr', 'Ranged_Bow_Release'), 'drawup': ('kr', 'Ranged_Bow_Draw_Up'), 'looseup': ('kr', 'Ranged_Bow_Release_Up'), 'bowrun': ('kv', 'Running_HoldingBow'),
    'amble': ('walk-relaxed', None), 'swagger': ('walk-large', None), 'creep': ('walk-stealth', None),
})
sword.LINED.update({'sp', 'sc', 'prun'})
sword.LEANS.update({'fan': .35, 'duo': .7, 'poke': .5, 'hop': .6, 'looseup': .5})
sword.STEPS.update({'amble', 'swagger', 'creep', 'prun', 'bowrun'})
sword.WEAPONS.update({'thu': ((-.67, 1.48, .02),), 'riu': ((-.47, .84, .02, (.30, .84, .16)),), 'dao': ((-.27, .79, .03), (-.27, .79, .03)), 'khi': ((-.14, .74, .03),), 'tru': ((-.84, .98, .02, (.65, .98, .10)),), 'cun': (None, (-.6, .6, .012)),
    'gam': ((-.12, .36, .02),), 'boo': ((-.10, .40, .03),), 'xic': ((-.22, .34, .02),), 'chu': ((-.26, .62, .022, (.40, .62, .09)),), 'roi': ((-.12, .22, .02),), 'dua': ((-.08, .38, .012),)})
sword.EDGED['gam'] = np.pi

far = lambda k=1., **more: dict(more, far=k)
snap = lambda k=1., **more: dict(more, far=k, snap=1)
#: The left arm behind a shield, its middle at this place: the forearm lies across, the back of the hand looks ahead. `out` opens it to the left.
SHIELD = lambda x, y, z, out=0.: ((x, y, z), (0, 1, .05), (1, -.5, -.1 - out), (-1, 0, .25 + 1.6 * out))
#: An archer's arms: the bow upright in the left hand, the right one on the string or just off it.
AIM = dict(l=((.05, .03, .60), (.10, 1, 0), (1, -.5, 0)), r=((-.05, .05, .05), (0, .95, .25), (-.8, .35, -.7)))
OFF = dict(l=((.05, .03, .60), (.10, 1, .04), (1, -.5, 0)), r=((-.16, .06, -.20), (0, .85, .45), (-.8, .2, -.7)))
NOCK = dict(l=((.14, -.12, .46), (.22, .95, .10), (1, -.6, 0)), r=((.02, -.12, .30), (0, .8, .5), (-1, -.4, -.2)))
#: How the hands hold: a number is how far down the handle the left one is (less than nothing: up the shaft), `each` means every hand has its own.
STANCES = {
    'gthu': (-.38, [('sp', 0, 1.)], dict(r=((-.25, -.23, .08), (.50, .16, .85)))), 'griu': (.27, [('slam', 0, 1.)], dict(r=((-.16, -.24, .27), (-.32, .74, .52)))), 'gdao': ('each', [('duo', 0, 1.)], dict(r=((-.31, -.27, .17), (-.62, .36, .70), (-.7, -.6, -.7)), l=((.31, -.31, .13), (.62, .22, .75), (.7, -.6, -.7)))),
    'gkhi': ('each', [('brace', 0, 1.)], dict(l=SHIELD(.15, -.21, .32), r=((-.32, -.32, .12), (-.30, .52, .80)))), 'gtru': (1, [('pole', 0, 1.)]),
    'gcun': ('off', [('bow', 0, 1.)], dict(l=((.31, -.34, .20), (-.06, .97, .22)), r=((-.23, -.44, .05), (.1, -.2, 1), (-.4, -.2, -1)))),
    # one hand: a dagger low before the body, a boomerang by the ear, flail and mace held up beside the head, whip and wand ready ahead
    'ggam': (1, [('idle', 0, 1.)], dict(r=((-.23, -.18, .30), (-.62, .58, .53)))), 'gboo': (1, [('idle', 0, 1.)], dict(r=((-.31, -.10, .16), (-.34, .92, -.10)))),
    'gxic': (1, [('idle', 0, 1.)], dict(r=((-.29, -.16, .22), (-.42, .82, .38)))), 'gchu': (1, [('idle', 0, 1.)], dict(r=((-.26, -.16, .24), (-.42, .86, -.28)))),
    'groi': (1, [('idle', 0, 1.)], dict(r=((-.36, -.16, .04), (-.50, .30, -.80)))), 'gdua': (1, [('idle', 0, 1.)], dict(r=((-.21, -.13, .34), (-.50, .76, .42)))),
}
#: Twin sabres held out like wings, over the head together, and where they come down together.
PAIR = lambda x, y, z, a, b, c: dict(r=((-x, y, z), (-a, b, c)), l=((x, y, z), (a, b, c)))
WINGS, RAISED, FELLED = PAIR(.44, -.05, .17, .93, .04, .36), PAIR(.25, .20, .24, .28, .84, -.46), PAIR(.13, -.25, .42, .16, -.42, .89)
DRAWN_BACK = dict(r=((-.29, -.22, -.12), (.20, .06, 1), (-.6, -.5, -1)), grip=-.52)
RUN_THROUGH = dict(r=((-.17, -.10, .36), (.17, .02, 1)), grip=-.20)
#: A thrower's arm: behind the ear, let go, open and waiting, and closed again.
COCKED, THROWN = dict(r=((-.36, .14, -.10), (-.30, .90, -.30))), dict(r=((-.10, .0, .50), (.06, .20, .98)))
#: A dagger that nobody sees coming.
HIDDEN = dict(r=((-.36, -.24, -.18), (-.30, -.10, -.95)))
WAITS, CAUGHT = dict(r=((-.20, -.04, .44), (-.20, .72, .66))), dict(r=((-.24, -.08, .36), (-.26, .88, .38)))
#: A thrower's hand that calls the thing back, and a flail whirled over the head, a quarter of the circle at a time.
CALLS = dict(r=((-.22, .30, .20), (-.14, .92, .36)))
ROUND = (((-.10, .32, .16), (.10, .80, .55)), ((-.12, .33, .04), (.45, .82, -.20)), ((-.24, .32, .02), (-.20, .84, -.50)), ((-.20, .30, .14), (-.40, .84, .30)))
WHIRL = lambda t, by, n: [(round(t + i * by, 3), 'raise', .60 + .35 * i / (n - 1), dict(r=ROUND[i % 4])) for i in range(n)]
ACTED = {
    # spear: a thrust that slides through the leading hand, a blow from above, a rip upwards, two thrusts, a spin into a lunge
    'thu1': ('gthu', [(.12, 'sc', .82, DRAWN_BACK), (.21, 'sc', 1.20, snap(0, **RUN_THROUGH)), (.33, 'sc', 1.33, RUN_THROUGH)], .28, .70),
    'thu2': ('thu1', [(.17, 'slam', .46, dict(r=((-.21, -.04, .20), (-.14, .92, -.36)), grip=-.36)), (.30, 'slam', .82, dict(snap=1, r=((-.20, -.22, .12), (.12, -.16, .98)), grip=-.24)), (.44, 'slam', 1.0, dict(r=((-.20, -.25, .12), (.12, -.30, .95)), grip=-.24))], .36, .82),
    'thu3': ('thu2', [(.10, 'sc', .28, dict(r=((-.16, -.31, .24), (.26, -.62, .74)))), (.22, 'sc', .55, dict(snap=1, r=((-.17, -.02, .34), (-.16, .72, .68)))), (.34, 'sc', .60, dict(r=((-.18, .0, .32), (-.24, .80, .55))))], .29, .72),
    'thu4': ('thu3', [(.10, 'sc', .82, DRAWN_BACK), (.18, 'sc', 1.20, snap(0, **RUN_THROUGH)), (.23, 'sc', 1.24, RUN_THROUGH), (.33, 'sp', .30, DRAWN_BACK), (.42, 'sp', .44, snap(0, **RUN_THROUGH)), (.56, 'sp', .50, RUN_THROUGH)], .50, .94),
    'thu5': ('gthu', [(.14, 'whirl', .50, dict(grip=-.34)), (.44, 'whirl', 1.18, dict(grip=-.34, hit=1)), (.56, 'whirl', 1.52, dict(grip=-.34)), (.70, 'sp', .29, DRAWN_BACK), (.76, 'sp', .30, DRAWN_BACK), (.85, 'sp', .44, snap(0, **RUN_THROUGH)), (1.12, 'sp', .50, RUN_THROUGH)], .96, 1.44),
    'thu6': ('gthu', [(.16, 'whirl', .50, dict(grip=-.34)), (.54, 'whirl', 1.52, dict(grip=-.34)), (.74, 'whirl', .50, dict(grip=-.34)), (1.10, 'whirl', 1.52, dict(grip=-.34)), (1.32, 'leap', .50), (1.60, 'leap', .92, dict(r=((-.20, .30, .02), (.04, -.45, .9)), grip=-.30)), (1.70, 'leap', .98, dict(r=((-.20, .32, .02), (.04, -.55, .85)), grip=-.30)), (1.84, 'leap', 1.31, dict(snap=1, r=((-.06, -.20, .34), (.03, -.62, .78)), grip=-.24)), (2.30, 'leap', 1.45, dict(r=((-.06, -.20, .34), (.03, -.62, .78)), grip=-.24))], 2.30, 2.72),
    # axe: swung from the hips round the body, back again, a full turn, and a fall from above that ends on one knee
    'riu1': ('griu', [(.24, 'wide', .33), (.32, 'wide', .36), (.47, 'wide', .72, snap()), (.62, 'wide', .84, far(.8))], .54, 1.06),
    'riu2': ('riu1', [(.18, '~wide', .33, dict(r=((.10, -.36, .28), (.66, -.44, .60)))), (.26, '~wide', .36, dict(r=((.11, -.37, .27), (.68, -.48, .55)))), (.42, '~wide', .72, dict(snap=1, r=((-.08, -.10, .44), (-.10, .28, .95)))), (.56, '~wide', .84, dict(r=((-.20, .02, .33), (-.52, .82, .24))))], .52, 1.06),
    'riu3': ('riu2', [(.18, 'whirl', .50, dict(r=((-.20, -.18, .30), (-.90, .12, -.10)))), (.50, 'whirl', 1.18, dict(hit=1, r=((-.02, -.20, .42), (.30, -.02, .95)))), (.64, 'whirl', 1.52, dict(r=((.08, -.22, .38), (.88, -.06, .46)))), (.78, 'whirl', 1.74, dict(r=((.06, -.24, .34), (.80, .05, .60))))], .70, 1.22),
    'riu4': ('griu', [(.32, 'slam', .40), (.50, 'slam', .48), (.66, 'slam', .82, snap()), (1.08, 'slam', 1.05, far())], .92, 1.52),
    'riu5': ('griu', [(.40, 'slam', .45), (1.10, 'slam', .48), (1.32, 'leap', .50, dict(r=((-.18, .02, .32), (-.30, .90, -.10)))), (1.60, 'leap', .92, dict(r=((-.12, .22, .33), (-.16, .88, -.44)))), (1.70, 'leap', .98, dict(r=((-.12, .24, .33), (-.16, .86, -.48)))), (1.86, 'slam', .82, snap()), (2.36, 'slam', 1.05, far())], 2.36, 2.80),
    # twin sabres: one side, the other side, both crossed, a stab and a whirl; the strong one leaps and brings both down
    'dao1': ('gdao', [(.09, 'sweep', .17), (.20, 'sweep', .33, snap()), (.30, 'sweep', .42, far())], .24, .64),
    'dao2': ('dao1', [(.10, '=sweep', .17), (.21, '=sweep', .33, snap()), (.31, '=sweep', .42, far())], .25, .66),
    'dao3': ('dao2', [(.12, 'cross', .26), (.16, 'cross', .32), (.28, 'cross', .64, snap()), (.42, 'cross', .72, far())], .34, .78),
    'dao4': ('dao3', [(.12, 'turn', .12), (.34, 'turn', .55, dict(hit=1)), (.47, 'turn', .77, snap()), (.66, 'turn', .98, far())], .58, 1.06),
    'dao5': ('gdao', [(.14, 'turn', .12), (.40, 'turn', .55), (.56, 'leap', .92, RAISED), (.61, 'leap', .98, RAISED), (.74, 'leap', 1.31, dict(FELLED, snap=1)), (1.04, 'leap', 1.45, FELLED)], .92, 1.42),
    'dao6': ('gdao', [(.16, 'sweep', .17), (.27, 'sweep', .33, snap()), (.40, '=sweep', .17), (.51, '=sweep', .33, snap()), (.66, 'cross', .32), (.78, 'cross', .64, snap()), (.94, 'turn', .12), (1.20, 'turn', .55), (1.34, 'cross', .32), (1.46, 'cross', .64, snap()), (1.72, 'leap', .92, RAISED), (1.77, 'leap', .98, RAISED), (1.90, 'leap', 1.31, dict(FELLED, snap=1)), (2.28, 'leap', 1.45, FELLED)], 2.30, 2.66),
    # sword and shield: heavy, so everything starts with the body behind the board, which opens like a door for the sword: a cut
    # down, a stab past its edge, a cut outwards. Only the strong one is struck with the board itself: it coils up, steps far
    # ahead and drives its face into whoever stands there
    'khi1': ('gkhi', [(.16, 'cut', .28, dict(l=SHIELD(.20, -.16, .34, .2), r=((-.31, .10, .02), (-.16, .80, -.58)))), (.31, 'cut', .56, dict(snap=1, l=SHIELD(.28, -.17, .28, .45), r=((-.17, -.13, .48), (.04, -.24, .97)))), (.48, 'cut', .66, dict(l=SHIELD(.30, -.18, .27, .5), r=((-.17, -.19, .46), (.06, -.42, .91))))], .42, .98),
    'khi2': ('khi1', [(.18, 'poke', .29, dict(l=SHIELD(.16, -.16, .40))), (.32, 'poke', .49, dict(snap=1, r=((-.19, -.08, .44), (.08, .03, 1)), l=SHIELD(.24, -.17, .32, .3))), (.48, 'poke', .52, dict(r=((-.19, -.08, .44), (.08, .03, 1)), l=SHIELD(.24, -.17, .32, .3)))], .42, .96),
    'khi3': ('khi2', [(.18, 'sweep', .17, dict(l=SHIELD(.20, -.16, .36, .2))), (.34, 'sweep', .33, snap(l=SHIELD(.30, -.18, .28, .5))), (.50, 'sweep', .42, far(l=SHIELD(.30, -.18, .28, .5)))], .46, 1.02),
    'khi4': ('gkhi', [(.22, 'ram', 0, dict(l=SHIELD(.15, -.13, .24), r=((-.34, -.30, -.06), (-.48, .10, -.87)))), (.34, 'ram', .012, dict(l=SHIELD(.16, -.12, .22), r=((-.34, -.30, -.08), (-.48, .10, -.87)))), (.47, 'ram', .14, dict(snap=1, l=SHIELD(.03, -.08, .52), r=((-.36, -.24, -.12), (-.55, .20, -.81)))), (.60, 'ram', .24, dict(l=SHIELD(.02, -.05, .55), r=((-.36, -.22, -.12), (-.55, .22, -.80)))), (.84, 'ram', .32, dict(l=SHIELD(.03, -.07, .53), r=((-.36, -.24, -.10), (-.55, .22, -.80))))], .76, 1.32),
    'khi5': ('gkhi', [(.36, 'raise', .60, dict(l=SHIELD(.10, -.08, .40))), (.72, 'raise', 1.20, dict(l=SHIELD(.10, -.08, .40))), (.98, 'ram', .30, dict(l=SHIELD(.03, -.04, .50))), (1.12, 'ram', .33, dict(l=SHIELD(.03, -.04, .49))), (1.34, 'ram', .10, dict(l=SHIELD(.09, -.08, .36))), (1.50, 'ram', .30, dict(l=SHIELD(.03, -.04, .50))), (1.64, 'ram', .33, dict(l=SHIELD(.03, -.04, .49))), (1.88, 'ram', .10, dict(l=SHIELD(.09, -.08, .36))), (2.05, 'ram', .30, dict(l=SHIELD(.03, -.04, .52))), (2.10, 'ram', .32, dict(l=SHIELD(.03, -.04, .52)))], 2.10, 2.52),
    # staff: pointed, wheeled and pointed, planted while the bare hand pushes, brought down on the ground
    'tru1': ('gtru', [(.14, 'bolt', .15), (.27, 'bolt', .43, snap()), (.44, 'bolt', .52, far())], .38, .84),
    'tru2': ('tru1', [(.10, 'wheel', .05), (.34, 'wheel', .70), (.46, 'bolt', .43, snap()), (.60, 'bolt', .52, far())], .54, .98),
    'tru3': ('tru2', [(.14, '=poke', .29, dict(r=((-.30, -.12, .14), (-.06, 1, .04)), l=((.20, -.16, .10), (0, 1, .1), None, (0, .4, 1)))), (.27, '=poke', .49, dict(snap=1, r=((-.32, -.12, .02), (-.10, 1, -.04)), l=((.06, .0, .56), (-.1, 1, 0), None, (0, .9, .6)))), (.46, '=poke', .53, dict(r=((-.32, -.12, .02), (-.10, 1, -.04)), l=((.06, .0, .56), (-.1, 1, 0), None, (0, .9, .6))))], .40, .90),
    'tru4': ('gtru', [(.22, 'raise', .60, dict(r=((-.26, .04, .22), (-.10, .97, -.20)), l=((.12, -.02, .34), (.1, .9, .4)))), (.52, 'raise', .95, dict(r=((-.25, .10, .14), (-.12, .94, -.32)), l=((.10, .10, .32), (.1, .9, .4)))), (.65, 'bolt', .43, dict(snap=1, r=((-.20, -.05, .44), (.02, .36, .93)), l=((.36, -.14, -.06), (.4, .7, .4)))), (1.0, 'bolt', .55, dict(r=((-.20, -.08, .44), (.02, .30, .95)), l=((.36, -.18, -.08), (.4, .7, .4))))], .84, 1.36),
    'tru5': ('gtru', [(.34, 'summon', 2.33, dict(r=((-.26, .02, .24), (0, 1, .05)))), (.80, 'summon', 2.72, dict(r=((-.26, .02, .24), (0, 1, .05)))), (1.16, 'summon', 3.12, dict(r=((-.20, .38, .12), (0, 1, .05)))), (1.80, 'summon', 3.51, dict(r=((-.20, .40, .12), (0, 1, .05)))), (1.98, 'slam', .82, dict(snap=1, r=((-.20, -.12, .40), (0, 1, .02)), l=((.34, -.10, -.16), (.3, .8, .2)))), (2.40, 'slam', .95, dict(r=((-.20, -.12, .40), (0, 1, .02)), l=((.34, -.10, -.16), (.3, .8, .2))))], 2.40, 2.86),
    # bow: standing, from a low step, in a leap, drawn to the ear, and at the sky
    'cun1': ('gcun', [(.13, 'draw_', .49, NOCK), (.27, 'draw_', .84, AIM), (.34, 'draw_', .97, AIM), (.38, 'loose', .10, dict(OFF, hit=1)), (.52, 'loose', .20, OFF)], .46, .86),
    'cun2': ('cun1', [(.13, 'looseup', .60, NOCK), (.27, 'looseup', .22, AIM), (.34, 'looseup', .20, AIM), (.38, 'looseup', .18, dict(OFF, hit=1)), (.52, 'looseup', .22, OFF)], .46, .88),
    'cun3': ('cun2', [(.12, 'hop', .12, NOCK), (.27, 'hop', .42, AIM), (.34, 'hop', .50, AIM), (.38, 'hop', .54, dict(OFF, hit=1)), (.52, 'hop', .86, OFF)], .48, .90),
    'cun4': ('gcun', [(.18, 'draw_', .49, NOCK), (.44, 'draw_', .84, AIM), (.86, 'looseup', .20, dict(AIM, r=((-.09, .06, -.03), (0, .95, .25), (-.8, .35, -.7)))), (.90, 'looseup', .18, dict(OFF, hit=1)), (1.12, 'looseup', .24, OFF)], .98, 1.46),
    'cun5': ('gcun', [(.28, 'drawup', .49, NOCK), (.70, 'drawup', .90, dict(l=((.07, .40, .42), (.06, .74, -.66), (1, -.2, 0)), r=((-.07, .06, .0), (0, .7, .7), (-.8, .1, -.7)))), (1.42, 'drawup', 1.30, dict(l=((.07, .40, .42), (.06, .74, -.66), (1, -.2, 0)), r=((-.07, .06, .0), (0, .7, .7), (-.8, .1, -.7)))), (1.46, 'looseup', .13, dict(l=((.07, .40, .42), (.06, .74, -.66), (1, -.2, 0)), r=((-.18, -.06, -.14), (0, .6, .8), (-.8, .0, -.7)))), (2.20, 'looseup', .25, dict(l=((.07, .40, .42), (.06, .74, -.66), (1, -.2, 0)), r=((-.18, -.06, -.14), (0, .6, .8), (-.8, .0, -.7))))], 2.20, 2.62),
    # dagger: up, across and a stab, over before anybody looks; the strong one darts in below, stabs upward and brings it down into the neck
    'gam1': ('ggam', [(.05, 'rise', .17), (.13, 'rise', .35, snap()), (.22, 'rise', .43, far())], .155, .50),
    'gam2': ('gam1', [(.06, 'sweep', .17), (.14, 'sweep', .32, snap()), (.23, 'sweep', .46, far())], .165, .52),
    'gam3': ('gam2', [(.09, 'draw', 0), (.18, 'thrust', 0, dict(snap=1)), (.21, 'pierce', 0), (.30, 'pierce', 0)], .25, .62),
    'gam4': ('ggam', [(.10, 'draw', 0, HIDDEN), (.17, 'draw', 0, HIDDEN), (.26, 'thrust', 0, dict(snap=1, r=((.02, -.20, .50), (.05, .50, .86)))), (.34, 'pierce', 0, dict(r=((.03, -.10, .50), (.10, .62, .78)))), (.46, 'cut', .28, dict(r=((-.16, .32, .16), (.10, -.50, .86)))), (.55, 'cut', .56, dict(snap=1, r=((-.02, -.06, .47), (.06, -.90, .44)))), (.72, 'cut', .64, dict(r=((.0, -.16, .43), (.06, -.93, .36))))], .66, 1.04),
    # the secret one: the blade before the eyes, then nobody is there; what is acted meanwhile only the shadows show. Back again, low, one flick
    'gam5': ('ggam', [(.20, 'draw', 0, dict(r=((-.10, .02, .33), (-.95, .22, .22)))), (.44, 'draw', 0, dict(r=((-.10, .0, .32), (-.95, .22, .22)))), (.60, 'draw', 0, HIDDEN), (.72, 'pierce', 0), (.90, 'pierce', 0), (1.06, 'sweep', .17), (1.18, 'sweep', .33), (1.30, 'sweep', .46), (1.48, 'draw', 0, HIDDEN), (1.56, 'draw', 0, dict(snap=1, r=((-.44, -.14, .10), (-.90, .10, .42)))), (1.94, 'draw', 0, dict(r=((-.44, -.17, .10), (-.90, -.06, .42))))], 1.90, 2.30),
    # boomerang: thrown from beside the ear, from the hip and out of a whole turn; the hand waits open and catches it again
    'boo1': ('gboo', [(.14, 'cut', .28, COCKED), (.26, 'cut', .56, dict(THROWN, snap=1)), (.42, 'cut', .60, WAITS), (.80, 'cut', .60, WAITS), (.88, 'cut', .50, dict(CAUGHT, hit=1))], .92, 1.16),
    'boo2': ('boo1', [(.14, 'sweep', .17, dict(r=((-.40, -.14, -.02), (-.70, .50, -.50)))), (.26, 'sweep', .32, dict(snap=1, r=((-.06, -.08, .50), (.30, .10, .95)))), (.42, 'sweep', .40, WAITS), (.80, 'sweep', .40, WAITS), (.88, 'sweep', .34, dict(CAUGHT, hit=1))], .92, 1.18),
    'boo3': ('gboo', [(.18, 'turn', .12), (.44, 'turn', .58), (.56, 'turn', .77, dict(THROWN, snap=1)), (.72, 'turn', .90, WAITS), (1.24, 'turn', .98, WAITS), (1.33, 'turn', .98, dict(CAUGHT, hit=1))], 1.38, 1.70),
    # its secret: out of a whole turn, then the hand calls it round and round before it comes home
    'boo4': ('gboo', [(.18, 'turn', .12), (.44, 'turn', .58), (.56, 'turn', .77, dict(THROWN, snap=1)), (.84, 'raise', .80, CALLS), (1.30, 'raise', .90, CALLS), (1.72, 'raise', .95, CALLS), (1.90, 'cut', .60, WAITS), (2.02, 'cut', .50, dict(CAUGHT, hit=1))], 2.08, 2.45),
    # flail: from above, round the body; the strong one whirls it over the head and lets it come down
    'xic1': ('gxic', [(.18, 'cut', .28, dict(r=((-.26, .12, .02), (-.20, .86, -.46)))), (.34, 'cut', .56, dict(snap=1, r=((-.10, -.08, .46), (.04, -.10, .99)))), (.50, 'cut', .66, dict(r=((-.06, -.24, .40), (.10, -.40, .91))))], .46, .98),
    'xic2': ('xic1', [(.18, 'sweep', .17), (.34, 'sweep', .33, snap()), (.52, 'sweep', .50, far())], .47, 1.02),
    'xic3': ('gxic', [(.16, 'raise', .60, dict(r=((-.20, .30, .10), (-.50, .80, .10)))), (.27, 'raise', .70, dict(r=((-.10, .32, .16), (.10, .80, .55)))), (.38, 'raise', .80, dict(r=((-.12, .33, .04), (.45, .82, -.20)))), (.49, 'raise', .90, dict(r=((-.24, .32, .02), (-.20, .84, -.50)))), (.60, 'raise', .95, dict(r=((-.20, .30, .14), (-.40, .84, .30)))), (.72, 'cut', .28, dict(r=((-.20, .26, -.02), (-.10, .80, -.58)))), (.86, 'cut', .56, dict(snap=1, r=((-.10, -.12, .46), (.04, -.36, .93)))), (1.12, 'cut', .68, dict(r=((-.06, -.28, .40), (.08, -.62, .78))))], 1.02, 1.56),
    # its secret: whirled over the head for longer than anybody likes, and then let down
    'xic4': ('gxic', [*WHIRL(.16, .11, 12), (1.62, 'cut', .28, dict(r=((-.20, .26, -.02), (-.10, .80, -.58)))), (1.80, 'cut', .56, dict(snap=1, r=((-.10, -.12, .46), (.04, -.36, .93)))), (2.16, 'cut', .68, dict(r=((-.06, -.28, .40), (.08, -.62, .78))))], 2.10, 2.60),
    # mace: a blow from above, one from the side, and a leap that brings it down with everything there is
    'chu1': ('gchu', [(.22, 'cut', .28, dict(r=((-.27, .14, .00), (-.18, .78, -.60)))), (.36, 'cut', .56, dict(snap=1, r=((-.12, -.08, .47), (.04, -.06, .99)))), (.52, 'cut', .66, dict(r=((-.08, -.22, .42), (.08, -.36, .93))))], .48, 1.02),
    'chu2': ('chu1', [(.22, 'sweep', .17), (.37, 'sweep', .33, snap()), (.54, 'sweep', .50, far())], .50, 1.08),
    'chu3': ('gchu', [(.24, 'hop', .12, dict(r=((-.26, .10, .06), (-.24, .84, -.48)))), (.46, 'hop', .42, dict(r=((-.20, .28, -.02), (-.08, .72, -.69)))), (.52, 'hop', .50, dict(r=((-.20, .29, -.02), (-.08, .70, -.71)))), (.66, 'hop', .70, dict(snap=1, r=((-.12, -.18, .45), (.04, -.46, .89)))), (1.02, 'hop', .86, dict(r=((-.12, -.22, .43), (.04, -.52, .85))))], .92, 1.48),
    # its secret: the ground is a drum, struck twice from above and once out of a leap
    'chu4': ('gchu', [(.34, 'cut', .28, dict(r=((-.27, .20, .00), (-.14, .84, -.52)))), (.60, 'cut', .56, dict(snap=1, r=((-.12, -.14, .46), (.04, -.40, .91)))), (.74, 'cut', .66, dict(r=((-.10, -.22, .42), (.06, -.46, .88)))), (1.00, 'cut', .28, dict(r=((-.25, .22, .00), (-.10, .84, -.53)))), (1.20, 'cut', .56, dict(snap=1, r=((-.12, -.14, .46), (.04, -.40, .91)))), (1.34, 'cut', .66, dict(r=((-.10, -.22, .42), (.06, -.46, .88)))), (1.62, 'hop', .12, dict(r=((-.26, .10, .06), (-.24, .84, -.48)))), (1.82, 'hop', .42, dict(r=((-.20, .28, -.02), (-.08, .72, -.69)))), (1.90, 'hop', .50, dict(r=((-.20, .29, -.02), (-.08, .70, -.71)))), (2.04, 'hop', .70, dict(snap=1, r=((-.12, -.18, .45), (.04, -.46, .89)))), (2.40, 'hop', .86, dict(r=((-.12, -.22, .43), (.04, -.52, .85))))], 2.30, 2.82),
    # whip: laid back over the shoulder and cracked ahead, brought round from the side, and once round everybody
    'roi1': ('groi', [(.12, 'cut', .28, dict(r=((-.34, .20, -.14), (-.16, .55, -.82)))), (.21, 'cut', .56, dict(snap=1, r=((-.10, .02, .52), (.04, .02, 1)))), (.28, 'cut', .58, dict(r=((-.11, -.03, .50), (.03, -.05, 1)))), (.42, 'cut', .62, dict(r=((-.25, -.18, .26), (-.24, -.06, .97))))], .36, .82),
    'roi2': ('roi1', [(.14, 'sweep', .17), (.23, 'sweep', .33, snap()), (.35, 'sweep', .46, far())], .36, .84),
    'roi3': ('groi', [(.14, 'turn', .12), (.34, 'turn', .58, dict(hit=1)), (.44, 'turn', .77, snap()), (.64, 'turn', .98, far())], .62, 1.12),
    # its secret: ahead, across, and round everybody, without ever coming to rest
    'roi4': ('groi', [(.20, 'cut', .28, dict(r=((-.34, .20, -.14), (-.16, .55, -.82)))), (.34, 'cut', .56, dict(snap=1, r=((-.10, .02, .52), (.04, .02, 1)))), (.44, 'cut', .60, dict(r=((-.14, -.06, .48), (-.04, -.05, 1)))), (.66, 'sweep', .17), (.80, 'sweep', .33, snap()), (.94, 'sweep', .46, far()), (1.12, 'turn', .12), (1.38, 'turn', .58, dict(hit=1)), (1.50, 'turn', .77, snap()), (1.80, 'turn', .98, far())], 1.86, 2.36),
    # wand: a flick down, a flick up and a push; the strong one draws light together over the head first
    'dua1': ('gdua', [(.08, 'cut', .30, dict(r=((-.22, .06, .22), (-.10, .92, -.10)))), (.17, 'cut', .56, dict(snap=1, r=((-.12, -.06, .49), (.02, .10, 1)))), (.28, 'cut', .60, dict(r=((-.12, -.09, .48), (.02, .02, 1))))], .26, .66),
    'dua2': ('dua1', [(.08, 'rise', .17, dict(r=((-.30, -.20, .26), (-.50, .20, .84)))), (.18, 'rise', .35, dict(snap=1, r=((-.14, -.02, .49), (.0, .20, .98)))), (.29, 'rise', .40, dict(r=((-.14, .0, .48), (.0, .30, .95))))], .27, .68),
    'dua3': ('dua2', [(.12, 'bolt', .20, dict(r=((-.26, -.06, .16), (-.16, .70, .60)))), (.23, 'bolt', .43, dict(snap=1, r=((-.10, -.05, .51), (.02, .08, 1)))), (.36, 'bolt', .55, dict(r=((-.10, -.07, .50), (.02, .06, 1))))], .36, .80),
    'dua4': ('gdua', [(.20, 'raise', .60, dict(r=((-.24, .22, .16), (-.12, .97, .10)))), (.46, 'raise', .95, dict(r=((-.20, .32, .12), (-.06, 1, .02)))), (.60, 'bolt', .43, dict(snap=1, r=((-.12, -.03, .50), (.02, .12, .99)))), (.90, 'bolt', .55, dict(r=((-.12, -.06, .49), (.02, .06, 1))))], .76, 1.24),
    # its secret: the point goes up and round, slowly, and brings the sky down with it
    'dua5': ('gdua', [(.30, 'raise', .60, dict(r=((-.24, .22, .16), (-.12, .97, .10)))), (.70, 'raise', .80, dict(r=((-.10, .34, .20), (.22, .94, .24)))), (1.05, 'raise', .95, dict(r=((-.28, .34, .06), (-.30, .94, -.10)))), (1.36, 'raise', .95, dict(r=((-.20, .38, .08), (-.04, 1, -.04)))), (1.50, 'bolt', .43, dict(snap=1, r=((-.12, .02, .50), (.02, .30, .95)))), (2.10, 'bolt', .55, dict(r=((-.12, -.02, .49), (.02, .22, .97))))], 2.16, 2.62),
}
#: The left arm of somebody walking: where its hand is, where what is in it points, where the fingers point if that matters.
L = lambda h, d, f=None, pole=(.6, -.6, -1), swings=1.: dict(h=h, d=d, f=f, pole=pole, swings=swings)
BOARD = lambda x, y, z: L((x, y, z), (0, 1, .05), (-1, 0, .25), (1, -.5, -.1), .15)
GAITS = {
    # spear: over the shoulder like a pikeman's; at a run it is carried level beside the hip
    'gthu_walk': (.90, 1, dict(legs='stride', wide=.03, drop=.03, stride=1.10, lean=.03, swing=.18, h=(-.19, -.16, .29), d=(-.28, .87, -.40), arm=.02), dict(wide=.01, drop=.02)),
    'gthu_run': (.60, -.38, dict(legs='jog', stride=.82, bounce=.7, drop=.04, lean=.40, swing=.18, turn=-.24, h=(-.25, -.25, .10), d=(.34, .12, .93), bob=.02), dict(lean=.36)),
    # axe: too heavy to hold up, so the hand goes up the shaft to the head and it hangs from a long arm
    'griu_walk': (1.00, 1, dict(legs='stride', wide=.02, drop=.03, stride=1.08, lean=.04, swing=.18, sway=.035, bob=.015, slide=.20, h=(-.29, -.43, .02), d=(-.12, -.28, .95), arm=.07, elbow=(-.4, -.1, -1)), dict(wide=.01, sway=.028, swing=.15)),
    'griu_run': (.68, 1, dict(legs='jog', bounce=.8, drop=.05, stride=.76, lean=.36, swing=.18, bob=.015, slide=.20, h=(-.31, -.40, .0), d=(-.14, -.14, .98), arm=.08, elbow=(-.4, 0, -1)), dict(lean=.32)),
    # sabres: arms hanging, the points low ahead on both sides; at a run they stream behind
    'gdao_walk': (.84, 'each', dict(legs='stride', wide=.01, drop=.03, stride=1.06, lean=.08, swing=.16, h=(-.27, -.42, .03), d=(-.34, -.44, .83), arm=.11, elbow=(-.5, -.2, -1), left=L((.27, -.42, .03), (.34, -.44, .83), pole=(.5, -.2, -1))), dict(wide=.0)),
    'gdao_run': (.52, 'each', dict(legs='dart', stride=.84, bounce=.7, drop=.06, lean=.68, swing=.16, h=(-.34, -.26, -.20), d=(-.50, .16, -.85), arm=.05, elbow=(-.5, .1, -1), left=L((.34, -.26, -.20), (.50, .16, -.85), pole=(.5, .1, -1))), dict(lean=.62)),
    # shield: the board before the chest, the sword arm swinging with the step
    'gkhi_walk': (.90, 'each', dict(legs='stride', wide=.03, drop=.03, stride=1.06, lean=.06, swing=.08, turn=-.10, h=(-.29, -.42, .02), d=(-.34, -.36, .87), arm=.10, elbow=(-.5, -.2, -1), left=BOARD(.23, -.32, .24)), dict(wide=.01, drop=.02)),
    'gkhi_run': (.62, 'each', dict(legs='jog', stride=.72, bounce=.8, drop=.05, lean=.40, swing=.12, turn=-.12, h=(-.34, -.28, .0), d=(-.40, .36, .84), arm=.06, elbow=(-.5, -.2, -1), left=BOARD(.15, -.18, .34)), dict(lean=.36)),
    # staff: a wanderer, the staff set down with every other step; at a run it is carried level
    'gtru_walk': (.98, 1, dict(legs='stride', wide=.02, drop=.0, stride=1.06, lean=.02, swing=.12, h=(-.32, -.14, .26), d=(-.05, 1, .04), arm=.09, bob=.02, tilt=.0, elbow=(-.7, -1, -.2)), dict(wide=.0)),
    'gtru_run': (.60, 1, dict(legs='jog', stride=.82, bounce=.7, drop=.03, lean=.38, swing=.22, h=(-.28, -.24, .24), d=(-.16, .70, .70), arm=.06, elbow=(-.6, -.6, -.6), bob=.02), dict(lean=.34)),
    # bow: hanging in the left hand, both arms swinging
    'gcun_walk': (.88, 'off', dict(legs='stride', wide=.01, drop=.02, stride=1.08, lean=.04, swing=.16, h=(-.24, -.43, .02), d=(-.05, -.2, 1), arm=.10, elbow=(-.5, -.3, -1), left=L((.30, -.42, .04), (.04, .72, .69))), dict(wide=.0)),
    'gcun_run': (.58, 'off', dict(legs='jog', bounce=.7, drop=.04, stride=.82, lean=.36, swing=.20, bob=.02, h=(-.23, -.27, .04), d=(-.05, .8, .6), arm=.08, elbow=(-.4, -.2, -1), left=L((.32, -.34, .10), (.14, .84, .52), swings=.6)), dict(lean=.32)),
    # the string held back: sideways behind the bow, small quiet steps and nothing above the belt that swings
    'gcun_draw': (1.00, 'off', dict(legs='stride', wide=.03, drop=.04, stride=.86, lean=.02, swing=.03, turn=-.80, bob=.004, tilt=.0, bounce=.5, h=AIM['r'][0], d=AIM['r'][1], elbow=AIM['r'][2], left=L(*AIM['l'][:2], pole=AIM['l'][2], swings=0.), busy=1), dict(wide=.02)),
    # one hand: what is light swings along, what is heavy is held close or hangs from a long arm
    'ggam_walk': (.96, 1, dict(legs='creep', wide=.02, drop=.06, stride=1.0, lean=.34, swing=.10, turn=-.18, h=(-.31, -.27, -.06), d=(-.52, -.10, -.85), arm=.04, elbow=(-.5, .0, -1)), dict(wide=.01, lean=.30)),
    'ggam_run': (.48, 1, dict(legs='dart', stride=.94, bounce=.6, drop=.09, lean=.84, swing=.24, turn=-.22, h=(-.36, -.20, -.16), d=(-.62, .22, -.75), arm=.08, elbow=(-.5, .1, -1)), dict(lean=.76)),
    'gboo_walk': (.88, 1, dict(legs='stride', wide=.02, drop=.02, stride=1.08, lean=.04, swing=.18, h=(-.28, -.40, .04), d=(-.20, -.40, .89), arm=.11, elbow=(-.4, -.2, -1)), dict(wide=.0)),
    'gboo_run': (.56, 1, dict(legs='jog', stride=.84, bounce=.7, drop=.04, lean=.40, swing=.22, h=(-.29, -.24, .06), d=(-.24, .74, .62), arm=.09, elbow=(-.5, -.2, -1), bob=.02), dict(lean=.36)),
    'gxic_walk': (.92, 1, dict(legs='stride', wide=.03, drop=.03, stride=1.06, lean=.04, swing=.14, sway=.014, h=(-.29, -.22, .20), d=(-.40, .84, .36), arm=.04, elbow=(-.6, -.6, -.6)), dict(wide=.01)),
    'gxic_run': (.64, 1, dict(legs='jog', stride=.80, bounce=.7, drop=.04, lean=.36, swing=.16, h=(-.30, -.20, .20), d=(-.42, .82, .38), arm=.04, elbow=(-.6, -.5, -.7), bob=.02), dict(lean=.32)),
    'gchu_walk': (.92, 1, dict(legs='stride', wide=.03, drop=.03, stride=1.08, lean=.04, swing=.16, sway=.016, h=(-.23, -.20, .24), d=(-.46, .72, -.52), arm=.03, elbow=(-.6, -1, -.1)), dict(wide=.01)),
    'gchu_run': (.64, 1, dict(legs='jog', stride=.80, bounce=.7, drop=.04, lean=.38, swing=.18, h=(-.31, -.34, -.02), d=(-.40, -.20, -.89), arm=.08, elbow=(-.5, 0, -1), bob=.02), dict(lean=.34)),
    'groi_walk': (.90, 1, dict(legs='stride', wide=.02, drop=.02, stride=1.12, lean=.02, swing=.22, sway=.014, h=(-.33, -.38, -.02), d=(-.40, -.40, -.82), arm=.07, elbow=(-.5, -.1, -1)), dict(wide=.0)),
    'groi_run': (.56, 1, dict(legs='jog', stride=.86, bounce=.7, drop=.05, lean=.46, swing=.24, turn=-.14, h=(-.36, -.22, -.12), d=(-.42, .06, -.90), arm=.08, elbow=(-.5, .1, -1), bob=.02), dict(lean=.42)),
    'gdua_walk': (.90, 1, dict(legs='stride', wide=.01, drop=.01, stride=1.04, lean=.02, swing=.16, h=(-.26, -.32, .18), d=(-.20, .30, .93), arm=.07, elbow=(-.5, -.4, -1)), dict(wide=.0)),
    'gdua_run': (.56, 1, dict(legs='jog', stride=.82, bounce=.7, drop=.03, lean=.36, swing=.20, h=(-.28, -.22, .16), d=(-.20, .70, .68), arm=.07, elbow=(-.5, -.4, -.8), bob=.02), dict(lean=.32)),
}
for mine, theirs in ((STANCES, sword.STANCES), (ACTED, sword.ACTED), (GAITS, sword.GAITS)): theirs.update(mine)


#: How much longer it takes to lift a weapon and to bring it back than the keys above say. What strikes is as fast as ever.
TEMPO = {'anc': 1.5, 'riu': 1.15, 'khi': 1.25, 'dao': .82}


def weighed(start, keys, link, long, by):
    """A blow whose ways to and from the strike take `by` times as long."""
    was, now = [0.], [0.]
    for k in keys: more = k[3] if len(k) > 3 else {}; now.append(now[-1] + (k[0] - was[-1]) * (1 if more.get('snap') or more.get('hit') else by)); was.append(k[0])
    now.append(now[-1] + (long - was[-1]) * by); was.append(long); at = lambda t: round(float(np.interp(t, was, now)), 3)
    return start, [(at(k[0]), *k[1:]) for k in keys], at(link), at(long)


for name, blow in sword.ACTED.items():  # a strong blow is slow as it is, and a secret technique keeps its time
    if name[:3] in TEMPO and blow[3] < 2: sword.ACTED[name] = weighed(*blow, TEMPO[name[:3]] ** (.5 if name in ('anc5', 'riu4', 'khi4', 'dao5') else 1))
