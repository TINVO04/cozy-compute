"""The character at the model sheet's own measurements. 1 unit = 1 sheet pixel; H(py) turns a sheet row into a height."""
import numpy as np, sys, io
from sdf import *; import face, glb
from PIL import Image,ImageDraw,ImageFilter
from scipy.interpolate import PchipInterpolator
H=lambda py:665.-np.asarray(py,float)
col=lambda h:np.array([int(h[i:i+2],16)/255 for i in (1,3,5)])
SKIN,HAIR,WHITE,GOLD,SILVER,NAVY,BLACK,TEAL,STOCK=map(col,['#ffe6d8','#43322e','#f7f4f1','#b98852','#c3cbd6','#14222f','#221c22','#2f9fb4','#5a4a45'])
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((np.asarray(x,float)-a)/(b-a),0,1))
B={'root':(None,(0,0,0)),'hips':('root',(0,330,4)),'spine':('hips',(0,372,8)),'chest':('spine',(0,412,8)),'neck':('chest',(0,466,-2)),'head':('neck',(0,482,-2)),
   'skirtF1':('hips',(0,352,30)),'skirtF2':('skirtF1',(0,302,35)),'skirtB1':('hips',(0,352,-16)),'skirtB2':('skirtB1',(0,302,-36))}
for s,n in ((1,'L'),(-1,'R')):
    B.update({f'clav{n}':('chest',(s*12,452,-2)),f'arm{n}':(f'clav{n}',(s*36,448,-3)),f'fore{n}':(f'arm{n}',(s*105,447,-3)),f'hand{n}':(f'fore{n}',(s*179,446,-3)),f'fing{n}1':(f'hand{n}',(s*205,445,-3)),f'fing{n}2':(f'fing{n}1',(s*216,444,-3)),f'thumb{n}':(f'hand{n}',(s*188,445,5)),
     f'delt{n}':(f'clav{n}',(s*36,448,-3)),f'elb{n}':(f'arm{n}',(s*105,447,-3)),f'wri{n}':(f'fore{n}',(s*179,446,-3)),f'hipj{n}':('hips',(s*22,322,1)),f'leg{n}':('hips',(s*22,322,1)),f'shin{n}':(f'leg{n}',(s*37,178,-1)),f'foot{n}':(f'shin{n}',(s*45,40,-7)),f'knee{n}':(f'leg{n}',(s*37,178,-1)),
     f'braid{n}1':('head',(s*44,502,-27)),f'braid{n}2':(f'braid{n}1',(s*58,484,-38)),f'braid{n}3':(f'braid{n}2',(s*78,474,-50))})
BN=list(B); PARTS=[]
def W(V,**w):
    M=np.zeros((len(V),len(BN)))
    for k,v in w.items(): M[:,BN.index(k)]=v
    return M
def add(name,slot,mat,m,c,w,**k):
    V,F,N=m; C=c(V,N) if callable(c) else np.broadcast_to(c,(len(V),3)).copy()
    PARTS.append(dict(name=name,slot=slot,mat=mat,V=V,F=F,N=N,C=C,W=w(V) if callable(w) else W(V,**{w:1}),**k)); return PARTS[-1]
def chain(d,at,a0,m0,m1,b0):
    """Weights along a limb: parent, half-turning joint, child."""
    p=ss(a0,m0,d);q=ss(m1,b0,d);return 1-p,p*(1-q),q
def fuse(ms):
    V=[];F=[];N=[];n=0
    for v,f,m in ms: V.append(v);F.append(f+n);N.append(m);n+=len(v)
    return np.vstack(V),np.vstack(F),np.vstack(N)
def tube(path,r,tubeseg=8,closed=False):
    P=np.array(path,float); n=len(P); T=np.roll(P,-1,0)-np.roll(P,1,0) if closed else np.gradient(P,axis=0); T/=np.linalg.norm(T,axis=1,keepdims=True)+1e-9
    r=np.broadcast_to(r,(n,)); u=np.cross(T[0],[0,1,0] if abs(T[0][1])<.8 else [1,0,0]); V=[]
    for i in range(n):
        u=u-T[i]*(u@T[i]); u/=np.linalg.norm(u)+1e-9; v=np.cross(T[i],u)
        for j in range(tubeseg): a=2*np.pi*j/tubeseg; V.append(P[i]+r[i]*(np.cos(a)*u+np.sin(a)*v))
    V=np.array(V);F=[]
    for i in range(n if closed else n-1):
        for j in range(tubeseg):
            a,b=i*tubeseg+j,i*tubeseg+(j+1)%tubeseg;c,d=((i+1)%n)*tubeseg+j,((i+1)%n)*tubeseg+(j+1)%tubeseg;F+=[[a,b,c],[b,d,c]]
    F=np.array(F);N=normals(V,F)
    if ((V-np.repeat(P,tubeseg,0))*N).sum()<0:F=F[:,::-1];N=-N
    return V,F,N
def ring(c,n,R,r,seg=36,t=8):
    n=np.array(n,float);n/=np.linalg.norm(n);a=np.cross(n,[0,1,0] if abs(n[1])<.9 else [1,0,0]);a/=np.linalg.norm(a);b=np.cross(n,a)
    return tube([np.array(c)+R*(np.cos(x)*a+np.sin(x)*b) for x in np.linspace(0,2*np.pi,seg,endpoint=False)],r,t,True)
def grid(rows,cols,fn,closed):
    V=np.array([[fn(i/(rows-1),j/(cols if closed else cols-1)) for j in range(cols)] for i in range(rows)]).reshape(-1,3);F=[]
    for i in range(rows-1):
        for j in range(cols if closed else cols-1): a,b=i*cols+j,i*cols+(j+1)%cols;F+=[[a,b,a+cols],[b,b+cols,a+cols]]
    return V,np.array(F)
