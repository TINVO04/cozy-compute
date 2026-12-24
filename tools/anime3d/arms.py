"""What is not a sword: spear, great axe, twin sabres, sword and shield, staff and bow. The same method as for the blades in
`sword.py`, whose tables this file adds to: legs come from acted clips, chest and arms are drawn on them, and some blows are
acted as they are. Names are the first letters of what they are called in the game: `thu`ong, `riu`, `dao`, `khi`en,
`tru`ong, `cun`g.

A left arm of its own is a dict: where the hand goes (`h`), where its thumb points (`d`), which is also where a thing in it
points, and, for a shield, where the fingers point (`f`).
"""
import sword

L = lambda h, d, f=None, pole=(.8, -.8, -.4): dict(h=h, d=d, f=f, pole=pole)
SHIELD = lambda x, y, z, turn=0.: L((x, y, z), (0, 1, .05), (-1, 0, .25 + turn), (1, -.5, -.1))

sword.SOURCES.update({'bash': (2, 'Shield_OneShot'), 'brace': (2, 'Idle_Shield_Loop'), 'spell': (1, 'Spell_Simple_Shoot'), 'calm': (1, 'Spell_Simple_Idle_Loop')})

#: name: (source of the legs, moment, forward, lean, twist, right hand, what it points, left arm)
BUILT = {
    # spear: the right hand leads, the left one pushes from behind
    'thu_rest': ('idle', 0, 0, .06, .42, (-.10, -.28, .28), (.42, .46, .80), None),
    'thu_back': ('dash', .55, -.06, .10, -.10, (-.16, -.16, .10), (.10, -.16, 1), None),
    'thu_out': ('cut', .57, .20, .34, .82, (-.02, -.02, .47), (.06, -.30, 1), None),
    'thu_far': ('cut', .61, .30, .44, .92, (0, .02, .50), (.04, -.30, 1), None),
    'thu_wide': ('sweep', .17, 0, .08, -.62, (-.26, -.14, .16), (-.98, .05, .25), None),
    'thu_across': ('sweep', .34, .06, .16, .50, (.02, -.14, .40), (.80, -.04, .62), None),
    'thu_low': ('rise', .17, 0, .22, -.20, (-.10, -.34, .28), (-.10, -.62, .78), None),
    'thu_up': ('rise', .36, .05, -.04, .40, (-.04, .02, .36), (.04, .86, .50), None),
    'thu_sky': ('idle', 0, 0, -.06, .10, (-.08, .34, .14), (0, 1, .05), None),
    'thu_down': ('cut', .61, .16, .46, .30, (-.04, -.22, .40), (0, -.80, .60), None),
    # axe: at rest across the body
    'riu_rest': ('chop', .30, 0, .06, -.20, (-.10, -.26, .28), (.52, .72, .42), None),
    'riu_high': ('chop', .60, 0, -.12, -.10, (-.10, .34, .02), (-.10, .72, -.68), None),
    # twin sabres
    'dao_rest': ('idle', 0, 0, .10, .10, (-.27, -.26, .24), (-.34, .80, .50), L((.27, -.20, .20), (.30, .86, .42))),
    'dao_r0': ('rise', .17, 0, .04, -.55, (-.30, .20, -.02), (-.25, .80, -.55), L((.18, -.20, .32), (-.30, .30, .90))),
    'dao_r1': ('cut', .57, .16, .26, .62, (.10, -.20, .38), (.66, -.46, .60), L((.34, -.24, -.10), (.30, -.10, -.95))),
    'dao_l0': ('cut', .57, .16, .10, .72, (.02, -.26, .34), (.30, -.10, .95), L((.32, .18, .02), (.30, .80, -.52))),
    'dao_l1': ('~cut', .57, .20, .26, -.55, (-.36, -.22, -.06), (-.40, -.10, -.90), L((-.10, -.20, .38), (-.66, -.46, .60))),
    'dao_open': ('idle', .4, 0, -.08, 0, (-.42, .10, .06), (-.80, .56, -.20), L((.42, .10, .06), (.80, .56, -.20))),
    'dao_shut': ('cut', .57, .24, .30, .10, (.14, -.10, .36), (.86, .04, .50), L((-.14, -.18, .38), (-.86, .04, .50))),
    'dao_high': ('idle', .4, 0, -.12, 0, (-.18, .34, .02), (-.10, .70, -.70), L((.18, .34, .02), (.10, .70, -.70))),
    'dao_down': ('cut', .61, .26, .46, .06, (-.10, -.28, .40), (-.06, -.40, .92), L((.10, -.28, .40), (.06, -.40, .92))),
    # sword and shield
    'khi_rest': ('brace', 0, 0, .08, -.28, (-.28, -.30, .06), (-.10, .62, .78), SHIELD(.06, -.19, .32)),
    'khi_back': ('brace', 0, 0, .04, -.60, (-.32, .02, -.10), (.10, .22, .97), SHIELD(.05, -.10, .33)),
    'khi_stab': ('cut', .57, .20, .28, .62, (-.03, .02, .49), (0, .02, 1), SHIELD(.24, -.22, .16)),
    'khi_out': ('sweep', .17, 0, .04, -.62, (-.40, .00, .08), (-.90, .25, -.36), SHIELD(.05, -.12, .33)),
    'khi_across': ('sweep', .34, .10, .18, .55, (.10, -.10, .40), (.92, -.05, .38), SHIELD(.28, -.24, .10)),
    'khi_pull': ('brace', 0, -.06, .02, .30, (-.26, -.32, -.04), (-.20, .30, .93), SHIELD(.16, -.16, .18)),
    'khi_bash': ('cut', .57, .28, .30, -.42, (-.32, -.24, -.12), (-.30, .10, .95), SHIELD(.02, -.05, .45)),
    'khi_high': ('dash', .50, .06, -.06, -.40, (-.18, .34, .00), (-.12, .74, -.66), SHIELD(.08, -.08, .34)),
    'khi_chop': ('cut', .61, .28, .42, .40, (-.02, -.26, .42), (.06, -.50, .86), SHIELD(.28, -.22, .08)),
    'khi_kneel': ('brace', 0, 0, .20, -.30, (-.30, -.20, .08), (-.16, .86, .48), SHIELD(.02, -.10, .36)),
    # staff: upright in the right hand, the left one open
    'tru_rest': ('calm', 0, 0, .02, -.18, (-.28, -.18, .24), (.04, 1, .06), L((.20, -.28, .22), (-.20, .90, .40), (.10, .30, 1))),
    'tru_back': ('dash', .55, -.04, -.04, -.58, (-.30, .10, -.02), (-.20, .90, -.40), L((.14, -.06, .38), (-.30, .90, 0), (0, .50, 1))),
    'tru_point': ('cut', .57, .14, .22, .55, (-.04, -.04, .44), (.04, .34, .94), L((.32, -.22, -.12), (0, .60, .80))),
    'tru_side': ('sweep', .17, 0, .02, .50, (.06, -.10, .36), (.72, .62, .30), L((.34, -.10, .10), (0, .90, .30))),
    'tru_wave': ('sweep', .34, .06, .14, -.25, (-.34, -.06, .28), (-.60, .55, .60), L((.18, -.06, .36), (-.30, .90, 0), (0, .50, 1))),
    'tru_palm': ('~cut', .57, .14, .20, -.62, (-.32, -.16, .00), (-.16, .98, -.10), L((.02, -.02, .47), (-.10, 1, 0), (0, .60, .80))),
    'tru_sky': ('calm', 0, 0, -.10, .05, (-.16, .38, .12), (.02, 1, .02), L((.34, .24, .10), (.40, .80, -.20), (.40, .90, .20))),
    'tru_slam': ('cut', .61, .10, .30, .20, (-.12, -.20, .40), (0, .96, .26), L((.32, -.30, .02), (0, .50, .85))),
    # bow: the left hand holds it, the right one pulls
    'cun_rest': ('idle', 0, 0, .04, -.42, (-.10, -.34, .22), (.20, .60, .70), L((.20, -.34, .30), (.42, .84, .24))),
    'cun_nock': ('dash', .55, -.02, .02, -.92, (.02, -.14, .30), (0, .60, .80), L((.12, -.16, .46), (.16, .96, .12), None, (1, -.4, 0))),
    'cun_draw': ('dash', .55, 0, .00, -1.18, (-.06, .07, .04), (0, .94, .30), L((.05, .03, .58), (.05, 1, 0), None, (1, -.4, 0))),
    'cun_loose': ('dash', .55, .02, -.02, -1.22, (-.16, .08, -.14), (0, .80, .55), L((.05, .02, .58), (.05, 1, .05), None, (1, -.4, 0))),
    'cun_low': ('cut', .61, .06, .06, -1.12, (-.06, .06, .05), (0, .94, .30), L((.05, .00, .58), (.12, 1, 0), None, (1, -.4, 0))),
    'cun_lowoff': ('cut', .61, .08, .02, -1.18, (-.18, .06, -.14), (0, .80, .55), L((.05, -.01, .58), (.12, 1, .05), None, (1, -.4, 0))),
    'cun_up': ('dash', .55, 0, -.22, -1.05, (-.08, .02, .00), (0, .60, .80), L((.08, .38, .42), (.05, .74, -.66), None, (1, -.2, 0))),
    'cun_upoff': ('dash', .55, 0, -.24, -1.10, (-.20, -.08, -.10), (0, .50, .85), L((.08, .38, .42), (.05, .74, -.66), None, (1, -.2, 0))),
}
#: Hips: how far down, turned, tipped; right and left foot (x, z, turned, heel up).
SIDE = (.10, -.30, .02, (-.15, -.20, -.75, 0.), (.11, .22, .05, 0.))       # the left foot ahead, side on
LEAD = (.09, .22, .02, (-.13, .22, -.05, 0.), (.14, -.20, .70, 0.))        # the right foot ahead
DEEP = (.26, .46, .10, (-.15, .54, 0., 0.), (.20, -.30, .78, .22))         # a long step on the right foot
LEFT = (.22, -.42, .08, (-.20, -.28, -.75, .22), (.14, .48, 0., 0.))       # and on the left
EVEN = (.07, 0., .02, (-.17, .06, -.25, 0.), (.17, .02, .25, 0.))
ARCHER = (.07, -.62, .0, (-.12, -.24, -1.15, 0.), (.09, .26, -.15, 0.))
STANDS = {
    'thu_rest': LEAD, 'thu_back': (.16, -.05, .04, (-.14, .14, -.10, .15), (.16, -.30, .70, 0.)), 'thu_out': DEEP, 'thu_far': (.32, .52, .14, (-.15, .68, 0., 0.), (.20, -.26, .82, .28)), 'thu_wide': (.12, -.22, .02, (-.17, .10, -.40, 0.), (.15, -.12, .35, 0.)),
    'thu_across': (.14, .22, .04, (-.15, .22, .05, 0.), (.17, -.18, .55, .1)), 'thu_low': (.22, .05, .08, (-.17, .22, -.10, 0.), (.17, -.22, .55, 0.)), 'thu_up': LEAD, 'thu_sky': EVEN, 'thu_down': (.30, .20, .12, (-.16, .40, 0., 0.), (.18, -.28, .60, .3)),
    'riu_rest': EVEN, 'riu_high': (.04, -.05, -.02, (-.17, .10, -.20, 0.), (.17, -.10, .30, 0.)),
    'dao_rest': LEAD, 'dao_r0': (.10, -.25, .02, (-.16, -.04, -.45, 0.), (.13, .14, .10, 0.)), 'dao_r1': DEEP, 'dao_l0': LEAD, 'dao_l1': LEFT, 'dao_open': EVEN, 'dao_shut': (.24, .06, .10, (-.15, .40, -.05, 0.), (.17, -.22, .45, .2)), 'dao_high': (.02, 0., -.03, (-.15, .10, -.15, 0.), (.15, -.06, .2, 0.)), 'dao_down': (.34, .06, .16, (-.16, .44, -.05, 0.), (.18, -.24, .45, .25)),
    'khi_rest': SIDE, 'khi_back': (.14, -.40, .02, (-.17, -.22, -.80, 0.), (.12, .22, .05, 0.)), 'khi_stab': DEEP, 'khi_out': SIDE, 'khi_across': (.16, .22, .05, (-.15, .24, 0., 0.), (.17, -.18, .50, .1)), 'khi_pull': SIDE, 'khi_bash': LEFT, 'khi_high': (.06, -.24, -.02, (-.15, -.12, -.55, 0.), (.12, .18, .05, 0.)), 'khi_chop': DEEP, 'khi_kneel': (.42, -.25, .10, (-.15, -.34, -.30, .7), (.15, .26, .05, 0.)),
    'tru_rest': EVEN, 'tru_back': (.12, -.35, .0, (-.16, -.18, -.70, 0.), (.12, .18, .05, 0.)), 'tru_point': (.18, .30, .06, (-.15, .34, 0., 0.), (.17, -.20, .60, .15)), 'tru_side': LEAD, 'tru_wave': SIDE, 'tru_palm': (.18, -.34, .06, (-.18, -.22, -.60, .15), (.14, .36, 0., 0.)), 'tru_sky': (.0, 0., -.02, (-.12, .02, -.20, 0.), (.12, .02, .20, 0.)), 'tru_slam': (.20, .10, .08, (-.16, .26, 0., 0.), (.17, -.18, .45, .1)),
    'cun_rest': (.05, -.25, .02, (-.14, -.12, -.70, 0.), (.12, .14, .05, 0.)), 'cun_nock': ARCHER, 'cun_draw': ARCHER, 'cun_loose': ARCHER, 'cun_low': (.34, -.62, .02, (-.16, -.34, -1.0, .5), (.10, .36, -.10, 0.)), 'cun_lowoff': (.34, -.62, .02, (-.16, -.34, -1.0, .5), (.10, .36, -.10, 0.)), 'cun_up': ARCHER, 'cun_upoff': ARCHER,
}
#: How the hands hold: a number is how far down the handle the left one is, `each` means every hand has its own.
STANCES = {
    'gthu': (.34, [('thu_rest', 0, 1.)]), 'griu': (.27, [('riu_rest', 0, 1.)]), 'gdao': ('each', [('dao_rest', 0, 1.)]),
    'gkhi': ('each', [('khi_rest', 0, 1.)]), 'gtru': ('each', [('tru_rest', 0, 1.)]), 'gcun': ('each', [('cun_rest', 0, 1.)]),
}
at = lambda *keys: [(t, n, 0) for t, n in keys]
ACTED = {
    'thu1': ('gthu', at((.10, 'thu_back'), (.20, 'thu_out'), (.32, 'thu_out')), .26, .66),
    'thu2': ('thu1', at((.11, 'thu_wide'), (.23, 'thu_across'), (.36, 'thu_across')), .28, .68),
    'thu3': ('thu2', at((.12, 'thu_low'), (.24, 'thu_up'), (.36, 'thu_up')), .29, .70),
    'thu4': ('thu3', at((.10, 'thu_back'), (.18, 'thu_out'), (.26, 'thu_back'), (.36, 'thu_far'), (.50, 'thu_far')), .42, .86),
    'thu5': ('gthu', [(.14, 'turn', .12), (.40, 'turn', .58), (.52, 'thu_back', 0), (.62, 'thu_back', 0), (.72, 'thu_far', 0), (.98, 'thu_far', 0)], .82, 1.30),
    'thu6': ('gthu', at((.40, 'thu_sky'), (1.35, 'thu_sky'), (1.55, 'thu_low'), (1.72, 'thu_back'), (1.86, 'thu_down'), (2.30, 'thu_down')), 2.30, 2.70),

    'riu1': ('griu', [(.18, 'riu_high', 0), (.26, 'riu_high', 0), (.42, 'cut', .57), (.60, 'cut', .68)], .46, 1.04),
    'riu2': ('riu1', [(.16, '~sweep', .17), (.38, '~sweep', .33), (.58, '~sweep', .53)], .44, 1.00),
    'riu3': ('riu2', [(.24, 'turn', .58), (.32, 'turn', .60), (.48, 'turn', .77), (.76, 'turn', 1.0)], .60, 1.16),
    'riu4': ('griu', [(.20, 'dash', .13), (.36, 'riu_high', 0), (.58, 'riu_high', 0), (.74, 'cut', .56), (1.10, 'cut', .70)], .94, 1.50),
    'riu5': ('griu', [(.40, 'riu_high', 0), (1.30, 'riu_high', 0), (1.62, 'turn', .58), (1.76, 'turn', .60), (1.94, 'turn', .77), (2.36, 'turn', 1.0)], 2.36, 2.80),

    'dao1': ('gdao', at((.06, 'dao_r0'), (.16, 'dao_r1'), (.24, 'dao_r1')), .17, .52),
    'dao2': ('dao1', at((.06, 'dao_l0'), (.16, 'dao_l1'), (.24, 'dao_l1')), .17, .52),
    'dao3': ('dao2', at((.09, 'dao_open'), (.20, 'dao_shut'), (.30, 'dao_shut')), .22, .58),
    'dao4': ('dao3', at((.07, 'dao_r0'), (.15, 'dao_r1'), (.21, 'dao_l0'), (.30, 'dao_l1'), (.40, 'dao_l1')), .32, .72),
    'dao5': ('gdao', at((.16, 'dao_high'), (.30, 'dao_high'), (.42, 'dao_down'), (.62, 'dao_down')), .50, 1.00),
    'dao6': ('gdao', at((.30, 'dao_open'), (.62, 'dao_open'), (.74, 'dao_shut'), (.86, 'dao_r0'), (.96, 'dao_r1'), (1.06, 'dao_l0'), (1.16, 'dao_l1'), (1.28, 'dao_open'), (1.38, 'dao_shut'), (1.50, 'dao_r0'), (1.60, 'dao_r1'), (1.74, 'dao_high'), (1.88, 'dao_high'), (1.98, 'dao_down'), (2.30, 'dao_down')), 2.30, 2.60),

    'khi1': ('gkhi', at((.10, 'khi_back'), (.21, 'khi_stab'), (.32, 'khi_stab')), .25, .68),
    'khi2': ('khi1', at((.12, 'khi_out'), (.24, 'khi_across'), (.36, 'khi_across')), .28, .70),
    'khi3': ('khi2', at((.12, 'khi_pull'), (.24, 'khi_bash'), (.40, 'khi_bash')), .32, .76),
    'khi4': ('gkhi', at((.14, 'khi_pull'), (.26, 'khi_bash'), (.40, 'khi_bash'), (.54, 'khi_high'), (.64, 'khi_high'), (.76, 'khi_chop'), (.98, 'khi_chop')), .84, 1.34),
    'khi5': ('gkhi', at((.34, 'khi_high'), (.70, 'khi_high'), (.96, 'khi_kneel'), (2.10, 'khi_kneel')), 2.10, 2.50),

    'tru1': ('gtru', at((.13, 'tru_back'), (.27, 'tru_point'), (.42, 'tru_point')), .36, .80),
    'tru2': ('tru1', at((.13, 'tru_side'), (.27, 'tru_wave'), (.42, 'tru_wave')), .36, .80),
    'tru3': ('tru2', at((.12, 'tru_back'), (.26, 'tru_palm'), (.44, 'tru_palm')), .38, .84),
    'tru4': ('gtru', at((.24, 'tru_sky'), (.54, 'tru_sky'), (.68, 'tru_slam'), (.96, 'tru_slam')), .84, 1.36),
    'tru5': ('gtru', at((.40, 'tru_sky'), (1.60, 'tru_sky'), (1.78, 'tru_slam'), (2.40, 'tru_slam')), 2.40, 2.80),

    'cun1': ('gcun', at((.12, 'cun_nock'), (.28, 'cun_draw'), (.34, 'cun_draw'), (.38, 'cun_loose'), (.50, 'cun_loose')), .46, .84),
    'cun2': ('cun1', at((.12, 'cun_nock'), (.27, 'cun_low'), (.33, 'cun_low'), (.37, 'cun_lowoff'), (.50, 'cun_lowoff')), .46, .84),
    'cun3': ('cun2', at((.11, 'cun_nock'), (.25, 'cun_draw'), (.31, 'cun_draw'), (.35, 'cun_loose'), (.48, 'cun_loose')), .44, .82),
    'cun4': ('gcun', at((.16, 'cun_nock'), (.42, 'cun_low'), (.86, 'cun_low'), (.90, 'cun_lowoff'), (1.10, 'cun_lowoff')), .98, 1.44),
    'cun5': ('gcun', at((.30, 'cun_nock'), (.70, 'cun_up'), (1.42, 'cun_up'), (1.46, 'cun_upoff'), (2.20, 'cun_upoff')), 2.20, 2.60),
}
GAITS = {
    # spear: carried level by the hip, ready to run somebody through
    'gthu_walk': (.90, .34, dict(legs='stride', wide=.05, drop=.04, stride=1.10, lean=.06, swing=.16, turn=.18, h=(-.14, -.32, .22), d=(.34, .34, .88)), dict(wide=.02, drop=.02)),
    'gthu_run': (.62, .34, dict(legs='jog', wide=.03, drop=.03, lean=.32, swing=.18, turn=.14, h=(-.14, -.28, .22), d=(.30, .16, .94)), dict(wide=.01, lean=.28)),
    # axe: a woodsman's roll, the head high beside the shoulder
    'griu_walk': (1.04, .27, dict(legs='stride', wide=.09, drop=.05, stride=1.12, lean=.02, swing=.28, sway=.04, bob=.028, h=(-.16, -.20, .24), d=(-.30, .90, .10)), dict(wide=.045, sway=.03, swing=.22)),
    'griu_run': (.72, .27, dict(legs='jog', wide=.07, drop=.03, lean=.28, swing=.30, bob=.035, h=(-.18, -.20, .18), d=(-.40, .72, -.50)), dict(wide=.03, swing=.24)),
    # sabres: a dancer's quick, low steps, the blades trailing on both sides
    'gdao_walk': (.80, 'each', dict(legs='stride', wide=.02, drop=.05, stride=1.02, lean=.12, swing=.22, h=(-.27, -.38, .02), d=(-.34, -.30, -.88), arm=.05, left=L((.27, -.38, .02), (.34, -.30, -.88))), dict(wide=.0, drop=.03)),
    'gdao_run': (.56, 'each', dict(legs='sprint', wide=.01, drop=.02, stride=.72, lean=.40, swing=.22, h=(-.30, -.30, -.12), d=(-.44, -.06, -.90), arm=.05, bounce=.65, left=L((.30, -.30, -.12), (.44, -.06, -.90))), dict(wide=.0, lean=.34)),
    # shield: behind the board, a short steady step
    'gkhi_walk': (.88, 'each', dict(legs='stride', wide=.06, drop=.07, stride=.98, lean=.10, swing=.10, turn=-.18, h=(-.30, -.36, .02), d=(-.16, .36, .92), arm=.02, left=SHIELD(.07, -.23, .31)), dict(wide=.03, drop=.05)),
    'gkhi_run': (.62, 'each', dict(legs='jog', wide=.04, drop=.05, lean=.34, swing=.16, turn=-.20, h=(-.32, -.32, -.10), d=(-.30, .10, .95), arm=.04, left=SHIELD(.08, -.23, .30)), dict(wide=.015, lean=.30)),
    # staff: a wanderer, the staff set down with every other step
    'gtru_walk': (.98, 'each', dict(legs='stride', wide=.02, drop=.0, stride=1.04, lean=.03, swing=.12, h=(-.29, -.16, .22), d=(.02, 1, .06), arm=.05, bob=.022, tilt=.10, left=L((.24, -.42, .02), (.10, -.10, 1))), dict(wide=.0)),
    'gtru_run': (.62, 'each', dict(legs='jog', wide=.02, lean=.28, swing=.18, h=(-.29, -.26, .10), d=(-.10, .62, .78), arm=.05, left=L((.26, -.26, .10), (.10, .30, .95))), dict(wide=.0, lean=.24)),
    # bow: a hunter, bent a little, the bow low at the left side
    'gcun_walk': (.86, 'each', dict(legs='stride', wide=.03, drop=.04, stride=1.04, lean=.12, swing=.14, turn=-.14, h=(-.22, -.40, .06), d=(-.10, .20, .97), arm=.05, left=L((.27, -.34, .16), (.20, .66, .72))), dict(wide=.01)),
    'gcun_run': (.58, 'each', dict(legs='sprint', wide=.02, drop=.02, stride=.72, lean=.36, swing=.20, turn=-.10, h=(-.26, -.28, .04), d=(-.10, .30, .95), arm=.09, bounce=.65, left=L((.29, -.30, .10), (.24, .30, .92))), dict(wide=.0, lean=.30)),
}
for mine, theirs in ((BUILT, sword.BUILT), (STANDS, sword.STANDS), (STANCES, sword.STANCES), (ACTED, sword.ACTED), (GAITS, sword.GAITS)): theirs.update(mine)
