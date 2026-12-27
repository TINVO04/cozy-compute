"""Socks, gloves and footwear. Patterns use rest coordinates, never the walking pose."""
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from vrm import Vrm
from pack import runs_of, hidden

# Height above the ankle as a fraction of the lower leg. Gloves use the forearm.
KNITTED = {
    'tat-trang': (.13, 'rib', 'fff9e9', 'e2d8c8', 'ede6da'),
    'tat-den': (.15, 'rib', '292837', '161521', '484758'),
    'tat-mint': (.22, 'wave', 'a9f0d6', '308f96', 'ffffed'),
    'tat-tennis': (.38, 'double', 'fffaf2', '20483a', 'ce4733'),
    'tat-ro': (.56, 'double', '262940', 'f34642', 'fff4db'),
    'tat-caro': (.63, 'check', '674032', 'dab07a', 'fff4dc'),
    'tat-cau-vong': (.71, 'rainbow', 'fff5e2', '9a65bb', 'ff7276'),
    'tat-tuyet': (.87, 'nordic', '284072', '7fcaec', 'fffcec'),
    'tat-noel': (.9, 'candy', 'c92943', 'fff5dd', '258068'),
    'tat-goi': (.95, 'double', 'fffaf0', '263651', '263651'),
    'tat-than': (.96, 'rib', '252435', '484261', '161524'),
    'tat-ren': (1.28, 'lace', 'fff3e4', 'c68878', 'f3c9b8'),
    'tat-dai-den': (1.35, 'double', '242134', '626280', 'abaac7'),
    'tat-tim': (1.38, 'wave', 'af97df', '462d78', 'fff2f6'),
    'gang-mo-to': (.26, 'race', '262237', 'bf3b37', 'fbce6b'),
    'gang-len': (.36, 'nordic', 'bf273f', 'fa9367', 'fff7ea'),
    'gang-bep': (.24, 'check', 'fff9ef', '333046', 'fcbd5a'),
    'gang-le-phuc': (.32, 'rib', 'fffaee', 'c7a472', 'eedabc'),
    'gang-nhung': (1.22, 'lace', '281d32', 'cbab61', '8c536e'),
    'gang-bang': (.62, 'double', '4eb1d2', '262849', 'f5fafb'),
}
SHOES = {
    'giay-san-dau': ('bot-nau', 'court', 'b92d3e', 'fff4de', '25243b'),
    'giay-chay': ('giay-nau-nam', 'bolt', '254d85', '82eddd', 'f4ff98'),
    'giay-van': ('giay-nau-nam', 'check', '27263a', 'fff9eb', 'e64541'),
    'giay-vai': ('giay-nau-nu', 'canvas', 'eddfbf', 'fffaf2', '548272'),
    'giay-luoi': ('giay-nau-nam', 'buckle', '3e2130', '201b28', 'ffcc72'),
    'giay-tay': ('giay-nau-nam', 'oxford', '663927', '241820', 'f6c884'),
    'giay-bup-be': ('giay-nau-nu', 'mary', 'a51539', '331632', 'ffc078'),
    'got-ngoc': ('giay-hong', 'pearl', 'fef1da', 'a06850', 'efbe6e'),
    'got-dem': ('giay-hong', 'night', '24223a', 'b82647', 'd19b56'),
    'bot-da': ('bot-nau', 'biker', '26222b', '171321', 'dfa958'),
    'bot-tuyet': ('bot-nau', 'snow', 'dfebe9', '416da3', '98d2ed'),
    'bot-rung': ('bot-nau', 'hike', '866031', '342831', 'ffa039'),
}
SLIDES = {'dep-ho': ('253661', 'f9fbf0', '35c7c5'), 'dep-nha': ('f5919d', 'fff5ec', 'ad4d69')}


def grid(width, low, high):
    t = (np.arange(512)+.5)/512
    return np.meshgrid((t-.5)*width, high-t*(high-low))


def paint(pic, mask, color):
    pic[mask, :3] = list(bytes.fromhex(color))