# ------------------------------------------------------------------ head: front width and side profile, row by row
py =[ 98,104,112,122,134,146,156,163,170,175,179,183,186,188.5,190]
hwx=[  2, 13, 21, 26.2,28.2,28,27,25.7,23.6,20.8,17.6,13.4,9.6,5.6,1.4]
zf =[  0, 11, 20, 26.5,29.8,30.6,29.2,28.2,28.6,28.6,28.2,27.4,25.6,22.5,18]
zb =[-6,-18,-27,-33.5,-36,-34,-30,-26,-20,-14,-8,-2,4,8,12]
def headpt(u,v):
    y=98+u*(190-98); w,f,b=[np.interp(y,py,q) for q in (hwx,zf,zb)]; a=2*np.pi*v; sx,cz=np.sin(a),np.cos(a); zc=(f+b)/2-1; zr=(f-zc) if cz>0 else (zc-b)
    x=w*np.sign(sx)*abs(sx)**.94; z=zc+zr*np.sign(cz)*abs(cz)**(.78 if cz>0 else .9)
    if cz>0:
        z+=5.4*np.exp(-((y-169.6)/2.6)**2-(x/1.9)**2)+2.6*np.exp(-((y-163)/6)**2-(x/1.6)**2)      # nose
        z+=1.2*np.exp(-((y-177.6)/1.3)**2-(x/4)**2)+.9*np.exp(-((y-180.6)/1.3)**2-(x/3.4)**2)+1.6*np.exp(-((y-185.5)/2.6)**2-(x/4.5)**2) # lips, chin
        z-=2.2*np.exp(-((y-158.5)/5)**2-((abs(x)-13.5)/7)**2)                                        # eye sockets
    return x,float(H(y)),z
V,F=grid(48,52,headpt,True); F,N=orient(V,F)
wh=lambda V:W(V,head=1)
# only the front half carries the painted face, or the eyes would show again behind the ears
for nm_,mt_,k_ in (('head',True,V[F].mean(1)[:,2]>2),('headBack',False,V[F].mean(1)[:,2]<=2)):
    u,i=np.unique(F[k_],return_inverse=True);p=add(nm_,'head','face',(V[u],i.reshape(-1,3),N[u]),SKIN,wh,tex='face',UV=face.uv(V[u]) if mt_ else np.full((len(u),2),.004))
ear=[(ell((s*28.5,H(161),-4),(3.2,7.4,4.8)),s) for s in (1,-1)]
for f,s in ear: add('ear'+'LR'[s<0],'head','skin',mesh(lambda p,f=f,s=s:np.maximum(f(p),-ell((s*32,H(160.5),-2.6),(2.2,4.8,2.8))(p)),(s*28.5-5,H(170),-11),(s*28.5+5,H(152),3),.7,500),SKIN,wh)
# ------------------------------------------------------------------ hair
# Three pieces, one kind of strand. Every piece carries the distance across its strands in UV.x and
# the shader draws the same strands and the same sheen on all of them.
LOCK=7.0
groove=lambda u:np.abs(np.sin(np.pi*u/LOCK+.5*np.sin(u*.31)))
hc=(0,H(136),-4.5)
def dome(p,grow=0.):
    x,y,z=p[...,0],p[...,1],p[...,2];o=ell(hc,(36.0+grow,38.4+grow,40.2+grow))(p)
    w=np.interp(-y,[-H(136),-H(152),-H(165),-H(182)],[1,.985,.92,.72]);q=(np.hypot(x/(36.0+grow),(z+4.5)/(40.2+grow))-w)*37;return np.where(y<hc[1],q,o)
def scalp(p):
    x,y,z=p[...,0],p[...,1],p[...,2];i=ell((0,H(138),-4),(29.6,33.4,32.6))(p);return np.where(y<H(138),(np.hypot(x/29.8,(z+3.4)/33)-1)*30,i)
u_front=lambda p:np.arctan2(p[...,0],p[...,2]+4.5)*36
BUN=np.array([41.,H(118),-19.])
def u_back(p):
    # combed from the centre parting towards the bun on its own side
    ax=np.abs(p[...,0]);dy=p[...,1]-BUN[1];dx=ax-BUN[0];return np.arctan2(dy,-dx+6)*34
def backf(p):
    x,y,z=p[...,0],p[...,1],p[...,2];ax=np.abs(x);part=np.exp(-(x/1.5)**2)*ss(-4,-16,z)
    o=dome(p)-.75*groove(u_back(p))+1.5*part
    hem=H(181.5)+np.interp(ax,[0,8,16,24,31],[0,1,4,13,27])+1.1*np.abs(np.sin(ax*.55))+ss(-24,-8,z)*9
    return np.maximum(np.maximum(o,-scalp(p)),np.maximum(hem-y,z-4))
def frontf(p):
    x,y,z=p[...,0],p[...,1],p[...,2];ax=np.abs(x);u=u_front(p);o=dome(p,1.1)-.75*groove(u)
    split=np.minimum.reduce([np.abs(x-c) for c in (-15.5,-6,4.5,14)]);fringe=H(151.8)+7*np.clip(1-split/1.5,0,1)+.5*np.abs(np.sin(u*.45))
    lock=H(171.5)+.9*np.abs(np.sin(u*.45))+.08*np.abs(z-14);side=ss(23.6,25.8,ax)*(1-ss(17.5,20,z));line=(1-side)*fringe+side*lock
    # the rear edge runs from the crown, under the lace, to just in front of the ear
    rear=np.interp(y,[H(172),H(150),H(125),H(104),H(96)],[6.5,5,-1,-9,-14]);return np.maximum(np.maximum(o,-scalp(p)),np.maximum(line-y,rear-z))
