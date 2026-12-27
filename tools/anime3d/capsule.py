"""Separate pieces for the studio looks. Build with collection.py, never edit a body."""
import numpy as np
from PIL import Image
from lounge import flowers, hearts
from pack import hidden, texel_positions
from vrm import Vrm

TANKS = {
    'ao-vien-so': ('fff9ed','dfbda7','fffefe'),
    'ao-tim-nhi': ('fdf3f7','442f41','cc6976'),
    'ao-yem-lung': ('952640','f2c599','c3475d'),
    'ao-day-cheo': ('24212d','87808c','484557'),
    'ao-lua-nga': ('f6e6cc','fffaf0','d9ad84'),
}

# The two colours are the cloth and its binding, not a tint on the whole avatar.
DRESSES = {
    'dam-no-den': ('fff9ed','302434'),
    'dam-canh-hong': ('f1a8b6','ffefdb'),
    'dam-nhi-hong': ('ffefe9','c4526e'),
    'dam-bac-ha': ('b8e4cf','fafff2'),
}
SKIRTS = {
    'chan-vay-anh-dao': ('952640','f2c599'),
    'chan-vay-khoi': ('625d6a','231e2c'),
    'chan-vay-bo': ('ffedc8','fffdf1'),
    'chan-vay-nga': ('fff6e2','d2ac85'),
    'chan-vay-cacao': ('603e38','b9815b'),
    'chan-vay-vat': ('2b2732','696070'),
}
TROUSERS = {
    'quan-cacao': ('66443b','bd8e64'),
    'quan-jean-rong': ('405279','e0bb86'),
    'quan-ong-suong': ('292936','555870'),
}
BLOUSES = {
    'ao-bolero': ('726e79','241f2f'),
    'ao-tre-vai': ('a7bcc7','dfebed'),
    'ao-caro-eo': ('fff9f0','653a2c'),
    'ao-ke-khan': ('fff9ed','a52b44'),
    'ao-cardigan-kem': ('f8e4c9','654139'),
    'ao-len-canh-doi': ('f9eedc','a07750'),
    'ao-len-mocha': ('976854','513438'),
    'ao-khoac-dem': ('282637','526684'),
    'so-mi-that': ('fffaf4','bda594'),
}
CAPSULE = {**DRESSES, **SKIRTS, **TROUSERS, **BLOUSES}


def bow(rgb, xx, dy, trim, knot):
    x = abs(xx)
    loops = ((x-.027)/.027)**2 + ((dy-.18*x)/.02)**2 < 1
    tails = (abs(x+.37*dy)<.009) & (dy<0) & (dy>-.068)
    rgb[loops | tails] = trim
    rgb[x*x + dy*dy < .011**2] = knot


def tank(cloth, name, xx, y, hip, arm, scoop, side, trim, accent):
    x = abs(xx)
    rgb = cloth[:,:,:3]
    hem = hip + .016
    strap = .022 - abs(x-.066)
    if name == 'ao-yem-lung':
        hem = hip + .127
        strap = .057 + .59*np.maximum(0,arm+.014-y)-x
        rgb[abs(y-hem-.022)<.003] = trim
        rgb[abs(y-arm+.035+.5*x)<.006] = accent
    elif name == 'ao-day-cheo':
        hem = hip + .114
        for sign in (-1,1):
            line = abs(y-arm+.115+sign*.85*xx)
            rgb[line<.017] = accent
            rgb[abs(line-.014)<.002] = trim
    elif name == 'ao-tim-nhi':
        rgb[hearts(xx,y)] = trim
        bow(rgb,xx,y-scoop+.038,accent,trim)
    elif name == 'ao-vien-so':
        wave = np.cos(xx*194)
        hem += .006*wave
        scoop += .004*wave + .005
        rgb[(abs(y-hem-.021)<.003)|(abs(y-scoop+.018)<.003)] = trim
        rgb[flowers(xx*1.25,y*1.25)] = accent
        bow(rgb,xx,y-scoop+.046,trim,accent)
    else:
        hem = hip + .075 + .15*xx
        folds = np.cos(110*(y-.32*x*x/.1))
        rgb[:] = np.clip(rgb*(1+.13*folds[:,:,None]),0,255)
        rgb[abs(y-hem-.018)<.003] = accent
    neck = np.maximum(scoop-y,strap)
    return np.minimum(np.minimum(neck,side),np.minimum(.204-x,np.minimum(y-hem,arm+.056-y)))