def toe_box(v, a, pos, normal, tri):
    """Replace the five toes by one round knitted cap, starting at a closed forefoot loop."""
    sole = pos[:, 1].min()
    tip = pos[pos[:, 1] < .12, 2].min()
    seam = -.096 if tip < -.14 else -.058
    _, weld = np.unique(pos.round(5), axis=0, return_inverse=True)
    weld = weld.reshape(-1)
    keep = np.ones(len(tri), bool)
    skin = {k:v.read(a[k]) for k in ('JOINTS_0','WEIGHTS_0')}
    for side in (-1, 1):
        toes = (pos[:, 2] < seam) & (pos[:, 1] < .13) & (side*pos[:, 0] > 0)
        removed = np.flatnonzero(toes[tri].any(1))
        keep[removed] = False
        # Interior edges occur twice in opposite directions, even at UV seams.
        edges = {}
        for face in tri[removed]:
            for i in range(3):
                u, w = face[i], face[(i+1)%3]
                key = weld[u], weld[w]
                if key[::-1] in edges: del edges[key[::-1]]
                else: edges[key] = u
        links = dict(edges.keys())
        at = next(iter(links))
        loop = []
        while at in links:
            nxt = links.pop(at)
            loop.append(edges[at,nxt])
            at = nxt
        assert not links and len(loop) >= 10 and at == weld[loop[0]]
        ring = pos[loop]
        centre = (ring.max(0)+ring.min(0))/2
        angle = np.arctan2((ring[:,1]-centre[1])/np.ptp(ring[:,1]), (ring[:,0]-centre[0])/np.ptp(ring[:,0]))
        # Reuse only vertices that no surviving triangle references. Transfer weights
        # from the nearest point on this foot so the cap bends at the toe joint.
        free = iter(np.flatnonzero(toes))
        points, faces, last = {}, [], loop
        for reach, scale in ((.28,1),(.58,.96),(.79,.83),(.93,.56),(.99,.25)):
            row = []
            for theta in angle:
                index = next(free)
                row.append(index)
                points[index] = [centre[0]-side*.008*reach + np.ptp(ring[:,0])*.5*scale*np.cos(theta),
                                 sole+.013+.004*(1-reach)+(.017-.006*reach)*scale*np.sin(theta),
                                 seam+(tip-.002-seam)*reach]
            for j in range(len(row)):
                faces.extend([(last[j-1],last[j],row[j]),(last[j-1],row[j],row[j-1])])
            last = row
        centre_id = next(free)
        points[centre_id] = [centre[0]-side*.008, sole+.013, tip-.002]
        faces.extend((last[j-1], last[j], centre_id) for j in range(len(last)))
        verts = list(points)
        original = np.unique(tri[removed])
        old = pos[tri[removed]].mean(1)
        nearby = original[cKDTree(pos[original]).query(list(points.values()))[1]]
        for data in skin.values(): data[verts] = data[nearby]
        pos[verts] = list(points.values())
        q = pos[np.array(faces)]
        normal[verts] = 0
        for face, n in zip(faces, np.cross(q[:,1]-q[:,0], q[:,2]-q[:,0])):
            for index in face:
                if index in points: normal[index] += n
        normal[verts] /= np.linalg.norm(normal[verts],axis=1,keepdims=True)
        # Preserve a one-to-one body triangle lookup for the shoe occlusion mask.
        for face, near in zip(faces, cKDTree(old).query(q.mean(1), k=len(faces))[1]):
            dest = next(i for i in removed[near] if not keep[i])
            tri[dest] = face
            keep[dest] = True
    for k,data in skin.items(): a[k] = v.write(data, 'VEC4', 34962)
    a['NORMAL'] = v.write(normal, 'VEC3', 34962)
    return keep