def hairpart(name,m,u,w):p=add(name,'hair','hair',m,HAIR,w);p['UV']=np.stack([u(p['V']),np.zeros(len(p['V']))],-1);return p
hairpart('hairBack',mesh(backf,(-40,H(186),-48),(40,H(94),6),.8,4300),u_back,wh)
hairpart('hairFront',mesh(frontf,(-41,H(176),-18),(41,H(94),40),.72,4700),u_front,wh)
lace=[];bows=[]
for s,n in ((1,'L'),(-1,'R')):
    c=np.array([s*43,H(117.6),-20.]);axis=np.array([s*.93,.2,-.3]);axis/=np.linalg.norm(axis);e=ell(c,(16,19.3,19.8));bx=np.cross(axis,[0,1,0]);bx/=np.linalg.norm(bx);by=np.cross(axis,bx)
    def u_bun(p,c=c,axis=axis,bx=bx,by=by):
        # wound round itself: strands circle the bun's axis, wavering three times so it reads as twisted hair
        q=p-c;h=(q*axis).sum(-1);a=(q*bx).sum(-1);b=(q*by).sum(-1);r=np.hypot(a,b);return np.arctan2(r,h)*18.5+2.2*np.sin(3*np.arctan2(b,a)+r*.12)
    hairpart('bun'+n,mesh(lambda p,e=e,u=u_bun:e(p)-.75*groove(u(p)),c-24,c+24,.8,1700),u_bun,wh)
    c=np.array([s*33,H(119.5),-19.]);nn=np.array([s*.91,.41,0]);a=np.array([0,0,1.]);b=np.cross(nn,a)
    lace+=[ell(c+21.8*(np.cos(t)*a+np.sin(t)*b),(2.7,2.7,2.7)) for t in np.linspace(0,2*np.pi,26,endpoint=False)]
    k=np.array([s*41,H(141),-17.]); strips=[mesh(ell(k,(2.5,2.9,2.5)),k-4,k+4,.7,240)]
    for d,w0,w1 in (([s*18,-8,1],1.7,5),([s*3,-19,4],1.6,4.8)):
        face_=[s*.25,0,1.] if d[1]>-10 else [s*.8,0,.75]
        d=np.array(d,float);u=d/np.linalg.norm(d);side=np.cross(u,face_);side/=np.linalg.norm(side);nn=np.cross(side,u);Vv=[]
        for i in range(9):
            q=i/8
            for j in range(7):
                v=j/3-1;Vv.append(k+d*q*(1-.17*(1-abs(v))*(q**6))+side*v*(w0+(w1-w0)*q**.8)+nn*(1.1*np.sin(q*4)*v*.5+.5*np.sin(q*5)))
        Vv=np.array(Vv);Ff=[]
        for i in range(8):
            for j in range(6):a0=i*7+j;Ff+=[[a0,a0+7,a0+1],[a0+1,a0+7,a0+8]]
        Ff=np.array(Ff);Nn=normals(Vv,Ff)
        if Nn[:,2].mean()<0:Ff=Ff[:,::-1];Nn=-Nn
        strips.append((np.vstack([Vv,Vv-Nn*.7]),np.vstack([Ff,Ff[:,::-1]+63]),np.vstack([Nn,-Nn])))
    add('bow'+n,'headwear','cloth',fuse(strips),WHITE,wh)
    path=np.array([[37,507,-24],[42.5,500,-27.5],[47.5,493,-31],[53,486.4,-35.5],[59.5,481,-40],[66.5,476.8,-44.5],[74,473.8,-49.5],[82,472,-54.5],[90,471.4,-59.5]])*[s,1,1]
    tt=np.linspace(0,8,81);Pc=np.stack([np.interp(tt,range(9),path[:,i]) for i in range(3)],1)
    for _ in range(12):Pc[1:-1]=(Pc[:-2]+2*Pc[1:-1]+Pc[2:])/4
    Tn=np.gradient(Pc,axis=0);Tn/=np.linalg.norm(Tn,axis=1,keepdims=True);U1=np.cross(Tn,[0,0,1.]);U1/=np.linalg.norm(U1,axis=1,keepdims=True);U2=np.cross(Tn,U1);plait=[]
    wb=lambda V,n=n,s=s:(lambda a:W(V,**{f'braid{n}1':1-ss(52,64,a),f'braid{n}2':ss(52,64,a)*(1-ss(72,84,a)),f'braid{n}3':ss(72,84,a)}))(V[:,0]*s)
    for k3 in range(3):
        ph=np.linspace(0,2*np.pi*4.6,81)+k3*2*np.pi/3;tap=np.interp(np.linspace(0,1,81),[0,.12,1],[1.05,1,.72]);cen=Pc+U1*(3.0*np.sin(ph)*tap)[:,None]+U2*(1.75*np.sin(2*ph)*tap)[:,None]
        m=tube(cen,3.05*tap,8);p=add(f'braid{n}{k3}','hair','hair',m,HAIR,wb);p['UV']=np.stack([(np.arange(len(m[0]))%8-4)/8*2*LOCK+LOCK/2,np.zeros(len(m[0]))],-1)
        # the seam of the tube repeats a whole strand, so it never shows
    e1=np.array([s*97,471.2,-64.]);d=np.array([s*.8,.02,-.6]);d/=np.linalg.norm(d);d1=np.cross(d,[0,1,0]);d1/=np.linalg.norm(d1);tuft=cap(e1,e1+d*20,3.4,10)
    u_t=lambda p,e1=e1,d1=d1:np.arctan2(p[...,1]-e1[1],(p-e1)@d1)*9
    tf=lambda p,e1=e1,d=d,tuft=tuft,u_t=u_t:np.maximum(tuft(p)-.6*groove(u_t(p)),((p-e1)@d)-25+3*groove(u_t(p)))
    lo=np.minimum([s*90,452,-92],[s*128,452,-92]);hi=np.maximum([s*90,492,-50],[s*128,492,-50]);hairpart('tuft'+n,mesh(tf,lo,hi,.9,950),u_t,wb)
    add('tie'+n,'hair','metal',mesh(ell(e1-d*2,(5,5.4,5)),e1-8,e1+8,.9,200),GOLD,wb); add('gem'+n,'hair','metal',mesh(ell(e1-d*2+[s*1.5,0,4.2],(2.7,3.2,2)),e1-9,e1+9,.6,250),TEAL,wb)
    add('ring'+n,'earring','metal',mesh(uni([torus((s*28.4,H(171),-4),(0,0,1),2.2,.8),box((s*28.2,H(186.5),-4),(3.1,9.4,1),.6),cap((s*28.4,H(174),-4),(s*28.3,H(178),-4),.8)]),(s*28.3-5,H(198),-8),(s*28.3+5,H(166),0),.6,600),GOLD,wh)