def flounce(v, p, start, end, lift, flare):
    """Duplicate only the hanging rows, carrying their pleats, spring bones and UVs."""
    a = p['attributes']
    row = v.read(a['TEXCOORD_0'])[:,1]*1024
    tri = v.read(p['indices']).reshape(-1,3)
    used, remap = np.unique(tri[(row[tri]>=start).all(1)],return_inverse=True)
    t = np.clip((row[used]-start)/(end-start),0,1)
    indices = np.concatenate([tri.ravel(),remap.ravel()+len(row)])
    p['indices'] = v.write(indices.astype('<u4').reshape(-1,1),'SCALAR',34963)
    for key, index in a.items():
        values = v.read(index)
        extra = values[used].copy()
        if key == 'POSITION':
            extra[:,1] += lift*t
            extra[:,0] *= 1 + flare*t
            extra[:,2] *= 1 + flare*t
        a[key] = v.write(np.vstack([values,extra]),v.g['accessors'][index]['type'],34962)


def trousers(v,p,name,rgb,trim,u,row):
    a = p['attributes']
    pos = v.read(a['POSITION'])
    x,y,z = pos.T
    # Keep the inside seam still. Widen outwards from the knee, leave the sole clear.
    fall = np.clip((.81-y)/.58,0,1)
    width = {'quan-cacao':.51, 'quan-jean-rong':.46, 'quan-ong-suong':.33}[name]
    if name == 'quan-jean-rong': fall *= 1-.36*np.clip((.21-y)/.12,0,1)
    x *= 1+width*fall
    z += width*fall*(z-.024)
    a['POSITION'] = v.write(pos,'VEC3',34962)
    rgb[(row>54)&(row<85)] = trim
    seam = abs(u%512-256)
    if name == 'quan-jean-rong':
        fade = np.exp(-((row-480)/320)**2 - ((u%512-345)/82)**2)
        rgb[:] = rgb + fade[:,:,None]*[93,85,60]
        rgb[(abs(seam-217)<3)|(abs(row-973)<4)] = trim
    else:
        rgb[(abs(seam-109)<3)&(row>105)] = trim
    return .98+.07*np.cos(u*.066+row*.004)


def skirt(v,p,name,rgb,trim,u,row):
    a = p['attributes']
    pos = v.read(a['POSITION'])
    t = np.clip((v.read(a['TEXCOORD_0'])[:,1]*1024-610)/392,0,1)
    tier = name in ('chan-vay-khoi','chan-vay-bo')
    wrap = name in ('chan-vay-anh-dao','chan-vay-vat')
    long = name=='chan-vay-vat'
    pos[:,0] *= 1 + (.19 if tier else -.06 if wrap else .11)*t
    pos[:,2] *= 1 + (.09 if tier else .03)*t
    if wrap:
        pos[:,1] -= t*((.146 if long else .025)+pos[:,0]*.32)
    elif tier:
        pos[:,1] += .009*t*np.cos(v.read(a['TEXCOORD_0'])[:,0]*np.pi*32)
    a['POSITION'] = v.write(pos,'VEC3',34962)
    if tier: flounce(v,p,500,1002,.084,-.015)
    rgb[(row>338)&(row<385)] = trim
    rgb[row>(925 if tier else 986)] = trim
    if wrap:
        seam = 634-.39*(row-400)
        rgb[abs(u-seam)<6] = trim
        return .99+.095*np.cos(.055*row+.014*u)
    rgb[abs(row-(908 if tier else 955))<5] = trim
    return .99+.13*np.cos(u*40*np.pi/1024)


