"""Menswear blocks for collection.py. The same cuts are fitted on both rigs."""
import numpy as np
from PIL import Image, ImageDraw
from pack import hidden, texel_positions
from tailor import away, HOOD, STRINGS
from vrm import Vrm

# Body colour, contrast, cuff and hem rows in the fitted jacket atlas.
JACKETS = {
    'ao-bomber-reu': ('#495b4b','#252f31',472,847),
    'ao-polo-bien': ('#296281','#fff0cb',246,869),
    'ao-denim': ('#476b99','#b9d5ed',417,850),
    'ao-bong-ro': ('#9f243e','#fff7e1',0,905),
    'ao-le-phuc': ('#f4f1e8','#232434',453,898),
    'ao-lanh': ('#f7e6c9','#b28559',298,884),
    'ao-samurai-lam': ('#2d375e','#8398ce',365,910),
    'ao-dua': ('#202131','#fb522b',456,848),
    'ao-da-nau': ('#5d372a','#322331',468,873),
    'ao-ghi-le-len': ('#b18e71','#422c35',412,838),
    'ao-ke-rung': ('#255559','#102738',334,898),
    'ao-ba-lo': ('#303643','#64cdd5',0,827),
}
# Width gained towards the ankle, and length in the trouser atlas.
BOTTOMS = {
    'quan-cargo': ('#777458','#3f4231',.44,1024),
    'quan-chino': ('#d5be99','#967559',.13,1006),
    'quan-jean-den': ('#383746','#9793a3',.09,1024),
    'short-ro': ('#90233c','#fff3cd',.28,481),
    'quan-le-phuc': ('#262531','#53505f',.16,1024),
    'short-lanh': ('#497583','#fbebd0',.18,402),
    'quan-xep-nep': ('#222744','#7a92c8',.76,949),
    'quan-jogger': ('#292939','#ef6846',.22,992),
}


def top(v, body, name, pixels):
    base, trim, cuff, hem = JACKETS[name]
    white, ink, brass = '#fffaee','#252332','#e5ad60'
    im = Image.new('RGB',(1024,1024),base)
    d = ImageDraw.Draw(im)
    def bar(x,y,u,r,c=trim): d.rectangle((x,y,u,r),c)
    def line(points,width,c=trim): d.line(points,c,width)
    def button(x,y,c=brass): d.ellipse((x-7,y-7,x+7,y+7),c)
    def pocket(x,y):
        d.polygon([(x-44,y),(x+44,y),(x+44,y+66),(x,y+83),(x-44,y+66)],trim)
        bar(x-39,y+12,x+39,y+61,base); button(x,y+13)
    def collar(c):
        for s in (-1,1):
            d.polygon([(512+s*x,y) for x,y in [(76,488),(107,538),(59,585),(1,548)]],c)
    def placket(bottom):
        bar(505,532,519,bottom)
        for y in range(567,bottom,60): button(512,y,white)
    away(pixels,*STRINGS,polygons=[HOOD])
    if cuff:
        for left in (0,712):
            away(pixels,(left,cuff,left+312,505))
            bar(left,cuff-26,left+312,cuff)
    else:
        # Sleeve caps cross the body island: cut the armholes in rest space.
        x,y,_ = texel_positions(v)[0].transpose(2,0,1)
        arm = body.place(body.bones()['leftUpperArm'])
        edge = abs(arm[0])-.001-abs(x)+.58*np.maximum(0,arm[1]-.036-y)
        pixels[edge<0,3] = 0
    away(pixels,(90,hem,940,1024))
    bar(90,hem-12,940,hem)
    if name=='ao-bomber-reu':
        bar(90,hem-42,940,hem);bar(499,521,525,hem);bar(508,534,516,hem,brass)
        for x in (392,632):line([(x,720),(512+(x-512)*.66,796)],16)
        bar(551,610,653,642);bar(564,619,640,631,brass)
        bar(88,207,212,317);bar(91,218,209,228,brass)
    elif name=='ao-polo-bien':
        placket(637);collar(trim)
        for x in (0,712):bar(x,cuff-45,x+312,cuff-38)
        d.polygon([(578,635),(603,608),(626,635),(603,662)],trim)
        bar(90,hem-42,940,hem-31)
    elif name=='ao-denim':
        d.polygon([(451,478),(573,478),(590,hem),(440,hem)],white)
        for x in (449,575):line([(x,500),(x+(8 if x>512 else -8),hem)],10)
        collar(base);pocket(395,624);pocket(627,624)
        for y in range(563,hem,56):button(427,y)
    elif name=='ao-bong-ro':
        line([(397,498),(512,610),(627,498)],27);line([(397,478),(512,590),(627,478)],8,ink)
        for x in (286,710):bar(x,523,x+32,hem)
        for x in (429,521):
            for y in (654,713,772):bar(x,y,x+73,y+17)
            bar(x+56,654,x+73,725)
            a=x if x==429 else x+56
            bar(a,718,a+17,789)
        bar(90,hem-33,940,hem-25)
    elif name=='ao-le-phuc':
        for s in (-1,1):
            d.polygon([(512+s*x,y) for x,y in [(70,484),(134,551),(95,576),(115,592),(0,789)]],trim)
            d.polygon([(512,573),(512+s*54,543),(512+s*51,602)],ink)
        button(512,573);button(513,802);bar(570,658,647,670);bar(581,639,600,658,'#ad3645')
    elif name=='ao-lanh':
        for x in range(101,938,35):bar(x,516,x+3,hem,'#dcc5a3')
        placket(hem);collar(white);pocket(615,628)
        away(pixels,polygons=[[(445,506),(579,506),(512,614)]])
    elif name=='ao-samurai-lam':
        line([(412,482),(558,671)],42);line([(612,482),(397,774)],47)
        line([(616,482),(401,774)],10,white);bar(90,755,940,834,ink);bar(90,787,940,802,brass)
        for x in (0,712):bar(x,cuff-55,x+312,cuff-46,white)
        line([(440,790),(401,908)],21,brass);line([(439,790),(468,908)],16,brass)
    elif name=='ao-dua':
        for x in (0,712):
            bar(x,145,x+312,245);bar(x,248,x+312,274,white)
        line([(321,571),(512,654),(700,571)],62);line([(321,643),(512,726),(700,643)],20,white)
        bar(506,520,518,hem,ink)
        for x in (530,564,598):line([(x,792),(x+26,738)],17)
    elif name=='ao-da-nau':
        d.polygon([(387,486),(642,486),(466,724)],ink);collar(trim)
        line([(646,502),(444,735),(444,hem)],11,brass)
        for x in (382,584):bar(x,731,x+77,742,brass)
        bar(90,hem-36,940,hem);bar(517,hem-31,581,hem-8,brass)
    elif name=='ao-ghi-le-len':
        for x in (0,712):bar(x,0,x+312,cuff-27,white)
        d.polygon([(417,477),(605,477),(512,677)],white)
        line([(412,497),(512,672),(612,497)],26);collar('#dfd8cf')
        for x in range(318,712,65):
            line([(x,681),(x+32,738),(x,795)],7);line([(x,681),(x-32,738),(x,795)],6,white)
        bar(90,hem-33,940,hem)
    elif name=='ao-ke-rung':
        for t in range(0,1024,91):
            bar(t,0,t+25,1024);bar(0,t,1024,t+25)
            bar(t+44,0,t+49,1024,brass);bar(0,t+44,1024,t+49,brass)
        collar(trim);placket(hem);pocket(618,626)
    else:
        line([(422,506),(512,597),(602,506)],19)
        for x in (278,696):bar(x,546,x+53,hem)
        for x in (405,450,495):line([(x,744),(x+86,640)],21,white)
    rgb = np.array(im)
    if not cuff: rgb[abs(edge)<.01] = list(bytes.fromhex(trim[1:]))
    return rgb, .57+.43*np.clip(pixels[:,:,:3].mean(2)/226,.37,1.26)


