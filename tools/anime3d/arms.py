"""What is not a sword: spear, great axe, twin sabres, sword and shield, staff and bow. Like the blades in `sword.py`, whose
tables this file adds to, every one of them is acted: whole blows of clips made for that very weapon, sped up where they strike
and held where they have struck. Names are the first letters of what they are called in the game: `thu`ong, `riu`, `dao`,
`khi`en, `tru`ong, `cun`g.

A key is (second, source, moment, more). In `more`, `far` says how far the arms are stretched, up to 1, `snap` that the way
there gathers speed, and `r` and `l` lead a hand: where it goes, in metres from the middle of the shoulders, where the thing in
it points, and where the elbow goes.
"""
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
sword.STEPS.update({'amble', 'swagger', 'creep', 'prun', 'bowrun'})
sword.WEAPONS.update({'thu': ((-.55, 1.45, .012),), 'riu': ((-.46, .74, .02),), 'dao': ((-.13, .78, .01), (-.13, .78, .01)), 'khi': ((-.12, .73, .01),), 'tru': ((-.84, .92, .012),), 'cun': (None, (-.6, .6, .012))})

far = lambda k=1., **more: dict(more, far=k)
snap = lambda k=1., **more: dict(more, far=k, snap=1)
#: The left arm behind a shield, its middle at this place: the forearm lies across, the back of the hand looks ahead. `out` opens it to the left.
SHIELD = lambda x, y, z, out=0.: ((x, y, z), (0, 1, .05), (1, -.5, -.1), (-1, 0, .25 - out))
#: An archer's arms: the bow upright in the left hand, the right one on the string or just off it.
AIM = dict(l=((.05, .03, .60), (.10, 1, 0), (1, -.5, 0)), r=((-.05, .05, .05), (0, .95, .25), (-.8, .35, -.7)))
OFF = dict(l=((.05, .03, .60), (.10, 1, .04), (1, -.5, 0)), r=((-.16, .06, -.20), (0, .85, .45), (-.8, .2, -.7)))
NOCK = dict(l=((.14, -.12, .46), (.22, .95, .10), (1, -.6, 0)), r=((.02, -.12, .30), (0, .8, .5), (-1, -.4, -.2)))
#: How the hands hold: a number is how far down the handle the left one is (less than nothing: up the shaft), `each` means every hand has its own.
STANCES = {
    'gthu': (-.38, [('sp', 0, 1.)], dict(r=((-.25, -.23, .08), (.50, .16, .85)))), 'griu': (.27, [('slam', 0, 1.)], dict(r=((-.16, -.24, .27), (-.32, .74, .52)))), 'gdao': ('each', [('duo', 0, 1.)], dict(r=((-.31, -.27, .17), (-.62, .36, .70), (-.7, -.6, -.7)), l=((.31, -.31, .13), (.62, .22, .75), (.7, -.6, -.7)))),
    'gkhi': ('each', [('brace', 0, 1.)], dict(l=SHIELD(.13, -.15, .33), r=((-.31, -.30, .10), (-.16, .42, .88)))), 'gtru': (1, [('pole', 0, 1.)]),
    'gcun': ('each', [('bow', 0, 1.)], dict(l=((.20, -.30, .32), (.40, .86, .20)), r=((-.10, -.28, .24), (.2, .6, .7)))),
}
DRAWN_BACK = dict(r=((-.29, -.22, -.12), (.20, .06, 1), (-.6, -.5, -1)), grip=-.52)
RUN_THROUGH = dict(r=((-.17, -.10, .36), (.17, .02, 1)), grip=-.20)
ACTED = {
    # spear: a thrust that slides through the leading hand, a sweep with the whole body, a rip upwards, two thrusts, a spin into a lunge
    'thu1': ('gthu', [(.12, 'sc', .82, DRAWN_BACK), (.21, 'sc', 1.20, snap(0, **RUN_THROUGH)), (.33, 'sc', 1.33, RUN_THROUGH)], .28, .70),
    'thu2': ('thu1', [(.13, 'sweep', .16, dict(r=((-.32, -.10, .02), (-.95, .16, .10)), grip=-.34)), (.27, 'sweep', .33, dict(snap=1, r=((-.02, -.16, .38), (.62, -.10, .78)), grip=-.34)), (.40, 'sweep', .42, dict(r=((.02, -.17, .34), (.95, -.08, .36)), grip=-.34))], .33, .78),
    'thu3': ('thu2', [(.10, 'sc', .28, dict(r=((-.10, -.30, .22), (.55, -.62, .56)))), (.22, 'sc', .55, dict(snap=1, r=((-.17, -.02, .34), (-.16, .72, .68)))), (.34, 'sc', .60, dict(r=((-.18, .0, .32), (-.24, .80, .55))))], .29, .72),
    'thu4': ('thu3', [(.10, 'sc', .82, DRAWN_BACK), (.18, 'sc', 1.20, snap(0, **RUN_THROUGH)), (.23, 'sc', 1.24, RUN_THROUGH), (.33, 'sp', .30, DRAWN_BACK), (.42, 'sp', .44, snap(0, **RUN_THROUGH)), (.56, 'sp', .50, RUN_THROUGH)], .50, .94),
    'thu5': ('gthu', [(.14, 'whirl', .50, dict(grip=-.34)), (.44, 'whirl', 1.18, dict(grip=-.34, hit=1)), (.56, 'whirl', 1.52, dict(grip=-.34)), (.70, 'sp', .29, DRAWN_BACK), (.76, 'sp', .30, DRAWN_BACK), (.85, 'sp', .44, snap(0, **RUN_THROUGH)), (1.12, 'sp', .50, RUN_THROUGH)], .96, 1.44),
    'thu6': ('gthu', [(.16, 'whirl', .50, dict(grip=-.34)), (.60, 'whirl', 1.52, dict(grip=-.34)), (.70, 'whirl', .50, dict(grip=-.34)), (1.10, 'whirl', 1.52, dict(grip=-.34)), (1.32, 'leap', .50), (1.60, 'leap', .92, dict(r=((-.20, .30, .02), (.04, -.45, .9)), grip=-.30)), (1.70, 'leap', .98, dict(r=((-.20, .32, .02), (.04, -.55, .85)), grip=-.30)), (1.84, 'leap', 1.31, dict(snap=1, r=((-.06, -.20, .34), (.03, -.62, .78)), grip=-.24)), (2.30, 'leap', 1.45, dict(r=((-.06, -.20, .34), (.03, -.62, .78)), grip=-.24))], 2.30, 2.72),
    # axe: swung from the hips round the body, back again, a full turn, and a fall from above that ends on one knee
    'riu1': ('griu', [(.24, 'wide', .33), (.32, 'wide', .36), (.47, 'wide', .72, snap()), (.62, 'wide', .84, far(.8))], .54, 1.06),
    'riu2': ('riu1', [(.18, '~wide', .33), (.26, '~wide', .36), (.41, '~wide', .72, snap()), (.56, '~wide', .84, far(.8))], .50, 1.04),
    'riu3': ('riu2', [(.18, 'whirl', .50), (.50, 'whirl', 1.18, far(hit=1)), (.64, 'whirl', 1.52, far()), (.78, 'whirl', 1.74, far(.7))], .70, 1.22),
    'riu4': ('griu', [(.32, 'slam', .40), (.50, 'slam', .48), (.66, 'slam', .82, snap()), (1.08, 'slam', 1.05, far())], .92, 1.52),
    'riu5': ('griu', [(.40, 'slam', .45), (1.10, 'slam', .48), (1.32, 'leap', .50), (1.60, 'leap', .92), (1.70, 'leap', .98), (1.86, 'slam', .82, snap()), (2.36, 'slam', 1.05, far())], 2.36, 2.80),
    # twin sabres: one side, the other side, both crossed, a stab with both and a fan
    'dao1': ('gdao', [(.09, 'sweep', .17), (.20, 'sweep', .33, snap()), (.30, 'sweep', .42, far())], .24, .64),
    'dao2': ('dao1', [(.10, '=sweep', .17), (.21, '=sweep', .33, snap()), (.31, '=sweep', .42, far())], .25, .66),
    'dao3': ('dao2', [(.12, 'cross', .26), (.16, 'cross', .32), (.28, 'cross', .64, snap()), (.42, 'cross', .72, far())], .34, .78),
    'dao4': ('dao3', [(.10, 'duo', 1.12), (.20, 'duo', 1.36, snap()), (.28, 'duo', 1.42, far()), (.40, 'fan', .50), (.52, 'fan', .74, snap()), (.66, 'fan', .82, far())], .58, 1.00),
    'dao5': ('gdao', [(.14, 'turn', .12), (.40, 'turn', .55), (.52, 'fan', .44), (.60, 'fan', .52), (.72, 'fan', .74, snap()), (.98, 'fan', .84, far())], .84, 1.32),
    'dao6': ('gdao', [(.16, 'sweep', .17), (.27, 'sweep', .33, snap()), (.40, '=sweep', .17), (.51, '=sweep', .33, snap()), (.66, 'cross', .32), (.78, 'cross', .64, snap()), (.94, 'turn', .12), (1.20, 'turn', .55), (1.34, 'cross', .32), (1.46, 'cross', .64, snap()), (1.60, 'fan', .44), (1.76, 'fan', .52), (1.90, 'fan', .74, snap()), (2.28, 'fan', .84, far())], 2.30, 2.66),
    # sword and shield: the shield knocks first, then the sword comes round it
    'khi1': ('gkhi', [(.11, 'bash', .20, dict(l=SHIELD(.05, -.05, .50))), (.18, 'poke', .29, dict(l=SHIELD(.10, -.08, .42))), (.28, 'poke', .49, dict(snap=1, r=((-.17, -.08, .44), (.10, .03, 1)), l=SHIELD(.24, -.14, .26, .3))), (.40, 'poke', .52, dict(r=((-.17, -.08, .44), (.10, .03, 1)), l=SHIELD(.24, -.14, .26, .3)))], .34, .78),
    'khi2': ('khi1', [(.13, 'slash', .34, dict(l=SHIELD(.05, -.08, .46))), (.26, 'slash', .54, snap(l=SHIELD(.33, -.16, .14, .7))), (.38, 'slash', .62, far(l=SHIELD(.33, -.18, .12, .7)))], .32, .78),
    'khi3': ('khi2', [(.12, 'ram', .10, dict(l=SHIELD(.05, -.10, .40))), (.24, 'ram', .28, dict(l=SHIELD(.02, -.04, .52))), (.34, 'rise', .17, dict(l=SHIELD(.10, -.08, .42))), (.46, 'rise', .35, snap(l=SHIELD(.30, -.14, .18, .6))), (.60, 'rise', .43, far(l=SHIELD(.30, -.14, .18, .6)))], .54, 1.00),
    'khi4': ('gkhi', [(.12, 'ram', .10, dict(l=SHIELD(.05, -.10, .40))), (.28, 'ram', .30, dict(l=SHIELD(.02, -.04, .52))), (.46, 'hop', .42, dict(l=SHIELD(.08, -.04, .44))), (.60, 'hop', .62, dict(l=SHIELD(.12, -.06, .40))), (.72, 'hop', .84, snap(l=SHIELD(.28, -.16, .20, .5))), (1.02, 'hop', .95, far(l=SHIELD(.28, -.16, .20, .5)))], .86, 1.42),
    'khi5': ('gkhi', [(.36, 'raise', .60, dict(l=SHIELD(.10, -.08, .40))), (.72, 'raise', 1.20, dict(l=SHIELD(.10, -.08, .40))), (.96, 'ram', .30, dict(l=SHIELD(.03, -.04, .46))), (2.10, 'ram', .34, dict(l=SHIELD(.03, -.04, .46)))], 2.10, 2.52),
    # staff: pointed, wheeled and pointed, planted while the bare hand pushes, brought down on the ground
    'tru1': ('gtru', [(.14, 'bolt', .15), (.27, 'bolt', .43, snap()), (.44, 'bolt', .52, far())], .38, .84),
    'tru2': ('tru1', [(.10, 'wheel', .05), (.34, 'wheel', .70), (.46, 'bolt', .43, snap()), (.60, 'bolt', .52, far())], .54, .98),
    'tru3': ('tru2', [(.14, '=poke', .29, dict(r=((-.30, -.12, .14), (-.06, 1, .04)), l=((.20, -.16, .10), (0, 1, .1), None, (0, .4, 1)))), (.27, '=poke', .49, dict(snap=1, r=((-.32, -.12, .02), (-.10, 1, -.04)), l=((.06, .0, .56), (-.1, 1, 0), None, (0, .9, .6)))), (.46, '=poke', .53, dict(r=((-.32, -.12, .02), (-.10, 1, -.04)), l=((.06, .0, .56), (-.1, 1, 0), None, (0, .9, .6))))], .40, .90),
    'tru4': ('gtru', [(.26, 'raise', .55), (.56, 'raise', .95), (.70, 'slam', .82, dict(snap=1, r=((-.20, -.12, .40), (0, 1, .02)), l=((.34, -.10, -.16), (.3, .8, .2)))), (1.02, 'slam', .95, dict(r=((-.20, -.12, .40), (0, 1, .02)), l=((.34, -.10, -.16), (.3, .8, .2))))], .88, 1.42),
    'tru5': ('gtru', [(.34, 'summon', 2.33, dict(r=((-.26, .02, .24), (0, 1, .05)))), (.80, 'summon', 2.72, dict(r=((-.26, .02, .24), (0, 1, .05)))), (1.16, 'summon', 3.12, dict(r=((-.20, .38, .12), (0, 1, .05)))), (1.80, 'summon', 3.51, dict(r=((-.20, .40, .12), (0, 1, .05)))), (1.98, 'slam', .82, dict(snap=1, r=((-.20, -.12, .40), (0, 1, .02)), l=((.34, -.10, -.16), (.3, .8, .2)))), (2.40, 'slam', .95, dict(r=((-.20, -.12, .40), (0, 1, .02)), l=((.34, -.10, -.16), (.3, .8, .2))))], 2.40, 2.86),
    # bow: standing, from a low step, in a leap, drawn to the ear, and at the sky
    'cun1': ('gcun', [(.13, 'draw_', .49, NOCK), (.27, 'draw_', .84, AIM), (.34, 'draw_', .97, AIM), (.38, 'loose', .10, dict(OFF, hit=1)), (.52, 'loose', .20, OFF)], .46, .86),
    'cun2': ('cun1', [(.13, 'looseup', .60, NOCK), (.27, 'looseup', .22, AIM), (.34, 'looseup', .20, AIM), (.38, 'looseup', .18, dict(OFF, hit=1)), (.52, 'looseup', .22, OFF)], .46, .88),
    'cun3': ('cun2', [(.12, 'hop', .12, NOCK), (.27, 'hop', .42, AIM), (.34, 'hop', .50, AIM), (.38, 'hop', .54, dict(OFF, hit=1)), (.52, 'hop', .86, OFF)], .48, .90),
    'cun4': ('gcun', [(.18, 'draw_', .49, NOCK), (.44, 'draw_', .84, AIM), (.86, 'looseup', .20, dict(AIM, r=((-.09, .06, -.03), (0, .95, .25), (-.8, .35, -.7)))), (.90, 'looseup', .18, dict(OFF, hit=1)), (1.12, 'looseup', .24, OFF)], .98, 1.46),
    'cun5': ('gcun', [(.28, 'drawup', .49, NOCK), (.70, 'drawup', .90, dict(l=((.07, .40, .42), (.06, .74, -.66), (1, -.2, 0)), r=((-.07, .06, .0), (0, .7, .7), (-.8, .1, -.7)))), (1.42, 'drawup', 1.30, dict(l=((.07, .40, .42), (.06, .74, -.66), (1, -.2, 0)), r=((-.07, .06, .0), (0, .7, .7), (-.8, .1, -.7)))), (1.46, 'looseup', .13, dict(l=((.07, .40, .42), (.06, .74, -.66), (1, -.2, 0)), r=((-.18, -.06, -.14), (0, .6, .8), (-.8, .0, -.7)))), (2.20, 'looseup', .25, dict(l=((.07, .40, .42), (.06, .74, -.66), (1, -.2, 0)), r=((-.18, -.06, -.14), (0, .6, .8), (-.8, .0, -.7))))], 2.20, 2.62),
}
#: The left arm of somebody walking: where its hand is, where what is in it points, where the fingers point if that matters.
L = lambda h, d, f=None, pole=(.6, -.6, -1): dict(h=h, d=d, f=f, pole=pole)
BOARD = lambda x, y, z: L((x, y, z), (0, 1, .05), (-1, 0, .25), (1, -.5, -.1))
GAITS = {
    # spear: along the right hip, the left shoulder ahead, ready to run somebody through; at a run across the chest
    'gthu_walk': (.90, -.38, dict(legs='stride', wide=.04, drop=.04, stride=1.10, lean=.08, swing=.10, turn=-.34, h=(-.25, -.28, .05), d=(.22, .10, 1)), dict(wide=.015, drop=.03)),
    'gthu_run': (.62, -.38, dict(legs='sprint', wide=.02, drop=.01, stride=.76, lean=.30, swing=.14, turn=-.20, h=(-.25, -.22, .10), d=(.30, .55, .78), bounce=.65), dict(wide=.0, lean=.26)),
    # axe: over the right shoulder in one hand, the other arm swinging; at a run in both, across the body
    'griu_walk': (1.00, 1, dict(legs='stride', wide=.08, drop=.03, stride=1.14, lean=.02, swing=.24, sway=.035, bob=.022, h=(-.24, -.25, .18), d=(-.18, .70, -.70), free=.9), dict(wide=.035, sway=.028, swing=.20)),
    'griu_run': (.68, .27, dict(legs='jog', wide=.06, drop=.02, lean=.28, swing=.26, turn=-.12, bob=.03, h=(-.17, -.24, .27), d=(-.52, .84, .12)), dict(wide=.025, swing=.22)),
    # sabres: arms hanging, the points low ahead on both sides; at a run they stream behind
    'gdao_walk': (.84, 'each', dict(legs='stride', wide=.02, drop=.03, stride=1.06, lean=.08, swing=.16, h=(-.25, -.42, .03), d=(-.14, -.52, .84), arm=.11, elbow=(-.6, -.4, -1), left=L((.25, -.42, .03), (.14, -.52, .84))), dict(wide=.0)),
    'gdao_run': (.56, 'each', dict(legs='sprint', wide=.01, drop=.02, stride=.74, lean=.42, swing=.14, h=(-.29, -.32, -.20), d=(-.34, .04, -.94), arm=.04, elbow=(-.5, .1, -1), bounce=.65, left=L((.29, -.32, -.20), (.34, .04, -.94), pole=(.5, .1, -1))), dict(wide=.0, lean=.36)),
    # shield: the board before the chest, the sword arm swinging with the step
    'gkhi_walk': (.90, 'each', dict(legs='stride', wide=.05, drop=.04, stride=1.06, lean=.07, swing=.08, turn=-.22, h=(-.26, -.42, .03), d=(-.10, -.40, .91), arm=.11, elbow=(-.6, -.4, -1), left=BOARD(.15, -.18, .32)), dict(wide=.02, drop=.03)),
    'gkhi_run': (.60, 'each', dict(legs='sprint', wide=.03, drop=.02, stride=.76, lean=.30, swing=.08, turn=-.24, h=(-.28, -.34, .0), d=(-.20, .16, .96), arm=.13, elbow=(-.5, -.1, -1), bounce=.65, left=BOARD(.14, -.16, .33)), dict(wide=.01, lean=.26)),
    # staff: a wanderer, the staff set down with every other step; at a run it is carried level
    'gtru_walk': (.98, 1, dict(legs='stride', wide=.02, drop=.0, stride=1.06, lean=.02, swing=.12, h=(-.29, -.12, .24), d=(.0, 1, -.02), arm=.09, bob=.02, tilt=.0, elbow=(-.7, -1, -.2)), dict(wide=.0)),
    'gtru_run': (.60, 1, dict(legs='sprint', wide=.02, stride=.76, lean=.28, swing=.16, h=(-.28, -.40, .02), d=(-.10, .20, .97), arm=.08, elbow=(-.5, -.3, -1), bounce=.65), dict(wide=.0, lean=.24)),
    # bow: hanging in the left hand, both arms swinging; at a run it is held out of the way of the legs
    'gcun_walk': (.88, 'off', dict(legs='stride', wide=.025, drop=.02, stride=1.08, lean=.05, swing=.16, h=(-.24, -.43, .02), d=(-.05, -.2, 1), arm=.13, elbow=(-.5, -.3, -1), left=L((.28, -.42, .04), (.16, .52, .84))), dict(wide=.0)),
    'gcun_run': (.58, 'off', dict(legs='sprint', wide=.02, drop=.01, stride=.76, lean=.32, swing=.16, h=(-.23, -.27, .04), d=(-.05, .8, .6), arm=.15, elbow=(-.4, -.2, -1), bounce=.65, left=L((.30, -.30, .14), (.30, .80, .52))), dict(wide=.0, lean=.27)),
}
for mine, theirs in ((STANCES, sword.STANCES), (ACTED, sword.ACTED), (GAITS, sword.GAITS)): theirs.update(mine)