def dress(v,p,name,rgb,trim,u,row,xx,y,arm,side):
    x = abs(xx)
    wave = np.cos(u*np.pi/32)
    rose = name == 'dam-canh-hong'
    mint = name == 'dam-bac-ha'
    floral = name == 'dam-nhi-hong'
    length = 891 if floral else 907 if rose else 932 if mint else 900
    neck = arm-.048+.27*np.minimum(x,.088)-.85*np.maximum(0,x-.088)
    strap = .019-abs(x-.066)
    if rose: strap += .009+.005*np.cos(201*y)
    edge = np.minimum(np.maximum(neck-y,strap),side+.006-x+.65*np.maximum(0,arm-.063-y))
    edge = np.minimum(edge,(length-row+(0 if floral else 7*wave))*.001)
    shade = 1+.085*wave*np.clip((row-560)/160,0,1)
    a = p['attributes']
    pos = v.read(a['POSITION'])
    fall = np.clip((v.read(a['TEXCOORD_0'])[:,1]*1024-693)/220,0,1)
    width = -.31 if floral else .12 if rose else -.14 if mint else -.04
    pos[:,0] *= 1+width*fall
    pos[:,2] *= 1+.58*width*fall
    a['POSITION'] = v.write(pos,'VEC3',34962)
    if mint or rose: flounce(v,p,555,length,.081 if rose else .109,-.055)
    if floral:
        rgb[flowers(xx*1.4,y*1.4)] = trim
        rgb[abs(edge-.012)<.003] = (255,255,247)
    elif rose:
        rgb[flowers(xx,y)&(row<537)] = trim
        rgb[(edge<.006)|(abs(edge-.016)<.003)|(abs(row-528)<11)] = trim
        bow(rgb,xx,y-arm+.084,(175,69,94),trim)
    elif mint:
        rgb[(edge<.01)|(abs(edge-.023)<.004)|(abs(y-arm+.13-.42*x)<.007)] = trim
        bow(rgb,xx,y-arm+.13,trim,(92,171,145))
        shade *= .98+.09*np.cos(31*xx+row*.03)
    else:
        rgb[(edge<.009)|(abs(edge-.025)<.003)] = (226,204,182)
        rgb[flowers(xx,y)&(row>810)] = (204,168,149)
        bow(rgb,xx,y-arm+.086,trim,(159,126,106))
    return edge,shade


def blouse(v,p,name,rgb,trim,u,row,xx,y,z,arm,hip):
    x = abs(xx)
    front = (z<-.038)&(x<.15)
    sleeve = ((u<266)|(u>758)) & (row<534)
    # The bodice and sleeve UV islands share a shoulder but not a hem.
    height = hip+.058
    cuff = 503
    neck = arm+.11
    shoulder = 0
    flare = 0
    shade = np.ones_like(xx)
    if name in ('ao-tre-vai','ao-bolero'):
        bell = name=='ao-bolero'
        flare = .54 if bell else .16
        neck = arm-.023+.016*np.cos(xx*17)+.07*xx
        shoulder = 210 if bell else 182
        height = hip+.128-.28*x if bell else hip+.08+.17*xx
        rgb[y>neck-.043] = trim
        if bell:
            rgb[front&(x<.017+.32*(arm-y))] = (49,43,60)
            rgb[abs(y-neck+.04+.008*np.cos(xx*184))<.006] = (178,167,180)
            bow(rgb,xx,y-arm+.087,trim,(232,199,163))
        else:
            shade += .075*np.cos(112*y+np.sin(xx*27)*1.7)
    elif name in ('ao-cardigan-kem','ao-khoac-dem'):
        coat = name=='ao-khoac-dem'
        height = hip-.064 if coat else hip+.083
        flare = .1 if coat else .32
        opening = .105-(arm-y)*.61
        rgb[front&(x<opening)] = (239,240,244) if coat else (255,252,245)
        rgb[front&(abs(x-opening-.012)<.016)] = trim
        rgb[front&(x<.004)&(y<arm-.152)] = trim
        for i in range(4):
            rgb[front&((xx-.016)**2+(y-arm+.174+.051*i)**2<.008**2)] = (227,181,103) if coat else trim
        if coat:
            rgb[front&(abs(y-hip-.059)<.009)&(x>.061)] = trim
        else:
            shade += .04*np.cos(310*xx+np.sin(y*187))
            bow(rgb,xx,y-arm+.084,trim,(227,177,111))
    elif name in ('ao-len-mocha','ao-len-canh-doi'):
        poncho = name=='ao-len-canh-doi'
        cuff = 312 if poncho else 493
        flare = .61 if poncho else .24
        height = hip+.076+(.27*x if poncho else .36*xx)
        neck = arm+.012+.47*x if poncho else arm+.022+.21*xx
        cable = np.cos(157*xx+1.35*np.sin(y*95))
        shade += .08*cable+.05*np.cos(y*318)
        rgb[front&(abs(y-arm+.108-.9*x)<.008)] = trim
        rgb[front&(x*x+(y-arm+.114)**2<.013**2)] = (239,184,98)
    elif name=='ao-ke-khan':
        cuff = 251
        height = hip+.07
        rgb[(y%.04<.008)|(sleeve&(row%45<9))] = (123,48,56)
        rgb[front&((abs(y-arm+.123-.86*x)<.025)|((abs(x-.24*(arm-y-.124))<.019)&(y<arm-.123)))] = trim
        bow(rgb,xx,y-arm+.128,trim,(255,206,154))
    else:
        cuff = 218 if name=='so-mi-that' else 188
        height = hip+.116-.033*np.exp(-(x/.042)**2)
        neck = arm-.055+.95*x
        if name=='ao-caro-eo':
            tie = (~sleeve)&(y<height+.051+.21*x)
            rgb[tie] = trim
            shade[tie] += .32*(xx[tie]%.046<.022)+.32*(y[tie]%.052<.023)
            rgb[tie&((xx%.046<.004)|(y%.052<.004))] = (217,179,118)
            bow(rgb,xx,y-hip-.148,trim,(186,128,74))
        else:
            rgb[front&((abs(neck-y)<.01)|(x<.004))] = trim
            bow(rgb,xx,y-hip-.127,(221,211,200),(255,251,248))
    if flare:
        a = p['attributes']
        pos = v.read(a['POSITION'])
        spread = np.clip((abs(pos[:,0])-.215)/.31,0,1)
        pos[:,1] += (pos[:,1]-arm)*flare*spread
        pos[:,2] *= 1+flare*spread
        a['POSITION'] = v.write(pos,'VEC3',34962)
    # Sleeve length follows the arm in the T-pose, never a slant across the torso.
    edge = np.where(sleeve,np.minimum(cuff-row,row-shoulder)*.001,np.minimum(neck-y,y-height))
    rgb[sleeve&((row>cuff-26)|(row<shoulder+26))] = trim
    # A blouse cut from a dress must not hide the pelvis when worn with trousers.
    animation = v.vrm['secondaryAnimation']
    animation['boneGroups'] = [g for g in animation['boneGroups'] if 'Skirt' not in v.nodes[g['bones'][0]]['name']]
    rgb[(~sleeve)&(abs(y-height-.014)<.004)] = trim
    return edge,shade