def bottom(v,p,name,pixels):
    base,trim,width,hem = BOTTOMS[name]
    a = p['attributes']
    pos = v.read(a['POSITION'])
    a_row = v.read(a['TEXCOORD_0'])[:,1]*1024
    fall = np.clip((a_row-200)/(hem-235),0,1)
    if name in ('quan-jogger','quan-cargo'): fall *= np.clip((hem-a_row)/120,0,1)
    pos[:,0] *= 1+width*fall
    pos[:,2] += (pos[:,2]-.026)*width*fall
    a['POSITION'] = v.write(pos,'VEC3',34962)
    im = Image.new('RGB',(1024,1024),base)
    d = ImageDraw.Draw(im)
    d.rectangle((0,53,1024,91),trim)
    away(pixels,(0,hem,1024,1024))
    d.rectangle((0,hem-29,1024,hem),trim)
    for x in (256,768):
        side = 1 if x==256 else -1
        if name=='quan-cargo':
            pocket = x+side*62
            d.rectangle((pocket-84,304,pocket+84,477),trim)
            d.rectangle((pocket-78,349,pocket+78,468),base)
            d.ellipse((pocket-10,316,pocket+10,336),'#dcba7c')
        elif name in ('short-ro','quan-jogger','quan-le-phuc'):
            d.rectangle((x-11,91,x+11,hem),trim)
            if name!='quan-le-phuc':d.rectangle((x+20,91,x+26,hem),'#fff6ed')
        elif name=='quan-jean-den':
            for row in range(462,541,31): d.line([(x+side*45,row),(x+side*152,row-13)],trim,7)
        elif name=='quan-xep-nep':
            for t in range(-192,193,64):d.line([(x+t,95),(x+t*1.2,hem)],trim,5)
        else:
            d.line([(x,91),(x+113,217)],trim,8);d.line([(x,91),(x-113,217)],trim,8)
    return np.array(im),.55+.45*np.clip(pixels[:,:,:3].mean(2)/40,.39,1.42)


def menswear(folder,temp,name,build):
    block = 'warm' if name in ('ao-bomber-reu','ao-ke-rung','ao-samurai-lam') else 'slim'
    source = temp / f'{block}-{build}.vrm' if name in JACKETS else folder / f'do-quan-nam@{build}.vrm'
    v = Vrm(source)
    body = Vrm(folder / f'than-{build}.vrm')
    _,p = next(v.pieces())
    mat = v.g['materials'][p['material']]
    im,pic = v.picture(mat['pbrMetallicRoughness']['baseColorTexture']['index'])
    rgba = np.array(pic.convert('RGBA').resize((1024,1024)))
    rgb,shade = top(v,body,name,rgba) if name in JACKETS else bottom(v,p,name,rgba)
    rgba[:,:,:3] = np.clip(rgb*shade[:,:,None],0,255)
    v.repaint(im,Image.fromarray(rgba))
    hidden(v,body)
    v.save(str(folder / f'do-{name}@{build}.vrm'))