add('lace','headwear','cloth',mesh(uni(lace,1.2),(-60,H(146),-48),(60,H(94),8),.95,1900),WHITE,wh)
# ------------------------------------------------------------------ body skin: neck, shoulders, arms, hands
def wskin(V):
    x,y,z=V[:,0],V[:,1],V[:,2];ax=np.abs(x);c=ss(396,420,y);h=1-ss(361,384,y);nk=ss(462,474,y)*(1-ss(16,24,ax));hd=ss(478,486,y)
    body,dl,am=chain(ax,None,20,37,37,56);k_=ss(1,13,np.where(y>419,armhole(V),-9));dl,am=dl*k_,am*k_;body=1-dl-am;up,el,fo=chain(ax,None,80,103,107,130);fo2,wr,hn=chain(ax,None,168,178,180,190);cl=.8*ss(12,26,ax)*ss(420,444,y)
    t_=ss(6.2,8.4,z)*ss(186,192,ax)*(1-ss(206,209,ax));f=ss(202,208,ax)*(1-t_);g=ss(213,219,ax);base=(1-h)*c*(1-nk)
    M=dict(hips=h,spine=(1-h)*(1-c),neck=nk*(1-hd),head=nk*hd,chest=base*body*(1-cl))
    for s,n in ((1,'L'),(-1,'R')):
        o=(x*s>=0)*base;M['clav'+n]=o*body*cl;M['delt'+n]=o*dl;M['arm'+n]=o*am*up;M['elb'+n]=o*am*el;M['fore'+n]=o*am*fo*fo2;M['wri'+n]=o*am*fo*wr;k=o*am*fo*hn
        M['hand'+n]=k*(1-f)*(1-t_);M[f'fing{n}1']=k*f*(1-g);M[f'fing{n}2']=k*f*g;M['thumb'+n]=k*t_
    r=W(V,**M);return r/(r.sum(1,keepdims=True)+1e-9)
ax_=[22,32,42,55,70,88,105,120,135,155,172,184];ar_=[11.4,13.2,13.7,13.2,12.2,10.9,10.3,10.7,10.3,8.6,6.6,6.0]
def armf(s):
    def f(p):
        a=p[...,0]*s;r=np.interp(a,ax_,ar_);yc=np.interp(a,[30,60,180],[446.4,447.6,446]);q=np.hypot(p[...,1]-yc,(p[...,2]+3)*1.06)-r;return np.maximum(q,np.maximum(20-a,a-186))
    return f
arms=[armf(1),armf(-1)];HANDS=[];PENDING=[]
for s,n in ((1,'L'),(-1,'R')):
    Q=lambda a,y,z:np.array([s*a,y,z],float); palm=[ell(Q(195,445.4,-3),(13.5,4.7,8.6)),ell(Q(186,445.6,-3),(9,5.4,6.8)),ell(Q(189,444.4,3.6),(8,4.6,5))]
    fg=[]
    for z,l0,l1,r in ((6.6,11.4,20.6,2.3),(1.9,13,24,2.35),(-2.8,12.2,22.2,2.3),(-7.2,9.6,17,2.0)):
        a=Q(203,445.2,z*.9-2.2);m=a+[s*l0,-.9,z*.14];e=a+[s*l1,-2.6,z*.2]; fg+=[cap(a,m,r+.15,r-.05),cap(m,e,r-.05,r-.75)]
    th=[cap(Q(187,444.6,5),Q(196,443.6,11),3.5,2.9),cap(Q(196,443.6,11),Q(204,443,13.6),2.85,2)]
    f=lambda p,palm=palm,fg=fg,th=th:smin(smin(uni(palm,4)(p),np.minimum.reduce([uni(fg[i:i+2],.8)(p) for i in range(0,8,2)]),.9),uni(th,1.5)(p),2.4)
    HANDS.append((s,f))
    add('coil'+n,'wrist','metal',fuse([ring(Q(a,446.2,-3),(1,0,0),15.4,2.75,20,5) for a in np.linspace(130.5,169,8)]),SILVER,'fore'+n); add('cuffband'+n,'wrist','metal',tube([Q(a,446,-3) for a in (171.6,172,177.4,177.8)],[8,12.2,12.2,8],28),GOLD,'fore'+n)
