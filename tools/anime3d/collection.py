"""Studio patterns for both builds. Run after tailor.py."""
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
from shutil import copyfile
import sys
import numpy as np
from PIL import Image, ImageDraw
from pack import runs_of, hide
from lounge import LOUNGE, lounge, camisole
from capsule import CAPSULE, capsule, TANKS, tank
from menswear import JACKETS, BOTTOMS, menswear
from footwear import KNITTED, SHOES, SLIDES, footwear
from repaint import light, repaint
from tailor import HOOD, STRINGS, away, star, folds, taken_in
from vrm import Vrm

# Pattern, fabric and contrast in the UV layouts of tailor.py.
PATTERNS = {
    'canh-sat': ('badge', '253859', 'f8bf56'),
    'hoc-duong': ('blazer', '2b4665', 'bc4354'),
    'sinh-vien': ('college', '275e55', 'f5e2be'),
    'nha-hang': ('vest', '432f39', 'e4b464'),
    'phuc-vu': ('apron', '255461', 'faf2e3'),
    'bep-truong': ('chef', 'fffaf1', '292f41'),
    'giao-mon': ('parcel', 'ed6531', 'fff2d1'),
    'tai-xe-xanh': ('rider', '138359', 'c0f692'),
    'di-cho': ('market', 'f3c340', '155965'),
    'cong-so': ('shirt', 'c3dae9', '34527b'),
    'vest-dem': ('blazer', '272639', '9283bf'),
    'y-te': ('scrub', '349599', 'f6ffff'),
    'da-chien': ('field', '5e7049', '292e28'),
    'tiep-vien': ('flight', '293870', 'f25254'),
    'khach-san': ('bell', '982d45', 'f0c362'),
    'cong-trinh': ('safety', 'f57922', 'e3fd82'),
    'ao-tuyet': ('snow', '3456a0', '58eddb'),
    'ao-van-truot': ('snow', 'b43771', 'ffcd58'),
    'ao-yeu-tinh': ('elf', '1f8257', 'd73642'),
    'ao-tho': ('bunny', 'ffc4d4', 'fff8eb'),
    'ao-ngu': ('moon', '605d99', 'ffe297'),
    'ao-bien': ('sun', '27bbc2', 'ffdf57'),
    'ao-tet': ('blossom', 'bb223c', 'ffcf64'),
    'dam-satin': ('satin', '722047', 'f0aa9c'),
    'dam-lua-cheo': ('wrap', '9e183d', 'ffcd94'),
    'dam-duoi-song': ('wave', '155064', '98f8df'),
    'dam-nhung': ('velvet', '211d38', 'edcbef'),
    'quan-lua-nga': ('silk', 'fff5df', 'dfbd8a'),
    'quan-lua-den': ('silk', '28263b', 'b79561'),
    'quan-lua-do': ('silk', 'ac1e3d', 'ffca68'),
    'dam-vang': ('spark', 'dc9537', 'fff1ad'),
    'dam-bac': ('spark', '858eb2', 'fffaff'),
    'dam-tim': ('heart', 'e0476e', 'ffe5dc'),
    'dam-phu-thuy': ('witch', '39245d', 'ff9f43'),
    'dam-thien-than': ('angel', 'f6f4ff', 'dbad52'),
    'dam-ac-quy': ('devil', '312138', 'ef3646'),
    'ao-ba-tuoc': ('vampire', '282336', 'ae1f44'),
    'quan-tay': ('pants', '24263b', '474963'),
    'quan-ngu': ('pants', '605d99', 'ffe297'),
    'quan-tuyet': ('pants', '192f5c', '58eddb'),
    'quan-boi': ('shorts', '177d99', 'ffe088'),
    'cao-got': ('heels', 'b42747', 'e8b971'),
}