def knit(v, p, name, pos, tri):
    height, pattern, base, trim, accent = KNITTED[name]
    hand = name.startswith('gang-')
    start, end = ('leftHand', 'leftLowerArm') if hand else ('leftFoot', 'leftLowerLeg')
    joint, bend = [v.place(v.bones()[k]) for k in (start, end)]
    along = abs(joint[0])-abs(pos[:, 0]) if hand else pos[:, 1]-joint[1]
    edge = height * abs((bend-joint)[0 if hand else 1])
    a = p['attributes']
    normal = v.read(a['NORMAL'])
    keep = np.ones(len(tri),bool) if hand else toe_box(v,a,pos,normal,tri)
    chosen = np.flatnonzero(keep & (along[tri].min(1) < edge))
    # Retain the source triangle numbers so shoes and sleeves can mask the same
    # triangles on these fitted pieces as on bare skin. Leave skin under hems.
    covered = np.flatnonzero(~keep | (along[tri].max(1) < edge-.004))
    v.g['asset']['extras'] = {'hides': runs_of(covered), 'underlay': runs_of(chosen)}
    p['indices'] = v.write(tri[chosen].reshape(-1, 1).astype('<u4'), 'SCALAR', 34963)
    if not hand:
        # Unroll the foot towards the tip so the contrast toe seam does not wrap up the leg.
        along = pos[:, 1]-joint[1]+np.minimum(pos[:, 2]+.025,0)*np.clip((joint[1]-pos[:,1])/.04,0,1)
    a['POSITION'] = v.write((pos + .0012*normal).astype('<f4'), 'VEC3', 34962)
    across = pos[:, 1]-joint[1] if hand else abs(pos[:, 0])-abs(joint[0])
    low, high = along[tri[chosen]].min()-.012, along[tri[chosen]].max()+.012
    width = 2 * (abs(across[tri[chosen]]).max()+.01)
    uv = np.c_[.5+across/width, (high-along)/(high-low)]
    a['TEXCOORD_0'] = v.write(uv.astype('<f4'), 'VEC2', 34962)
    x, y = grid(width, low, high)
    d = edge-y
    pic = np.empty((512, 512, 4), 'u1')
    pic[:, :, :3] = list(bytes.fromhex(base))
    pic[:, :, 3] = np.clip(128 + d*150000, 0, 255)
    def band(at, w, c): paint(pic, abs(d-at) < w/2, c)
    wave = np.cos(x*215)
    if pattern == 'rib':
        paint(pic, (d < .035) & (np.cos(x*970) > .05), accent)
        band(.006, .006, trim)
    elif pattern == 'double':
        band(.023, .015, trim)
        band(.048, .009, accent)
    elif pattern == 'race':
        band(.022, .026, trim)
        for k in range(3): paint(pic, abs(d-.06-.025*k-.46*abs(x)) < .006, accent if k == 0 else trim)
    elif pattern == 'check':
        paint(pic, np.cos(x*102)*np.cos(d*102) < 0, trim)
        paint(pic, abs((x+d) % .062-.031) < .0016, accent)
        band(.015, .03, base)
    elif pattern == 'wave':
        band(.012, .024, trim)
        for k in range(2): paint(pic, abs(d-.043-.018*k-.006*wave) < .006, accent if k else trim)
    elif pattern == 'lace':
        band(.028, .056, accent)
        for k in range(3): paint(pic, abs(d-.009-.021*k-.007*wave) < .0028, trim)
        paint(pic, (wave < -.25) & (abs(d-.027) < .005), base)
    elif pattern == 'candy':
        paint(pic, (d+.32*x) % .067 < .031, trim)
        band(.019, .038, accent)
        band(.018, .005, 'f6c865')
    elif pattern == 'rainbow':
        for i, c in enumerate(['fb4b64','ff9b33','fed944','5ebf7b','4a9ade',trim]):
            band(.016+.016*i, .016, c)
    elif pattern == 'nordic':
        for off in (.012, .094): band(off, .01, trim)
        paint(pic, abs(abs(x % .048-.024)+abs(d-.053)-.019) < .005, accent)
        paint(pic, abs(x % .048-.024)+abs(d-.053) < .009, trim)
    if not hand:
        paint(pic, y < low+.053, accent)
        band(edge-low-.057,.005,trim)
    return pic


def shoe(v, p, name, pos):
    _, style, base, trim, accent = SHOES[name]
    h = (pos[:, 1]-pos[:, 1].min())/np.ptp(pos[:, 1])
    z = (pos[:, 2]-pos[:, 2].min())/np.ptp(pos[:, 2])
    z += .85*(abs(pos[:, 0])-.05)*h
    uv = np.c_[.08+.84*z, .95-.90*h]
    p['attributes']['TEXCOORD_0'] = v.write(uv.astype('<f4'), 'VEC2', 34962)
    u, y = grid(1/.84, -.05/.9, .95/.9)
    u += .5
    pic = np.empty((512, 512, 3), 'u1')
    pic[:] = list(bytes.fromhex(base))
    def draw(mask, c): paint(pic, mask, c)
    white, ink = 'fff8e9', '201b2a'
    sporty = style in ('court','canvas','bolt','check')
    if sporty:
        draw((u < .19) | (u > .88) | (y > .89), trim)
        if style == 'check': draw((np.cos(u*40)*np.cos(y*16) > 0) & (y < .73), trim)
        elif style == 'bolt': draw(abs(y-.38-.55*(u-.45)-.11*(u < .65)) < .069, accent)
        else:
            for k in range(2): draw((abs(u+.24*y-.72-.096*k) < .034) & (y < .73), accent)
        for k in range(4): draw((abs(u-.255-.071*k) < .015) & (y > .41+.065*k), white)
    elif style in ('buckle', 'mary', 'oxford'):
        draw((abs(u-.36) < .057) & (y > .36), trim)
        draw((abs(u-.36) < .041) & (abs(y-.58) < .086), accent)
        draw((abs(u-.36) < .024) & (abs(y-.58) < .049), base)
        draw(y > .93, trim)
        if style == 'oxford':
            draw(abs(u-.16-.09*y) < .01, trim)
            draw((u > .29) & (u < .54) & (y > .53) & (np.cos(u*104) > 0), ink)
    elif style in ('pearl', 'night'):
        draw((u > .74) & (y < .34), accent)
        draw((y > .76) | (u < .1), accent)
        draw((u < .14) & (y > .27), trim)
        draw(abs(y-.8) < .014, white)
    else:
        draw((y > .74) | (u < .16) | (u > .92), trim)
        if style == 'biker':
            for k in range(2):
                band = abs(y-.51-.22*k-.08*u)
                draw(band < .074, ink)
                draw((band < .044) & (abs(u-.7) < .056), accent)
                draw((band < .022) & (abs(u-.7) < .036), ink)
        else:
            for k in range(5): draw((abs(y-.34-.1*k) < .018) & (u < .62), accent)
            draw(y > .84, white if style == 'snow' else ink)
            draw(abs(u-.78-.1*y) < .032, accent)
    sole = .18 if style not in ('pearl','night') else .075
    draw(y < sole, white if sporty else trim)
    draw(abs(y-sole) < .026, ink if style != 'night' else accent)
    if style in ('hike', 'biker', 'snow'): draw((y < .08) & (np.cos(u*65) > 0), ink)
    return pic