# ------------------------------------------------------------------ dress bodice
tp =[186,190,196,204,212,220,228,236,244,252,260,268,276,284,294,300]
tw =[12.2,12.8,13.2,16.5,21.5,25,28.5,33.5,37.4,38.8,36.4,32.6,29.4,28.2,28.6,29.6]
tf_=[7.6,8,8.6,10.6,13.4,19,27,33.4,37.2,38,36.2,34.6,33.8,33.8,33.9,34]
tb =[-15,-16.4,-18.5,-21.5,-24.5,-26.5,-27.4,-26.4,-24.2,-21.4,-18.4,-15,-12.6,-12.2,-13.4,-15.4]
hole=[(30,194.5),(17.5,197),(15.5,199.5),(15.2,203),(17.2,208),(19.4,214),(22,221),(25.4,229),(29.6,236),(34.5,241.4),(41,244.6),(52,246)]
smooth_=[PchipInterpolator(tp,v) for v in (tw,tf_,tb)]
def bodyf(p,grow=0.):
    x,y,z=p[...,0],p[...,1],p[...,2];q=665-y;w,f,b=[v(np.clip(q,186,300))+grow for v in smooth_];b=b-2*grow;zc=(f+b)/2;zr=np.where(z>zc,f-zc,zc-b)
    bust=9.4*np.exp(-((q-250)/np.where(q>250,11,15))**2)*np.exp(-((np.abs(x)-15.5)/11.5)**2)*ss(0,.6,(z-zc)/zr);n=((np.abs(x)/w)**2.15+(np.abs(z-zc)/(zr+bust))**2.15)**(1/2.15);return (n-1)*np.minimum(w,zr)*.96
armhole=lambda p:(np.abs(p[...,0])-np.interp(665-p[...,1],[v for _,v in hole],[u for u,_ in hole]))*.8
def bodicef(p):
    q=665-p[...,1];open_=np.where(q<246,armhole(p),-9);return np.maximum(np.maximum(bodyf(p),-bodyf(p,-3.)),np.maximum(np.maximum(open_,186.5-q),q-297))
V,F,N=mesh(bodicef,(-42,H(303),-32),(42,H(183),52),.95,6400,lambda V:bodyf(V)<-.8)
def skinf(p):
    ax=np.abs(p[...,0]);torso=np.maximum(bodyf(p,-.55),(665-p[...,1])-268);limb=np.minimum(arms[0](p),arms[1](p))
    # shoulder cap and the slope up to the neck soften the join before it is blended
    capd=ell((37.5,448.6,-4),(12.6,13.4,12.4))(np.concatenate([ax[...,None],p[...,1:]],-1));slope=cap((8,460.5,-6),(33,453.5,-5),8.5,8.4)(np.concatenate([ax[...,None],p[...,1:]],-1))
    d=smin(smin(smin(limb,capd,7),slope,12),torso,9);d=smin(d,cap((0,448,-3),(0,489,-3),10.6,10.7)(p),9)
    # under the dress the skin stays just below the cloth, and rises to meet the armhole
    q=665-p[...,1];lim=bodyf(p)+1.0-np.maximum(0,np.where(q<246,armhole(p),-9)+2.6*ss(224,236,q))*(1.5+1.3*ss(216,206,q))-np.maximum(0,187.6-q)*3;d=np.maximum(d,np.where(q<300,lim,-99))
    for s_,f in HANDS:d=smin(d,np.where(p[...,0]*s_>160,f(p),9.),2.5)
    return d
add('skin','body','skin',refine(skinf,refine(skinf,mesh(skinf,(-236,H(270),-34),(236,490,46),.85,10500,lambda V:(armhole(V)<-3.2)&(V[:,1]<H(191))|(V[:,1]<H(247.5))&(np.abs(V[:,0])<44)),lambda V:(lambda a:(a>24)&(a<64)|(a>78)&(a<134))(np.abs(V[:,0])),5.6),lambda V:(np.abs(armhole(V))<2.5)&(V[:,1]>H(222)),2.6),SKIN,wskin)
def wbod(V):
    y=V[:,1];ax=np.abs(V[:,0]);h=1-ss(361,384,y);c=ss(396,420,y);nk=ss(464,474,y);cl=.8*ss(12,26,ax)*ss(420,444,y);b=(1-h)*c*(1-nk);M=dict(hips=h,spine=(1-h)*(1-c),neck=nk,chest=b*(1-cl))
    for s,n in ((1,'L'),(-1,'R')):M['clav'+n]=b*cl*(V[:,0]*s>0)
    return W(V,**M)
def atlas(x,pyv,back):return np.stack([(np.asarray(x)/88+.5)*.5+(.5 if back else 0),(np.asarray(pyv)-180)/240],-1)
for back in (False,True):
    c=V[F].mean(1)[:,2]>np.interp(665-V[F].mean(1)[:,1],tp,(np.array(tf_)+tb)/2); f=F[c!=back];u,i=np.unique(f,return_inverse=True);v=V[u]
    add('bodice'+('B' if back else 'F'),'top','dress',(v,i.reshape(-1,3),N[u]),(1,1,1),wbod,tex='dress',UV=atlas(-v[:,0] if back else v[:,0],665-v[:,1],back))
def surf(x,y,front):
    # walk in from outside until the ray meets the dress
    zs=np.arange(48,0,-.25) if front else np.arange(-34,6,.25);d=bodyf(np.stack([np.full(len(zs),x),np.full(len(zs),float(H(y))),zs],-1));k=np.argmax(d<0);return zs[k]
def side_(s_,z):
    xs=np.arange(48,10,-.25);q=np.interp(xs,[u for u,_ in hole[3:]],[v for _,v in hole[3:]]);d=bodyf(np.stack([xs,665-q,np.full(len(xs),z)],-1));k=np.argmax(d<0);return s_*(xs[k]+.35),float(665-q[k]),z