def fabric(pattern, base, accent):
    def paint(p):
        h, w = p.shape[:2]
        im = Image.new('RGB', (1024, 1024), base)
        d = ImageDraw.Draw(im)
        white, dark, gold = '#fff7e7', '#26263b', '#ffcf65'
        def bar(x,y,a,b,color=accent): d.rectangle((x,y,a,b),color)
        def poly(points,color=accent): d.polygon(points,color)
        def dot(x,y,r,color=accent): d.ellipse((x-r,y-r,x+r,y+r),color)
        def glint(x,y,r,n=4): poly([tuple(t) for t in star(x,y,r,n)])
        def studs(xs,ys,color=accent):
            for x in xs:
                for y in ys: dot(x,y,9,color)
        def pocket(x):
            poly([(x-43,620),(x+43,620),(x+43,696),(x,716),(x-43,696)],dark)
            bar(x-44,620,x+44,635); dot(x,649,6)
        shade = folds(p,226,.78)
        if pattern == 'heels':
            shade = np.clip(light(p)/157,.43,1.28)
            bar(0,854,1024,918)
        elif pattern == 'silk':
            shade = .62 + np.clip(light(p)/40,.45,1.4)*.38
            bar(0,970,1024,978); bar(0,991,1024,995)
        elif pattern in ('shorts','pants'):
            shade = np.clip(light(p)/40,.56,1.25)
            bar(0,54,1024,92)
            for x in (256,768): bar(x-9,92,x+9,1024)
            if pattern == 'shorts':
                bar(0,430,1024,470); bar(0,480,1024,500,white); away(p,(0,500,w,h))
            elif base == '#605d99':
                for y in range(150,1000,122):
                    for x in range(60,1024,120): glint(x,y,17)
        elif pattern in ('wrap','wave','velvet'):
            shade = folds(p,234,1.15)
            # The bodice and skirt occupy separate strips. Keep the lining intact at the overlap.
            sleeve = {'wrap':175, 'wave':241, 'velvet':464}[pattern]
            for edge in (0,759):
                bar(edge,sleeve-16,edge+265,sleeve)
                away(p,(edge,sleeve,edge+265,531))
            away(p,(330,180,700,250))
            bar(266,511,758,551)
            if pattern == 'wrap':
                # The left lapel tucks under the right at the crossing.
                poly([(410,260),(429,260),(520,379),(510,392)])
                poly([(615,260),(596,260),(424,517),(442,517)])
                poly([(436,550),(445,550),(612,967),(595,967)])
                for x,y in [(418,521),(470,545),(490,606),(521,669),(554,699),(560,757),(610,823)]:
                    for a in np.arange(5)*np.pi*.4: dot(x+np.cos(a)*13,y+np.sin(a)*13,9)
                    dot(x,y,6,white)
                bar(0,955,1024,967)
            elif pattern == 'wave':
                for shift in (0,32,64):
                    d.line([(348,273+shift),(512,390+shift),(680,273+shift)],accent,12)
                hem = [(x,925+63*np.cos(x*np.pi/512)) for x in range(0,1025,8)]
                d.line(hem,accent,24); away(p,polygons=[hem+[(1024,1024),(0,1024)]])
                for x in range(0,1024,64): glint(x,805+58*np.cos(x*np.pi/512),17)
            else:
                for x in range(380,650,22): dot(x,375-.005*(x-512)**2,8)
                glint(512,399,29)
                for x in range(0,1024,64):
                    d.arc((x-32,801,x+32,865),0,180,accent,8); glint(x,787,15)
                away(p,(0,868,1024,1024))
        elif pattern in ('spark','heart','witch','angel','devil','satin','apron','blossom'):
            shade = folds(p,234,1.1)
            if pattern == 'blossom':
                bar(430,250,600,278)
                for x,y in [(525,302),(565,341),(593,388),(608,436)]: dot(x,y,8)
                for x,y in [(466,396),(606,761),(541,816),(611,901),(432,927),(60,899),(960,860)]:
                    for a in np.arange(5)*np.pi*.4: dot(x+np.cos(a)*23,y+np.sin(a)*23,16)
                    dot(x,y,10,white)
                away(p,(330,180,700,250),polygons=[[(x-14,556),(x+14,556),(x+132,1024),(x-132,1024)] for x in (252,772)])
            else:
                bar(266,511,758,554); bar(0,948,1024,972)
                if pattern not in ('witch','devil'):
                    bar(0,248,266,270); bar(758,248,1024,270)
                    away(p,(0,270,266,532),(759,270,1024,532))
                if pattern == 'apron':
                    for x in (410,586): bar(x,260,x+28,532)
                    bar(410,352,614,540); poly([(378,542),(646,542),(702,897),(322,897)])
                    bar(420,655,604,748,base); bar(420,660,604,671)
                elif pattern in ('spark','angel','witch'):
                    for x,y,r in np.random.default_rng(4).integers([8,580,7],[1016,935,36],(51,3)): glint(x,y,r,5 if pattern=='witch' else 4)
                    glint(512,393,79,5 if pattern=='witch' else 4)
                elif pattern=='heart':
                    for x,y,r in [(512,363,44)]+[(x,829,28) for x in range(64,1024,128)]:
                        dot(x-r*.76,y,r);dot(x+r*.76,y,r);poly([(x-r*1.66,y+r*.45),(x+r*1.66,y+r*.45),(x,y+r*2.3)])
                else:
                    for x in range(0,1024,128): poly([(x,970),(x+64,785 if pattern=='devil' else 910),(x+128,970)])
                    poly([(350,271),(462,271),(620,512),(575,512)])
                    poly([(590,271),(676,271),(489,512),(433,512)])
        else:
            if pattern not in ('bunny','snow','college','moon'): away(p,*STRINGS,polygons=[HOOD])
            if pattern in ('blazer','flight','vest','vampire','shirt'):
                poly([(425,479),(599,479),(512,750)],white)
                poly([(490,524),(534,524),(522,553),(531,661),(512,699),(493,661),(502,553)])
                for s in (-1,1):
                    poly([(512+s*x,y) for x,y in [(80,485),(132,546),(93,568),(118,585),(0,752)]],dark if pattern!='vampire' else accent)
                if pattern=='vest': bar(0,0,312,504,white);bar(712,0,1024,504,white)
                if pattern=='flight': bar(557,627,659,648,gold);dot(608,638,20,gold)
                studs([514],[770,826],gold)
            elif pattern in ('chef','bell'):
                bar(434,523,445,999); studs([465,571],range(606,943,74)); bar(90,853,940,895)
                if pattern=='bell': bar(332,525,420,555);bar(604,525,692,555)
            elif pattern in ('field','badge','scrub'):
                pocket(414);bar(505,525,518,1024)
                if pattern=='scrub': bar(587,585,617,684);bar(553,619,651,649)
                elif pattern=='badge': glint(604,650,61,5);studs([532],range(585,968,85))
                else:
                    pocket(610)
                    for x in (112,847): bar(x,175,x+67,255);glint(x+33,212,26,5)
            elif pattern in ('safety','rider','snow','parcel','market'):
                if pattern in ('safety','market'):
                    for x in (397,607): bar(x,479,x+35,978)
                    bar(0,734,1024,782);bar(0,813,1024,843,white)
                    if pattern=='market': bar(400,755,644,953,accent);bar(426,782,618,807,white)
                elif pattern=='parcel':
                    poly([(428,633),(512,596),(596,633),(512,770),(428,734)])
                    d.line([(428,633),(512,684),(596,633)],base,13);bar(506,681,518,770,base)
                else:
                    for y in (571,652): poly([(280,y),(512,y+80),(749,y),(749,y+49),(280,y+49)])
                    bar(505,523,519,998,dark);bar(0,273,310,346);bar(714,273,1024,346)
            elif pattern=='elf':
                for x in range(350,690,68): poly([(x,520),(x+68,520),(x+34,626)])
                bar(0,788,1024,853,dark); bar(455,775,574,868,gold);bar(470,790,559,853,dark)
            elif pattern=='bunny':
                for x in (467,557): d.ellipse((x-22,543,x+22,671),white)
                dot(512,713,85);studs([474,550],[702],dark);dot(512,732,12,'#da5887')
            elif pattern=='moon':
                dot(512,673,89);dot(554,640,84,base); glint(586,654,41)
            elif pattern=='college':
                bar(0,215,312,505);bar(712,215,1024,505);glint(512,678,104,5);dot(512,678,22,base)
            else:
                dot(512,670,83);bar(365,707,660,722,white);bar(390,742,635,755,white)
                away(p,(0,280,312,505),(712,280,1024,505),(90,872,940,1024))
            for x in (0,712): bar(x,397,x+312,431)
            # End at the hips, before the hoodie flares out over the seat.
            hem = 905 if pattern in ('bunny','snow','college','moon') else 881
            if pattern not in ('blazer','flight','vest','vampire','shirt'):
                bar(90,hem-24,940,hem)
            away(p,(90,hem,940,1024))
        rgb = np.asarray(im.resize((w,h)),float)
        p[..., :3] = np.clip(rgb * (.4 + .6*shade[...,None]),0,255)
    return paint