def slide(v, p, name, pos, tri):
    base, trim, accent = SLIDES[name]
    a = p['attributes']
    normal = v.read(a['NORMAL'])
    keep = toe_box(v,a,pos,normal,tri)
    # Both feet rest with the heel above the toes. Follow that arch for the
    # upper edge of the sole, then bring its underside down to ground level.
    floor = pos[:, 1].min()
    arch = np.interp(pos[:, 2], [-.09,-.06,-.04,-.02,0,.055,.08], [0,.003,.008,.016,.024,.024,.028])
    height = np.maximum(0, pos[:, 1]-floor-arch)
    foot = pos[height < .075, 2]
    depth = (pos[:, 2]-foot.min())/np.ptp(foot)
    chosen = np.flatnonzero(keep & (height[tri].min(1) < .11))
    p['indices'] = v.write(tri[chosen].reshape(-1, 1).astype('<u4'), 'SCALAR', 34963)
    uv = np.c_[.1+.8*depth, .94-5*height]
    a['TEXCOORD_0'] = v.write(uv.astype('<f4'), 'VEC2', 34962)
    shell = pos + .005*normal
    shell[:, 1] *= np.clip(height/.016, 0, 1)
    shell[:, 1] = np.maximum(0, shell[:, 1])
    a['POSITION'] = v.write(shell.astype('<f4'), 'VEC3', 34962)
    u, y = grid(1/.8, -.012, .188)
    u += .5
    pic = np.empty((512, 512, 4), 'u1')
    pic[:, :, :3] = list(bytes.fromhex(base))
    slipper = name == 'dep-nha'
    strap = (u < .53) & (y < .084) & (slipper | (u > .19))
    sole = .016 if slipper else .009+.008*np.clip(u*2,0,1)
    pic[:, :, 3] = 255*((y < sole) | strap)
    paint(pic, (u > .435) if slipper else (abs(u-.32) < .047), trim)
    paint(pic, y < sole, accent)
    paint(pic, y < sole*.39, trim)
    return pic


def footwear(folder, name, build):
    body = folder / f'than-{build}.vrm'
    v = Vrm(folder / f'do-{SHOES[name][0]}@{build}.vrm' if name in SHOES else body)
    _, p = next(v.pieces())
    m = p['material']
    mat = v.g['materials'][m]
    im, _ = v.picture(mat['pbrMetallicRoughness']['baseColorTexture']['index'])
    pos = v.read(p['attributes']['POSITION'])
    tri = v.read(p['indices']).reshape(-1, 3)
    if name in SHOES:
        pic = shoe(v, p, name, pos)
    else:
        mat['name'] = v.vrm['materialProperties'][m]['name'] = 'Knit_CLOTH'
        pic = knit(v,p,name,pos,tri) if name in KNITTED else slide(v,p,name,pos,tri)
    v.repaint(im, Image.fromarray(pic))
    v.keep(lambda *_: True)
    if name in SLIDES: hidden(v, Vrm(body))
    v.save(str(folder / f'do-{name}@{build}.vrm'))
