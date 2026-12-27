"""Packs a whole CC0 figure that somebody can turn into: python tools/anime3d/soul.py <figure.vrm> <out.vrm> [warm]

The figure keeps its own bones and paint. It gets the ink line of the game, and its loose parts are let go of: wings and
tails are moved by `apps/web/src/art/souls.ts`, not by springs.
"""
import sys
from vrm import Vrm

source, out = sys.argv[1:3]
# Shadow and ink: blue for what is pale, brown for what is painted in warm colours.
shade, ink = ([0.9, 0.76, 0.72, 1], [0.2, 0.12, 0.13, 1]) if 'warm' in sys.argv[3:] else ([0.7, 0.8, 0.93, 1], [0.13, 0.17, 0.27, 1])
v = Vrm(source)
v.vrm['secondaryAnimation'] = {'boneGroups': [], 'colliderGroups': []}
v.vrm['blendShapeMaster'] = {'blendShapeGroups': []}
for i, m in enumerate(v.g['materials']):
    m.pop('extensions', None)
    q = v.vrm['materialProperties'][i]
    q['floatProperties'].update(_OutlineWidthMode=1, _OutlineWidth=0.5, _OutlineColorMode=0, _ShadeToony=0.85, _ShadeShift=-0.1)
    q['keywordMap'] = {'MTOON_OUTLINE_WIDTH_WORLD': True, 'MTOON_OUTLINE_COLOR_FIXED': True}
    q['vectorProperties'].update(_OutlineColor=ink, _ShadeColor=shade)
used = v.g.get('extensionsUsed', [])
if 'KHR_materials_unlit' in used: used.remove('KHR_materials_unlit')
for mesh in v.g['meshes']:
    for p in mesh['primitives']:
        p.pop('targets', None)
        for name in ('TANGENT', 'COLOR_0', 'TEXCOORD_1'): p['attributes'].pop(name, None)
v.save(out)