KNITS = {
    **TANKS,
    'bikini': ('be3856','fff8d9','f68a62'),
    'bo-boi': ('1b568e','bafaff','13bab6'),
    'bo-gym': ('222544','52efd2','434075'),
    'ao-satin': ('382045','ffdaab','984579'),
    'ao-co-do-lua': ('c5294a','ffc468','ff7170'),
    'ao-day-no': ('fff5e9', 'ad2446', 'e79c9d'),
    'ao-day-hoa': ('75233e', 'ffdeb9', 'eb9e9f'),
}


def knit(v, p, name, bones, pos, tri):
    """Cut continuous hems in rest-space XY, shared by front and back. UVs move with the skin."""
    hip, thigh, arm, chest = [bones[k][1] for k in ('hips','leftUpperLeg','leftUpperArm','chest')]
    side = abs(bones['leftUpperArm'][0])
    blouse = name.startswith('ao-')
    hem = .21 if name == 'bo-gym' else thigh - (.114 if name == 'bo-boi' else .094)
    waist = hip + (.067 if name == 'bikini' else .092)
    # The envelope only culls distant triangles. Never remove skin behind a partly transparent edge.
    low = hip if blouse else hem - .04
    high = arm + .1
    points = pos[tri]
    keep = (points[:,:,1].max(1) >= low) & (points[:,:,1].min(1) <= high) & (abs(points[:,:,0]).min(1) < .23)
    # Include all three corners, with a transparent margin for mipmaps. Otherwise the
    # repeating sampler projects the shoulder straps onto the thighs below the shorts.
    low = points[keep,:,1].min() - .035
    high = max(arm+.095,points[keep,:,1].max() + .035)
    a = p['attributes']
    p['indices'] = v.write(tri[keep].reshape(-1,1).astype('<u4'),'SCALAR',34963)
    ease = .0035 if name.startswith('ao-day-') else .0018
    a['POSITION'] = v.write((pos + ease*v.read(a['NORMAL'])).astype('<f4'),'VEC3',34962)
    uv = np.c_[.5+pos[:,0],(high-pos[:,1])/(high-low)]
    a['TEXCOORD_0'] = v.write(uv.astype('<f4'),'VEC2',34962)
    v.g['asset']['extras'] = {'hides':[]}
    n = 1024
    t = (np.arange(n)+.5)/n
    xx,y = np.meshgrid(t-.5,high-t*(high-low))
    x = abs(xx)
    # Cover the base layer through both shoulder seams, including the full width of the straps.
    scoop = arm - .051 + .34*np.maximum(0,np.minimum(x,.09)-.025)
    is_cami = name in ('ao-day-no','ao-day-hoa') or name in TANKS
    if not blouse or is_cami:
        scoop -= .78*np.maximum(0,x-.09)
    strap = .024 - abs(x-.066)
    edge = side+.004-x+.65*np.maximum(0,arm-.064-y)
    neck = np.maximum(scoop-y,strap)
    if is_cami:
        neck = np.maximum(scoop-y,.021-abs(x-.066))
    elif blouse:
        edge += .025
        neck = np.maximum(neck,arm-.041+.68*x-y)
    top = np.minimum(neck,edge)
    if name == 'bikini':
        top = np.minimum(top,y-chest+.046)
        inside = np.maximum(top,np.minimum(waist-y,y-hem))
    elif blouse:
        inside = np.minimum(top,y-hip-(.004 if is_cami else .024))
    else:
        inside = np.minimum(top,y-hem)
    inside = np.minimum(inside,np.minimum(.204-x,arm+.056-y))
    base, trim, accent = [bytes.fromhex(c) for c in KNITS[name]]
    cloth = np.empty((n,n,4),'u1')
    cloth[:,:,:3] = list(base)
    def stripe(distance, width, color):
        cloth[abs(distance)<width,:3] = list(color)
    if name in TANKS:
        inside = tank(cloth, name, xx, y, hip, arm, scoop, edge, list(trim), list(accent))
    elif is_cami:
        camisole(cloth,xx,y,scoop,hip,name,list(trim),list(accent))
    elif blouse:
        if name=='ao-satin':
            stripe(y-chest-.032-.88*xx,.036,accent)
            stripe(y-chest-.032-.88*xx,.006,trim)
            stripe(y-hip-.067,.017,trim)
        else:
            for dy in (.014,.039,.064): stripe(y-scoop+dy,.005,trim)
            stripe(y-hip-.083+.31*x,.018,accent)
    else:
        stripe(y-chest-.011-.48*x,.025,accent)
        stripe(y-chest-.011-.48*x,.007,trim)
        stripe(y-waist+.013,.014,accent)
        stripe(y-hem-.021,.009,accent)
        stripe(y-hem-.035,.003,trim)
    stripe(inside-.004,.004,trim)
    cloth[:,:,3] = np.clip(128+inside*125000,0,255)
    return Image.fromarray(cloth)