for s_ in (1,-1):
    hp=[(x,y) for x,y in hole if 201<y<244];zt=[surf(hp[0][0],hp[0][1],k) for k in (False,True)]
    pa=[(s_*x,float(H(y)),surf(x,y,True)+.35) for x,y in hp]+[side_(s_,z) for z in np.linspace(surf(hp[-1][0],hp[-1][1],True)-3,surf(hp[-1][0],hp[-1][1],False)+3,9)]+[(s_*x,float(H(y)),surf(x,y,False)-.35) for x,y in hp[::-1]]+[(s_*15.2,float(H(200.5)),z) for z in np.linspace(zt[0]+3,zt[1]-3,5)];pa=np.array(pa+pa[:1])
    d_=np.r_[0,np.cumsum(np.linalg.norm(np.diff(pa,axis=0),axis=1))];pa=np.stack([np.interp(np.linspace(0,d_[-1],72,endpoint=False),d_,pa[:,k]) for k in range(3)],1)
    for _ in range(4):pa=(np.roll(pa,1,0)+2*pa+np.roll(pa,-1,0))/4
    for _ in range(4):
        for g,lv in ((lambda p:bodyf(p),.3),(armhole,-.1)):n_=grad(g,pa,.2);pa=pa-n_*((g(pa)-lv)/np.maximum(1e-3,np.linalg.norm(np.stack([(g(pa+np.eye(3)[i]*.2)-g(pa-np.eye(3)[i]*.2))/.4 for i in range(3)],-1),axis=1)))[:,None]
    add('piping'+'LR'[s_<0],'top','trim',tube(pa,1.3,6,True),GOLD*.86,wbod)
# ------------------------------------------------------------------ hips and legs: one continuous skin
hips=[ell((0,340,6),(36,30,25)),ell((0,324,-6),(39.4,25,24))]
legs=lambda s:[ell((s*24,322,-1),(22.5,26,24.5)),cap((s*25,320,0),(s*30,270,2),24.4,22),cap((s*30,270,2),(s*37,180,0),22,15.8),cap((s*37,180,-1),(s*40.6,130,-6),15.6,15.8),cap((s*40.6,130,-6),(s*45,48,-7.5),15.6,10.2),cap((s*45,48,-7.5),(s*45.6,28,-7),10.2,9.6)]
def wleg(V):
    x,y=V[:,0],V[:,1];hp,hj,lg=chain(-y,None,-350,-324,-320,-292);up,kn,sh=chain(-y,None,-204,-182,-174,-150);f=1-ss(34,48,y);M={'hips':hp}
    for s,n in ((1,'L'),(-1,'R')):b_=3+5*ss(272,300,y);o=ss(-1,1,x*s/b_);M['hipj'+n]=o*hj;M['leg'+n]=o*lg*up;M['knee'+n]=o*lg*kn;M['shin'+n]=o*lg*sh*(1-f);M['foot'+n]=o*lg*sh*f
    return W(V,**M)
lf=lambda p:smin(uni(hips,14)(p),np.minimum(uni(legs(1),8)(p),uni(legs(-1),8)(p)),9)
add('legs','body','skin',mesh(lf,(-68,24,-36),(68,372,38),1.4,4600,lambda V:V[:,1]>H(328)),SKIN,wleg)
def shortsf(p):
    ax=np.abs(p[...,0]);cut=H(338)+4*np.cos(np.arctan2(p[...,2],ax-24)*2)-ss(16,3,ax)*15;return np.maximum(lf(p)-1.3,np.maximum(cut-p[...,1],np.maximum(p[...,1]-376,np.where(p[...,1]>361,bodyf(p)+1.3,-9))))
add('shorts','bottom','cloth',mesh(shortsf,(-60,H(372),-36),(60,379,38),1.2,2000),BLACK,wleg)
# skirt panels hug the hips at the waist, then fall free
fw=([292,297,306,318,330,345,360,375,390,402,412,418],[27.6,28.2,27.8,25.2,22.2,19.2,16.6,13.6,10,6.8,3.4,.8]);bw=([292,297,306,330,360,390,411],[27.6,28.4,28.8,29.2,28.8,28.2,27.8])
def girdle(deg,y,grow,front):
    # a point on the dress at waist height, by angle from straight ahead (or straight behind)
    w,f,b=[float(v(min(y,299))) for v in smooth_];zc=(f+b)/2;zr=(f-b)/2+grow;a=np.radians(deg);sn,cs=np.sin(a),abs(np.cos(a));p=2/2.15
    return np.array([(w+grow)*np.sign(sn)*abs(sn)**p,float(H(y)),zc+(1 if front else -1)*zr*cs**p])
def panel(front):
    P=fw if front else bw;top,bot=292,P[0][-1];rows,cols=24,17;Vv=[];UV=[]
    for i in range(rows):
        y=top+(bot-top)*i/(rows-1);w=np.interp(y,*P)
        for j in range(cols):
            u=-1+2*j/(cols-1);x=u*w;hip=np.interp(y,[296,310,325,340,420],[30,34,39.5,43,43])
            if front:zf_=np.interp(y,[296,320,350,418],[34.6,35.2,35.2,34.4]);z=zf_-(zf_-9)*(1-np.sqrt(max(0,1-(x/(hip+1.6))**2)))
            else:zf_=np.interp(y,[296,310,322,336,350,365,411],[-15.2,-20,-27,-33.5,-37.6,-39.6,-40.4]);z=zf_+(-zf_+4)*(1-np.sqrt(max(0,1-(x/(hip+1.6))**2)))
            k=ss(296,319,y);r_=girdle(u*90,y,.45,front);q_=np.array([x,float(H(y)),z])*k+r_*(1-k)
            Vv.append(tuple(q_));UV.append(atlas(u*w if front else -u*w,y,not front))
    Vv=np.array(Vv);UV=np.array(UV);F=[]
    for _ in range(60):
        # clear of the shorts everywhere
        m_=(shortsf(Vv)<1.3)&(Vv[:,1]<H(300))
        if not m_.any():break
        Vv[m_]+=np.stack([np.sign(Vv[m_,0])*.12,0*Vv[m_,0],0*Vv[m_,0]+(.3 if front else -.3)],1)
    for i in range(rows-1):
        for j in range(cols-1):a=i*cols+j;F+=[[a,a+cols,a+1],[a+1,a+cols,a+cols+1]]
    F=np.array(F);N=normals(Vv,F)
    if (N[:,2].mean()>0)!=front:F=F[:,::-1];N=-N
    n=len(Vv);return (np.vstack([Vv,Vv-N*.4]),np.vstack([F,F[:,::-1]+n]),np.vstack([N,-N])),np.vstack([UV,UV])
