"""Lightweight sleep sets and summer dresses. Run through collection.py, not on the base bodies."""
import numpy as np
from PIL import Image
from pack import hidden, texel_positions
from vrm import Vrm

LOUNGE = {
    'short-vien-so': ('shell', (255,249,237), (223,189,167)),
    'short-tim-nhi': ('hearts', (253,243,247), (68,47,65)),
    'short-den': ('cuff', (39,37,49), (86,81,95)),
    'short-caro': ('gingham', (255, 219, 211), (171, 38, 65)),
    'short-hoa': ('flowers', (117, 35, 62), (255, 222, 185)),
    'dam-yem': ('halter', (168, 197, 229), (235, 247, 255)),
    'dam-tang': ('tier', (252, 236, 205), (209, 149, 111)),
    'dam-nhun': ('drape', (230, 189, 153), (255, 236, 198)),
}


def flowers(x, y):
    # Staggered five-petal print; coordinates are in metres, not UV space.
    dx = (x + .033*(np.floor(y/.057) % 2)) % .066 - .033
    dy = y % .057 - .0285
    return dx*dx + dy*dy < (.011 + .003*np.cos(5*np.arctan2(dx,dy)))**2


def hearts(xx,y):
    x = abs((xx + .028*(np.floor(y/.05) % 2)) % .056 - .028)
    h = y % .05 - .025
    return ((x-.004)**2+(h-.003)**2 < .0055**2) | ((abs(h+.002)<.007) & (x<h+.009))


def camisole(cloth, xx, y, scoop, hip, name, trim, accent):
    x = abs(xx)
    if name == 'ao-day-hoa':
        cloth[flowers(xx,y) & (y<scoop-.03),:3] = trim
        cloth[abs(y-scoop+.017+.004*np.cos(xx*215))<.004,:3] = accent
    else:
        # Red satin bow below the neckline with two loose tails.
        dy = y - scoop + .05
        loops = ((x-.024)/.021)**2 + ((dy-.36*x)/.016)**2 < 1
        tails = (abs(x+.46*dy)<.006) & (dy<0) & (dy>-.042)
        cloth[loops | tails,:3] = trim
        cloth[x*x + dy*dy < .011**2,:3] = accent
        cloth[abs(y-scoop+.013)<.003,:3] = trim
    cloth[abs(y-hip-.031)<.004,:3] = trim


def skirt(v, p, pattern):
    """Shape only the hanging panels. Keep the existing spring weights, even on the flounce."""
    a = p['attributes']
    data = {key:v.read(i) for key,i in a.items()}
    pos = data['POSITION']
    row = data['TEXCOORD_0'][:,1]*1024
    fall = np.clip((row-699)/245,0,1)
    width = {'tier':.09, 'halter':-.16, 'drape':-.30}[pattern]
    pos[:,0] *= 1 + width*fall
    pos[:,2] *= 1 + .55*width*fall
    if pattern == 'tier':
        # A second, shorter skirt sits above the lower one. Use the same waist ring and
        # pull its lower rows out so there is real depth between the two scalloped hems.
        tri = v.read(p['indices']).reshape(-1,3)
        layer = tri[(row[tri] >= 550).all(1)]
        used, indices = np.unique(layer,return_inverse=True)
        extra = {k:values[used].copy() for k,values in data.items()}
        t = np.clip((row[used]-580)/360,0,1)
        extra['POSITION'][:,1] += .123*t
        extra['POSITION'][:,0] *= 1 - .078*t
        extra['POSITION'][:,2] *= 1 - .05*t
        p['indices'] = v.write(np.concatenate([tri.ravel(),indices.ravel()+len(pos)]).astype('<u4').reshape(-1,1),'SCALAR',34963)
        for k,values in extra.items():
            kind = v.g['accessors'][a[k]]['type']
            a[k] = v.write(np.vstack([data[k],values]),kind,34962)
    else:
        a['POSITION'] = v.write(pos,'VEC3',34962)