def fitted(folder, name, build):
    v = Vrm(folder / f'than-{build}.vrm')
    _, p = next(v.pieces())
    a = p['attributes']
    pos = v.read(a['POSITION'])
    tri = v.read(p['indices']).reshape(-1,3)
    bones = {k:v.place(i) for k,i in v.bones().items()}
    x,y,z = pos.T
    x = abs(x)
    m = p['material']; mat = v.g['materials'][m]
    mat['name'] = v.vrm['materialProperties'][m]['name'] = 'Sports_CLOTH'
    im,_ = v.picture(mat['pbrMetallicRoughness']['baseColorTexture']['index'])
    if name in KNITS:
        v.repaint(im,knit(v,p,name,bones,pos,tri))
        v.keep(lambda *_: True)
        v.save(str(folder / f'do-{name}@{build}.vrm'))
        return
    if name == 'gang-tay':
        mask = x > abs(bones['leftHand'][0])-.042
        colors = ('#292342','#e5ac54','#594e77')
    elif name == 'xang-dan':
        foot = bones['leftFoot']
        low = y.min()
        mask = (y<low+.019) | ((y<foot[1]) & ((abs(z+.069)<.013) | (abs(z-.02)<.014)))
        colors = ('#ed9853','#fff6d0','#774432')
    else:
        raise ValueError(name)
    chosen = np.flatnonzero(mask[tri].any(1))
    v.g['asset']['extras'] = {'hides':runs_of(chosen)}
    p['indices'] = v.write(tri[chosen].reshape(-1,1).astype('<u4'),'SCALAR',34963)
    a['TEXCOORD_0'] = v.write(np.c_[.5+pos[:,0]*.6,1-y/2].astype('<f4'),'VEC2',34962)
    pic = Image.new('RGB',(1024,1024),colors[0]); d = ImageDraw.Draw(pic)
    for s in (-1,1):
        if name=='gang-tay':
            for shift in (-.015,.003):
                u = 512+s*(abs(bones['leftHand'][0])+shift)*614
                d.rectangle((u,0,u+6,1024),colors[1])
        elif name=='xang-dan':
            d.rectangle((0,1024-512*(low+.022),1024,1024),colors[2])
    v.repaint(im,pic)
    v.keep(lambda *_: True)
    v.save(str(folder / f'do-{name}@{build}.vrm'))