for front in (True,False):
    m,uvp=panel(front);b='skirtF' if front else 'skirtB'
    add(b,'top','dress',m,(1,1,1),lambda V,b=b:(lambda h,l,sp:W(V,**{'spine':sp,'hips':h*(1-sp),b+'1':(1-h)*(1-l),b+'2':(1-h)*l}))(ss(338,362,V[:,1]),1-ss(290,314,V[:,1]),ss(361,384,V[:,1])),tex='dress',UV=uvp)
for s,n in ((1,'L'),(-1,'R')):
    # the two halves of the clasp sit either side of the seam
    arc=[girdle(s*(90-d),293.5,1.1,True) if d>=0 else girdle(s*(90+d),293.5,1.1,False) for d in np.linspace(26,-26,15)];kn=[]
    for i_,r_ in ((0,1.7),(3,2.1),(11,2.1),(14,1.7)):c_=arc[i_];kn.append(mesh(ell(c_,(r_*.8,r_,r_*1.25)),c_-4,c_+4,.7,90))
    add('clasp'+n,'top','trim',fuse([tube(arc,.95,6)]+kn),GOLD*.86,wbod)
for s,n in ((1,'L'),(-1,'R')): add('sock'+n,'shoes','cloth',mesh(uni([cap((s*45.4,50,-7),(s*45.5,24,-6),10.6,9.8),cap((s*45.5,30,-4),(s*45.6,15,24),9.4,8.4)],6),(s*45.5-14,8,-22),(s*45.5+14,60,38),1.2,600),WHITE,'foot'+n)
def thigh(a,y):
    # walk outwards from inside the thigh until the skin ends
    r=np.arange(8,40,.1);k=lf(np.stack([-31+r*np.sin(a),np.full(len(r),y),1+r*np.cos(a)],-1));return r[np.argmax(k>0)]
gy=[H(402.6),H(402),H(389),H(388.4)];Vg=[];ga=np.linspace(0,2*np.pi,44,endpoint=False);gr=np.array([[thigh(a,y) for a in ga] for y in (H(402),H(395.5),H(389))]).max(0)
gr=(np.roll(gr,1)+2*gr+np.roll(gr,-1))/4
for y,o in zip(gy,(-.6,2.2,2.2,-.6)):Vg+=[(-31+(r+o)*np.sin(a),float(y),1+(r+o)*np.cos(a)) for a,r in zip(ga,gr)]
Vg=np.array(Vg);Fg=np.array([q for i in range(3) for j in range(44) for q in ([i*44+j,i*44+(j+1)%44,i*44+44+j],[i*44+(j+1)%44,i*44+44+(j+1)%44,i*44+44+j])])
add('garter','leg','metal',(Vg,*orient(Vg,Fg)),GOLD,'legR')
# sheer trousers: a balloon hung from the hip at the sides, open in a V front and back
oy=[395,410,434,448,462,476,490,504,518,532,546,560,574,586,594,600];oo=[51.5,55,59.5,63.5,67,71,75.5,79.8,84.4,88.4,92,93.6,89.6,79,69,63];oi=[8,7,6.6,6,5.2,4.6,3.6,3.2,2.8,2.4,1.8,2.4,7.6,17,25,30]
ozf=[24,24.6,25,25,25,25,24.4,23,19.4,17.4,16,15.4,14.4,14,12,10];ozb=[-24,-24,-23.6,-23.8,-26,-29,-32,-36,-40,-44,-47.6,-49,-45.6,-37,-29,-24]
cut=lambda a:np.interp(np.abs(np.sin(a)),[0,.16,.5,.86,1],[501,493,452,412,396])
for s,n in ((1,'L'),(-1,'R')):
    def pan(u,v,s=s):
        a=2*np.pi*v;t0=cut(a);y=t0+(600-t0)*u;o,i,f,b=[np.interp(y,oy,q) for q in (oo,oi,ozf,ozb)];c=(o+i)/2;r=(o-i)/2;zc=(f+b)/2;fold=1+.012*np.sin(a*14)*ss(470,560,y)
        return s*(c+r*np.sin(a)*fold),float(H(y)),zc+(f-b)/2*np.cos(a)*fold
    V,F=grid(30,40,pan,True);F,N=orient(V,F);yy=665-V[:,1];leg=np.interp(yy,[395,490,540,600],[21,17,16,11]);rr=np.interp(yy,oy,(np.array(oo)-oi)/2)
    wl=lambda V,n=n:(lambda c,f:W(V,**{'leg'+n:c[0],'knee'+n:c[1],'shin'+n:c[2]*(1-f),'foot'+n:c[2]*f}))(chain(-V[:,1],None,-222,-184,-172,-134),(1-ss(56,80,V[:,1]))*.35)
    p=add('trousers'+n,'bottom','sheer',(V,F,N),(1,1,1),wl);p['C']=np.stack([np.clip(np.sqrt(np.maximum(0,1-(leg/rr)**2)),0,.97)]*3,-1)
    add('hem'+n,'bottom','cloth',tube([np.array(pan(0,v)) for v in np.linspace(0,1,72,endpoint=False)],1.5,6,True),BLACK,wl)
    fur=[ell((s*(45.4)+14*np.cos(t),H(607)+(-1)**k*1.2,-8+13*np.sin(t)),(5,6.6,5)) for k,t in enumerate(np.linspace(0,2*np.pi,16,endpoint=False))]
    add('fur'+n,'shoes','cloth',mesh(uni(fur,2),(s*45.4-22,H(617),-30),(s*45.4+22,H(597),14),1.1,800),WHITE,wl)
    k=np.array([s*49,H(585.5),15.5]);loop=lambda q:[k+[np.sin(t)*12.6*1,np.sin(2*t)*5.2,2.4+np.cos(t)*.6-abs(np.sin(t))*2.4] for t in np.linspace(0,2*np.pi,48,endpoint=False)]
    add('silver'+n,'bottom','metal',fuse([tube(loop(0),1.5,6,True),mesh(ell(k+[0,0,3],(2.8,3.2,2.4)),k-6,k+7,.8,200)]),SILVER,wl)
    # shoes: heel at z=-22, toe at z=52
    zz=[-24,-23,-14,-4,6,18,30,42,49,52.5];sw=[.5,8.8,11,11.6,12,13.2,13.6,12,8,2];st=[640,634,631,634,639,643,646,649,652,655]
    def shoe(u,v,s=s):
        z=np.interp(u,np.linspace(0,1,10),zz);w=np.interp(z,zz,sw);t=float(H(np.interp(z,zz,st)));t=t if w>6 or z>0 else 16+(t-16)*w/8.8;a=np.pi*2*v;return s*45.6+w*np.cos(a),(max(np.sin(a),0)**.8)*(t-10)+10.0-(1.2 if np.sin(a)<0 else 0),z
    V,F=grid(20,20,shoe,True);F,N=orient(V,F);add('shoe'+n,'shoes','cloth',(V,F,N),BLACK,'foot'+n)
    def sole(u,v,s=s):
        z=np.interp(u,np.linspace(0,1,10),zz);w=np.interp(z,zz,sw)+.9;a=2*np.pi*v;c,q=np.cos(a),np.sin(a);lo=0 if (z<-3 or z>16) else 4.4;return s*45.6+w*np.sign(c)*abs(c)**.4,(10.4 if q>0 else lo),z
    V,F=grid(28,16,sole,True);F,N=orient(V,F);add('sole'+n,'shoes','cloth',(V,F,N),GOLD,'foot'+n)
    add('strap'+n,'shoes','cloth',ring((s*45.4,H(626),-6),(0,1,.12),10.6,1.7),BLACK,'foot'+n);add('buckle'+n,'shoes','metal',mesh(uni([torus((s*45.4,H(626.5),5.6),(0,0,1),3,.9)]),(s*45.4-5,H(632),3),(s*45.4+5,H(621),8),.6,300),SILVER,'foot'+n)