def lounge(folder, name, build):
    pattern, base, trim = LOUNGE[name]
    shorts = name.startswith('short-')
    source = 'quan-nam' if shorts else 'ao-trang'
    v = Vrm(folder / f'do-{source}@{build}.vrm')
    body = Vrm(folder / f'than-{build}.vrm')
    _,p = next(v.pieces())
    mat = v.g['materials'][p['material']]
    im,pic = v.picture(mat['pbrMetallicRoughness']['baseColorTexture']['index'])
    rgba = np.array(pic.convert('RGBA').resize((1024,1024)))
    where,_ = texel_positions(v)
    xx,y,_ = where.transpose(2,0,1)
    x = abs(xx)
    u,row = np.meshgrid(np.arange(1024),np.arange(1024))
    light = rgba[:,:,:3].mean(2)
    rgb = np.full_like(rgba[:,:,:3],base)
    if shorts:
        thigh = body.place(body.bones()['leftUpperLeg'])[1]
        edge = y - thigh + .146 - .013*(x/.15)**3
        if pattern=='gingham':
            checks = (xx % .061 < .029)*.42 + (y % .061 < .029)*.42
            rgb[:] = rgb + (np.array(trim)-rgb)*checks[:,:,None]
        elif pattern == 'shell':
            edge += .006*np.cos(xx*195)
            rgb[(edge<.041)&flowers(xx*1.6,y*1.6)] = trim
        elif pattern == 'hearts':
            rgb[hearts(xx,y)] = trim
        elif pattern == 'cuff':
            edge -= .022
            rgb[edge<.033] = trim
            rgb[(row>65)&(row<91)] = (26,22,28)
        else:
            rgb[flowers(xx,y)] = trim
        rgb[(edge<.011) | ((row>53)&(row<83))] = trim
        if pattern!='cuff': rgb[abs(edge-.019)<.003] = (255,245,225)
        shade = .67 + .33*np.clip(light/40,.42,1.3)
    else:
        arm = body.place(body.bones()['leftUpperArm'])[1]
        side = abs(body.place(body.bones()['leftUpperArm'])[0])
        # Trim both sleeve islands by position, including the back shoulder seam.
        top = arm-.044+.30*np.maximum(0,np.minimum(x,.09)-.025)-.85*np.maximum(0,x-.09)
        straps = .023 - abs(x-.066)
        if pattern == 'halter':
            straps = .074 - x + .66*np.maximum(0,arm-y)
        neck = np.minimum(np.maximum(top-y,straps),side+.01-x+.65*np.maximum(0,arm-.062-y))
        hem = {'tier':947,'halter':913,'drape':918}[pattern]
        wave = np.cos(2*np.pi*u/64)
        edge = np.minimum(neck,(hem-row+(7*wave if pattern=='tier' else 0))*.001)
        # The source bow has a separate island; keep the bodice clear for the new detail.
        edge[(row<250)&(u>330)&(u<700)] = -1
        shade = .54 + .46*np.clip(light/232,.42,1.14)
        if pattern == 'tier':
            shade *= 1 + .085*wave*np.clip((row-590)/120,0,1)
            rgb[(edge<.005) | (abs(edge-.025)<.003)] = trim
            rgb[(row>512)&(row<550)] = (159, 89, 65)
            rgb[(row>895)&(edge>.006)&(edge<.021)] = (255,255,252)
        elif pattern == 'halter':
            # Alternating pearl and blue highlights radiating from the waist.
            phase = 98*xx/(1+np.maximum(0,row-540)*.003) + .006*row
            sheen = .46*np.cos(phase) + .54*np.cos(45*xx-12*y+1)
            shade *= .94 + .33*np.maximum(0,sheen)**2 + .07*sheen
            rgb[(edge<.008) | (abs(row-524)<7)] = trim
            rgb[(xx*xx+(y-arm+.033)**2)<.014**2] = (255,246,210)
        else:
            # Gather the champagne fabric up towards one side seam.
            pull = np.exp(-((xx-.117)/.087)**2)
            phase = 127*y - 5*pull + 1.5*np.cos(33*y+xx*8)
            fold = .07*np.cos(phase) + .085*np.maximum(0,np.sin(phase))**5
            shade *= 1 + (.34+.93*pull)*fold*np.clip((row-400)/100,0,1)
            shade *= 1 + .09*np.cos(26*xx+7*y)
            rgb[(edge<.007) | (abs(edge-.016)<.002)] = trim
        skirt(v,p,pattern)
    rgba[:,:,:3] = np.clip(rgb * shade[:,:,None],0,255)
    rgba[:,:,3] = np.minimum(rgba[:,:,3],np.clip(128 + 128000*edge,0,255))
    v.repaint(im,Image.fromarray(rgba))
    hidden(v,body)
    v.save(str(folder / f'do-{name}@{build}.vrm'))