def capsule(folder,name,build):
    source = 'chan-vay' if name in SKIRTS else 'quan-nam' if name in TROUSERS else 'ao-trang'
    v = Vrm(folder / f'do-{source}@{build}.vrm')
    body = Vrm(folder / f'than-{build}.vrm')
    _,p = next(v.pieces())
    mat = v.g['materials'][p['material']]
    im,pic = v.picture(mat['pbrMetallicRoughness']['baseColorTexture']['index'])
    rgba = np.array(pic.convert('RGBA').resize((1024,1024)))
    base,trim = [list(bytes.fromhex(code)) for code in CAPSULE[name]]
    rgb = np.full_like(rgba[:,:,:3],base)
    u,row = np.meshgrid(np.arange(1024),np.arange(1024))
    intensity = rgba[:,:,:3].mean(2)
    if name in TROUSERS:
        shade = trousers(v,p,name,rgb,trim,u,row)*(.65+.35*np.clip(intensity/40,.36,1.32))
    elif name in SKIRTS:
        shade = skirt(v,p,name,rgb,trim,u,row)*(.62+.38*np.clip(intensity/46,.3,1.32))
    else:
        arm = body.place(body.bones()['leftUpperArm'])
        hip = body.place(body.bones()['hips'])[1]
        xx,y,z = texel_positions(v)[0].transpose(2,0,1)
        if name in DRESSES:
            edge,shade = dress(v,p,name,rgb,trim,u,row,xx,y,arm[1],abs(arm[0]))
        else:
            edge,shade = blouse(v,p,name,rgb,trim,u,row,xx,y,z,arm[1],hip)
        edge[(row<250)&(u>330)&(u<700)] = -1
        rgba[:,:,3] = np.minimum(rgba[:,:,3],np.clip(128+edge*128000,0,255))
        shade *= .48+.52*np.clip(intensity/232,.42,1.14)
    rgba[:,:,:3] = np.clip(rgb*shade[:,:,None],0,255)
    v.repaint(im,Image.fromarray(rgba))
    hidden(v,body)
    v.save(str(folder / f'do-{name}@{build}.vrm'))