# ------------------------------------------------------------------ drawn cloth
def dress_tex():
    k=10;W0,H0=88,240;im=Image.new('RGB',(W0*2*k,H0*k),'#fbf9f7');br='#94673f';pt=lambda x,y,b=0:((x+44+b*88)*k,(y-180)*k);sh=Image.new('L',im.size,0);d=ImageDraw.Draw(sh)
    for b in (0,1):
        for x0,y0,x1,y1,w,a in ([(-26,276,-12,300,4,55),(26,276,12,300,4,55),(-24,300,-10,350,5,70),(22,300,8,340,4,55),(-6,316,2,402,4,60),(12,330,4,390,3,45)] if not b else [(-24,214,-12,262,5,60),(24,214,12,262,5,60),(0,206,0,282,3,40),(-22,300,-14,392,4,55),(20,300,12,380,4,50),(-28,286,-14,296,4,60),(28,286,14,296,4,60)]):d.line([pt(x0,y0,b),pt(x1,y1,b)],fill=a,width=w*k)
    sh=sh.filter(ImageFilter.GaussianBlur(2.4*k));im=Image.composite(Image.new('RGB',im.size,'#aeb2c8'),im,sh);d=ImageDraw.Draw(im);L=lambda pts,b=0,w=1.9,c=br:d.line([pt(x,y,b) for x,y in pts],fill=c,width=int(w*k),joint='curve')
    arm=[(17,203),(19.6,212),(21.6,220),(25.6,230),(33.5,238.6),(42,243)]
    for b in (0,1):
        L([(-15,187.4),(-6,188.4),(6,188.4),(15,187.4)] if not b else [(-15,187.4),(15,187.4)],b,2.6)
    # teardrop opening
    te=[(9.8*np.sin(t)*np.sin(t/2)**1.2,232-13*np.cos(t)*1) for t in np.linspace(0,2*np.pi,60)];d.polygon([pt(x,y) for x,y in te],fill='#ffe6d8');L(te+te[:1],0,2.1)
    L([(0,188),(0,219)],0,1.5)
    for s in (1,-1):L([(0,214),(s*8,216.4),(s*19.6,212.4)],0,1.7)
    for y in (204,213.6):
        for s in (1,-1):d.polygon([pt(s*2.2,y),pt(s*5.6,y-2.6),pt(s*8.6,y),pt(s*5.6,y+2.6)],outline=br,width=int(1.1*k))
        d.ellipse([pt(-1.8,y-1.8),pt(1.8,y+1.8)],fill=br)
    e=[(np.interp(y,*fw)-1.1,y) for y in np.linspace(299,416,30)];L([(-x,y) for x,y in e]+e[::-1],0,2.3);e=[(np.interp(y,*bw)-1.2,y) for y in np.linspace(299,409.6,20)];L([(-x,y) for x,y in e]+e[::-1],1,2.3)
    b=io.BytesIO();im.resize((W0*2*6,H0*6),Image.LANCZOS).save(b,'PNG');return b.getvalue()
IMAGES={'face':face.pic(),'dress':dress_tex()}
if __name__=='__main__':
    try: from motion import clips; C=clips(B)
    except ImportError: C={}
    glb.write(sys.argv[1],PARTS,B,C,IMAGES); print(len(PARTS),'parts',sum(len(p['F']) for p in PARTS),'tris',list(C))
