"""The painted face, laid flat over the front of the head. Positions measured on the model sheet."""
import numpy as np, io
from PIL import Image, ImageDraw, ImageFilter
X0,X1,Y0,Y1=-32,32,470,534
S=2560
def pic():
    im=Image.new('RGBA',(S,S),(0,0,0,0)); k=S/(X1-X0); P=lambda pts:[((x-X0)*k,(Y1-y)*k) for x,y in pts]
    def layer(): l=Image.new('RGBA',(S,S),(0,0,0,0)); return l,ImageDraw.Draw(l)
    def curve(*pts,n=48):
        t=np.linspace(0,1,n)[:,None]; Q=[np.repeat(np.array(p,float)[None],n,0) for p in pts]
        while len(Q)>1: Q=[a*(1-t)+b*t for a,b in zip(Q,Q[1:])]
        return Q[0].tolist()
    hx=lambda h,a=255: tuple(int(h[i:i+2],16) for i in (1,3,5))+(a,)
    l=Image.new('RGBA',(S,S),(255,140,130,0));d=ImageDraw.Draw(l)
    for s in (1,-1): d.ellipse(P([(s*17-6,501),(s*17+6,495.5)]),fill=(255,140,130,70))
    im.alpha_composite(l.filter(ImageFilter.GaussianBlur(k*1.6)))
    for s in (1,-1):
        cx,cy=13.9*s,506.6; f=lambda pts:[(cx+x*s,cy+y) for x,y in pts]
        top=curve((-7.6,-1.6),(-5.6,6.6),(3.4,7.6),(8.6,.6)); bot=curve((8.6,.6),(6.4,-6.6),(-3.4,-6.4),(-7.6,-1.6))
        shape=Image.new('L',(S,S),0); ImageDraw.Draw(shape).polygon(P(f(top+bot)),fill=255)
        l,d=layer(); d.rectangle((0,0,S,S),fill=hx('#fcf6f6'))
        ix,iy,r=cx-.1*s,cy-.1,4.75; box=P([(ix-r*.94,iy+r*1.06),(ix+r*.94,iy-r*1.06)])
        I=Image.new('L',(S,S),0); ImageDraw.Draw(I).ellipse(box,fill=255)
        yy=np.linspace(Y1,Y0,S)[:,None]; t=np.clip((iy+r-yy)/(2*r),0,1); a,b,c=[np.array(hx(h)[:3],float) for h in ('#5b1414','#b92f24','#f39a50')]
        g=np.where(t<.55,a+(b-a)*(t/.55),b+(c-b)*((t-.55)/.45)); G=Image.fromarray(np.repeat(np.concatenate([g[:,None,:],np.full((S,1,1),255.)],2),S,1).astype(np.uint8),'RGBA'); l.paste(G,(0,0),I)
        d=ImageDraw.Draw(l); d.ellipse(box,outline=hx('#3b0d10'),width=int(k*.42)); d.ellipse(P([(ix-1.9,iy+2.3),(ix+1.9,iy-1.9)]),fill=hx('#22070a'))
        sh,e=layer(); e.polygon(P(f(top+curve((8.6,.6),(3.4,4.6),(-5.2,3.6),(-7.6,-1.6)))),fill=hx('#4a2030',95)); l.alpha_composite(sh)
        d=ImageDraw.Draw(l); d.ellipse(P([(ix+.5,iy+3.6),(ix+3.1,iy+1)]),fill=(255,255,255,255)); d.ellipse(P([(ix-2.9,iy-1.9),(ix-1.5,iy-3.3)]),fill=(255,226,200,230))
        e=Image.new('RGBA',(S,S),(0,0,0,0)); e.paste(l,(0,0),shape); im.alpha_composite(e)
        l,d=layer(); lash=hx('#2a1a1e')
        outer=curve((-8.3,-2.4),(-6.6,7.6),(3.2,9.2),(9.6,1.6)); inner=curve((8.6,.6),(3.4,7.2),(-5.4,6.2),(-7.6,-1.6)); d.polygon(P(f(outer+inner)),fill=lash)
        for a in ([(7.6,2.9),(11.8,3.9),(8.9,1)],[(8.4,1.6),(11.2,1),(8.6,-.4)],[(5.4,5),(8.8,7.4),(7.4,3.2)]): d.polygon(P(f(a)),fill=lash)
        d.line(P(f(curve((8.2,-1),(6.2,-5.9),(1.5,-6),(-.5,-5.5)))),fill=hx('#6b3a3c',210),width=int(k*.38)); d.line(P(f(curve((-5.4,5.8),(-2,9.6),(4.6,10),(8.4,5.6)))),fill=hx('#b67a70',190),width=int(k*.3))
        d.line(P(f(curve((-6.4,12.2),(-2.2,14.8),(4,15.2),(9.4,11.2)))),fill=hx('#3a262a',235),width=int(k*.62)); im.alpha_composite(l)
    l,d=layer(); d.line(P(curve((-4.1,486.4),(-1.6,485.9),(1.6,485.9),(4.1,486.4))),fill=hx('#b3625c'),width=int(k*.5)); d.line(P([(-1.6,484.3),(1.6,484.3)]),fill=hx('#dba497',160),width=int(k*.35)); d.line(P(curve((-.9,494.6),(0,494.1),(.9,494.6))),fill=hx('#d79a8c',210),width=int(k*.35)); im.alpha_composite(l)
    im=im.resize((1280,1280),Image.LANCZOS); b=io.BytesIO(); im.save(b,'PNG'); return b.getvalue()
def uv(V): return np.stack([(V[:,0]-X0)/(X1-X0),(Y1-V[:,1])/(Y1-Y0)],-1)