def fitted_cut(job):
    folder, temp, cut, build = job
    target = temp / f'{cut}-{build}.vrm'
    copyfile(folder / f'do-ao-hoodie@{build}.vrm', target)
    under = [folder / f'do-{id}@{build}.vrm' for id in ('quan-nam', 'chan-vay')]
    taken_in(str(target), folder / f'than-{build}.vrm', under, .24 if cut == 'warm' else .08, fit_cuffs=True)


def make(job):
    folder, temp, name, build = job
    if name in KNITTED or name in SHOES or name in SLIDES: return footwear(folder,name,build)
    if name in JACKETS or name in BOTTOMS: return menswear(folder,temp,name,build)
    if name in CAPSULE: return capsule(folder,name,build)
    if name in LOUNGE: return lounge(folder,name,build)
    if name not in PATTERNS: return fitted(folder,name,build)
    pattern, base, accent = PATTERNS[name]
    cut = 'ao-trang' if name.startswith('dam-') or name=='ao-tet' else 'quan-nam' if name.startswith('quan-') else 'giay-hong' if pattern=='heels' else 'ao-hoodie'
    target = folder / f'do-{name}@{build}.vrm'
    source = folder / f'do-{cut}@{build}.vrm'
    if cut == 'ao-hoodie':
        block = 'warm' if pattern in ('snow','college','moon','bunny') else 'slim'
        source = temp / f'{block}-{build}.vrm'
    repaint(source, target, fabric(pattern,'#'+base,'#'+accent), True)
    if pattern not in ('heels','pants','silk'):
        hide(str(target),str(folder / f'than-{build}.vrm'))


if __name__=='__main__':
    folder,*names=sys.argv[1:]
    folder = Path(folder)
    available = [*PATTERNS,*KNITS,*LOUNGE,*CAPSULE,*JACKETS,*BOTTOMS,*KNITTED,*SHOES,*SLIDES,'gang-tay','xang-dan']
    names = names or available
    if missing := set(names).difference(available):
        raise SystemExit(f'Unknown collection items: {sorted(missing)}')
    with TemporaryDirectory() as path, ProcessPoolExecutor(4) as pool:
        temp = Path(path)
        if any(n in JACKETS or (n in PATTERNS and not n.startswith(('dam-','quan-')) and n not in ('cao-got','ao-tet')) for n in names):
            list(pool.map(fitted_cut,[(folder,temp,cut,b) for cut in ('warm','slim') for b in ('nu','nam')]))
        list(pool.map(make,[(folder,temp,n,b) for n in names for b in ('nu','nam')]))
