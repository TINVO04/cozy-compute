"""The painted face, on a transparent sheet laid flat over the front of the head."""
import numpy as np, io
from PIL import Image, ImageDraw, ImageFilter
X0,X1,Y0,Y1=-64,64,258,386   # the part of the model this picture covers
S=2048
def pic(blink=False,iris=('#4a1216','#c93a38','#ffb07c'),brow='#3a2a2c'):
    im=Image.new('RGBA',(S,S),(0,0,0,0)); k=S/(X1-X0)
    P=lambda pts:[((x-X0)*k,(Y1-y)*k) for x,y in pts]
    def layer(): l=Image.new('RGBA',(S,S),(0,0,0,0)); return l,ImageDraw.Draw(l)
    def curve(pts,n=40):
        pts=np.array(pts,float); t=np.linspace(0,1,n)[:,None]
        while len(pts.shape)==2:
            Q=[p[None,:].repeat(n,0) for p in pts]
            while len(Q)>1: Q=[a*(1-t)+b*t for a,b in zip(Q,Q[1:])]
            return Q[0].tolist()
    def hx(h,a=255): return tuple(int(h[i:i+2],16) for i in (1,3,5))+(a,)
    # blush
    l,d=layer()
    for s in (1,-1): d.ellipse(P([(s*38-9,301),(s*38+9,293)]),fill=(255,130,120,70))
    im.alpha_composite(l.filter(ImageFilter.GaussianBlur(k*2.6)))
    for s in (1,-1):
        c=27*s; f=lambda pts:[(c+x*s*1.13,321+(y-321)*1.1) for x,y in pts]
        if blink:
            l,d=layer(); d.line(P(f(curve([(-12,318),(-4,311),(6,311),(14,319)]))),fill=hx('#2a1a20'),width=int(k*2.2),joint='curve'); im.alpha_composite(l)
        else:
            top=curve([(-13.5,322),(-9,343),(9,345),(14.5,325)]); bot=curve([(14.5,325),(11,304),(-7,303),(-13.5,322)])
            shape=Image.new('L',(S,S),0); ImageDraw.Draw(shape).polygon(P(f(top+bot)),fill=255)
            l,d=layer(); d.rectangle((0,0,S,S),fill=hx('#fdf7f6')); 
            d.polygon(P(f(top+curve([(14.5,325),(8,334),(-8,333),(-13.5,322)]))),fill=hx('#cdb6c4'))
            # iris: dark at the top, glowing at the bottom
            ix,iy,rx,ry=c-0.5*s,321.5,11,16.2; I=Image.new('L',(S,S),0); ImageDraw.Draw(I).ellipse(P([(ix-rx,iy+ry),(ix+rx,iy-ry)]),fill=255)
            yy=np.linspace(Y1,Y0,S)[:,None]; t=np.clip((iy+ry-yy)/(2*ry),0,1); a,b,e=[np.array(hx(h)[:3],float) for h in iris]
            g=np.where(t<.55,a+(b-a)*(t/.55),b+(e-b)*((t-.55)/.45)); G=Image.fromarray(np.repeat(np.dstack([g[:,None,:],np.full((S,1,1),255.)]) if False else np.concatenate([g[:,None,:],np.full((S,1,1),255.)],2),S,1).astype(np.uint8),'RGBA')
            l.paste(G,(0,0),I); d=ImageDraw.Draw(l)
            d.ellipse(P([(ix-rx,iy+ry),(ix+rx,iy-ry)]),outline=hx('#3a0f16'),width=int(k*1.1))
            d.ellipse(P([(ix-3.6,iy+6.5),(ix+3.6,iy-5.5)]),fill=hx('#2a0a12'))
            d.polygon(P(f(top+curve([(14.5,325),(8,337.5),(-8,336.5),(-13.5,322)]))),fill=hx('#2a0a12',110))
            d.ellipse(P([(ix-7.4,iy+11.5),(ix-1.2,iy+4)]),fill=(255,255,255,255)); d.ellipse(P([(ix+2.6,iy-5.2),(ix+6.2,iy-9.4)]),fill=(255,240,225,235))
            e=Image.new('RGBA',(S,S),(0,0,0,0)); e.paste(l,(0,0),shape); im.alpha_composite(e)
            l,d=layer(); outer=curve([(-15.5,318),(-10,349),(11,352),(19.5,325)]); inner=curve([(14.5,324.5),(9,343.5),(-9,342),(-13.5,322)])
            d.polygon(P(f(outer+inner)),fill=hx('#2a1a20')); d.polygon(P(f([(14,330),(21.5,331.5),(16,323.5)])),fill=hx('#2a1a20')); d.polygon(P(f([(15,326),(20.5,325),(15.5,319.5)])),fill=hx('#2a1a20'))
            d.line(P(f(curve([(13,312),(7,304.6),(-3,304.2),(-7,306)]))),fill=hx('#7a4a4e',170),width=int(k*.7)); d.line(P(f(curve([(-11,344),(-2,351.5),(8,351.5),(15,344)]))),fill=hx('#b07a74',170),width=int(k*.8)); im.alpha_composite(l)
        l,d=layer(); d.line(P(f(curve([(-11,357),(-3,361.5),(8,361),(16,355)]))),fill=hx(brow,235),width=int(k*1.7),joint='curve'); im.alpha_composite(l)
    l,d=layer(); d.line(P(curve([(-5.5,290.6),(-2.6,287),(2.6,287),(5.5,290.6)])),fill=hx('#b04a4c'),width=int(k*1.25),joint='curve'); d.ellipse(P([(-1.1,303.4),(1.1,301.8)]),fill=hx('#d98d80',210)); im.alpha_composite(l)
    im=im.resize((1024,1024),Image.LANCZOS); b=io.BytesIO(); im.save(b,'PNG'); return b.getvalue()
def uv(V): return np.stack([(V[:,0]-X0)/(X1-X0),(Y1-V[:,1])/(Y1-Y0)],-1)
