"""The character at the model sheet's own measurements. 1 unit = 1 sheet pixel; H(py) turns a sheet row into a height."""
import numpy as np, sys, io
from sdf import *; import face, glb
from PIL import Image,ImageDraw,ImageFilter
H=lambda py:665.-np.asarray(py,float)
col=lambda h:np.array([int(h[i:i+2],16)/255 for i in (1,3,5)])
SKIN,HAIR,WHITE,GOLD,SILVER,NAVY,BLACK,TEAL,STOCK=map(col,['#ffe6d8','#43322e','#f7f4f1','#b98852','#c3cbd6','#14222f','#221c22','#2f9fb4','#5a4a45'])
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((np.asarray(x,float)-a)/(b-a),0,1))
B={'root':(None,(0,0,0)),'hips':('root',(0,330,4)),'spine':('hips',(0,372,8)),'chest':('spine',(0,412,8)),'neck':('chest',(0,466,-2)),'head':('neck',(0,482,-2)),
   'skirtF1':('hips',(0,352,30)),'skirtF2':('skirtF1',(0,302,35)),'skirtB1':('hips',(0,352,-16)),'skirtB2':('skirtB1',(0,302,-36))}
for s,n in ((1,'L'),(-1,'R')):
    B.update({f'clav{n}':('chest',(s*12,452,-2)),f'arm{n}':(f'clav{n}',(s*36,448,-3)),f'fore{n}':(f'arm{n}',(s*105,447,-3)),f'hand{n}':(f'fore{n}',(s*179,446,-3)),f'fing{n}1':(f'hand{n}',(s*205,445,-3)),f'fing{n}2':(f'fing{n}1',(s*216,444,-3)),f'thumb{n}':(f'hand{n}',(s*188,445,5)),
     f'leg{n}':('hips',(s*22,322,1)),f'shin{n}':(f'leg{n}',(s*37,178,-1)),f'foot{n}':(f'shin{n}',(s*45,40,-7)),
     f'braid{n}1':('head',(s*44,502,-27)),f'braid{n}2':(f'braid{n}1',(s*58,484,-38)),f'braid{n}3':(f'braid{n}2',(s*78,474,-50))})
BN=list(B); PARTS=[]
def W(V,**w):
    M=np.zeros((len(V),len(BN)))
    for k,v in w.items(): M[:,BN.index(k)]=v
    return M
def add(name,slot,mat,m,c,w,**k):
    V,F,N=m; C=c(V,N) if callable(c) else np.broadcast_to(c,(len(V),3)).copy()
    PARTS.append(dict(name=name,slot=slot,mat=mat,V=V,F=F,N=N,C=C,W=w(V) if callable(w) else W(V,**{w:1}),**k)); return PARTS[-1]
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
V,F=grid(56,60,headpt,True); F,N=orient(V,F)
wh=lambda V:W(V,head=1)
p=add('head','head','face',(V,F,N),SKIN,wh,tex='face'); p['UV']=face.uv(V); p['UV'][V[:,2]<-9]=[.5,.02]
ear=[(ell((s*28.5,H(161),-4),(3.2,7.4,4.8)),s) for s in (1,-1)]
for f,s in ear: add('ear'+'LR'[s<0],'head','skin',mesh(lambda p,f=f,s=s:np.maximum(f(p),-ell((s*32,H(160.5),-2.6),(2.2,4.8,2.8))(p)),(s*28.5-5,H(170),-11),(s*28.5+5,H(152),3),.7,500),SKIN,wh)
# ------------------------------------------------------------------ hair
hc=(0,H(136),-4.5); outer=ell(hc,(36.4,38.6,40.5))
def hairf(p):
    x,y,z=p[...,0],p[...,1],p[...,2];ax=np.abs(x);an=np.arctan2(x,z+4.5)
    ridge=.8*np.abs(np.sin(an*11))*ss(H(100),H(118),y)+.25*np.sin(an*37)
    o=outer(p)+ridge; w=np.interp(-y,[-H(136),-H(152),-H(165),-H(180)],[1,.985,.92,.74]); q=(np.hypot(x/36.4,(z+4.5)/40.5)-w)*37+ridge
    o=np.where(y<hc[1],q,o); inn=ell((0,H(138),-4),(30.5,34,33.5))(p); inn=np.where(y<H(138),(np.hypot(x/30.6,(z+3.4)/34)-1)*31,inn)
    shell=np.maximum(o,-inn)
    split=np.minimum.reduce([np.abs(x-c) for c in (-15.5,-6,4.5,14)]); fringe=H(151.5)+np.where(split<1.1,9*(1-split/1.1),0)+.35*np.abs(np.sin(x*.9))
    lock=H(171)+.12*np.abs(z-14); back=H(179)+.13*ax+.5*np.sin(an*9)
    front=ss(0,7,z); side=ss(23.5,26,ax)*(1-ss(17,20,z)); line=(1-front)*back+front*((1-side)*fringe+side*lock)
    return np.maximum(shell,line-y)
def haircol(V,N):
    an=np.arctan2(V[:,0],V[:,2]+4.5); band=np.exp(-((V[:,1]-(H(121)+1.3*np.sin(an*22)))/2.6)**2)*ss(.15,.5,N[:,2]*.75+N[:,1]*.5)*ss(-.35,.3,np.sin(an*11+.6)); g=np.abs(np.sin(an*11))
    return HAIR*((.86+.18*ss(H(180),H(105),V[:,1]))*(.84+.2*g))[:,None]+band[:,None]*np.array([.24,.20,.19])
add('hair','hair','hair',mesh(hairf,(-41,H(184),-49),(41,H(95),40),.85,9500),haircol,wh)
lace=[];bows=[]
for s,n in ((1,'L'),(-1,'R')):
    c=np.array([s*43,H(117.6),-20.]); e=ell(c,(16,19.5,20))
    def bf(p,c=c,e=e,s=s):
        q=p-c;a=np.arctan2(q[...,1],q[...,2]);r=np.hypot(q[...,1],q[...,2]);return e(p)+.8*np.abs(np.sin(a*2.5+r*.12*s))
    add('bun'+n,'hair','hair',mesh(bf,c-24,c+24,1.0,1500),lambda V,N:HAIR*(.84+.22*ss(H(138),H(98),V[:,1]))[:,None],wh)
    c=np.array([s*33,H(119.5),-19.]);nn=np.array([s*.91,.41,0]);a=np.array([0,0,1.]);b=np.cross(nn,a)
    lace+=[ell(c+21.8*(np.cos(t)*a+np.sin(t)*b),(2.7,2.7,2.7)) for t in np.linspace(0,2*np.pi,26,endpoint=False)]
    k=np.array([s*41,H(141),-17.]); strips=[mesh(ell(k,(2.5,2.9,2.5)),k-4,k+4,.7,240)]
    for d,w0,w1 in (([s*18,-8,1],1.7,5),([s*3,-19,4],1.6,4.8)):
        d=np.array(d,float);u=d/np.linalg.norm(d);side=np.cross(u,[s*.25,0,1.]);side/=np.linalg.norm(side);nn=np.cross(side,u);Vv=[]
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
    path=np.array([[44,502,-26],[47,494,-29],[52,487,-34],[58.5,481,-39],[66,476.5,-44],[74,473.5,-49],[82,472,-54],[89,471.5,-58]])*[s,1,1]
    pts=[];[pts.extend([path[i]*(1-t)+path[i+1]*t for t in (0,.5)]) for i in range(7)]; fs=[ell(q+np.array([0,1.5*(-1)**i,1.2*(-1)**i]),(5.6-.1*i,5-.1*i,5.4-.1*i)) for i,q in enumerate(pts)]
    e1=np.array([s*97,471,-62.]);d=np.array([s*.8,.02,-.6]);tuft=cap(e1,e1+d*20,3.4,10.5)
    tf=lambda p,e1=e1,d=d,tuft=tuft:np.maximum(tuft(p)+.9*np.abs(np.sin(np.arctan2(p[...,1]-e1[1],((p-e1)@np.cross(d,[0,1,0])))*4)),((p-e1)@d)-25+2.5*np.abs(np.sin(p[...,1]*.7)))
    wb=lambda V,n=n,s=s:W(V,**{f'braid{n}1':1-ss(54,62,V[:,0]*s),f'braid{n}2':ss(54,62,V[:,0]*s)*(1-ss(74,82,V[:,0]*s)),f'braid{n}3':ss(74,82,V[:,0]*s)})
    lo=np.minimum([s*36,452,-92],[s*128,452,-92]);hi=np.maximum([s*36,512,-18],[s*128,512,-18])
    add('braid'+n,'hair','hair',mesh(lambda p,fs=fs,tf=tf:np.minimum(uni(fs,1)(p),tf(p)),lo,hi,1.05,2200),lambda V,N:HAIR*(.92+.16*N[:,1])[:,None],wb)
    add('tie'+n,'hair','metal',mesh(ell(e1-d*2,(5,5.4,5)),e1-8,e1+8,.9,200),GOLD,wb); add('gem'+n,'hair','metal',mesh(ell(e1-d*2+[s*1.5,0,4.2],(2.7,3.2,2)),e1-9,e1+9,.6,250),TEAL,wb)
    add('ring'+n,'earring','metal',mesh(uni([torus((s*28.4,H(171),-4),(0,0,1),2.2,.8),box((s*28.2,H(186.5),-4),(3.1,9.4,1),.6),cap((s*28.4,H(174),-4),(s*28.3,H(178),-4),.8)]),(s*28.3-5,H(198),-8),(s*28.3+5,H(166),0),.6,600),GOLD,wh)
add('lace','headwear','cloth',mesh(uni(lace,1.2),(-60,H(146),-48),(60,H(94),8),.95,3000),WHITE,wh)
# ------------------------------------------------------------------ body skin: neck, shoulders, arms, hands
def wbody(V):
    x,y=V[:,0],V[:,1];ax=np.abs(x);h=1-ss(352,378,y);c=ss(396,420,y);nk=ss(462,474,y)*(1-ss(16,24,ax));hd=ss(478,486,y);M=dict(hips=h,spine=(1-h)*(1-c))
    base=(1-h)*c*(1-nk); M['neck']=nk*(1-hd); M['head']=nk*hd; cl=ss(14,30,ax)*ss(424,444,y); ar=ss(27,46,ax); M['chest']=base*(1-np.maximum(cl,ar))
    for s,n in ((1,'L'),(-1,'R')): on=(x*s>0); f=ss(94,116,ax);hh=ss(172,184,ax); M['clav'+n]=base*on*cl*(1-ar); M['arm'+n]=base*on*ar*(1-f); M['fore'+n]=base*on*f*(1-hh); M['hand'+n]=base*on*hh
    r=W(V,**M); return r/(r.sum(1,keepdims=True)+1e-9)
ax_=[22,32,42,55,70,88,105,120,135,155,172,184];ar_=[12.6,13.9,13.9,13.0,12.3,11.5,10.8,10.9,10.5,8.8,6.9,6.2]
def armf(s):
    def f(p):
        a=p[...,0]*s;r=np.interp(a,ax_,ar_);yc=np.interp(a,[30,60,180],[446.4,447.6,446]);q=np.hypot(p[...,1]-yc,(p[...,2]+3)*1.06)-r;return np.maximum(q,np.maximum(20-a,a-186))
    return f
arms=[armf(1),armf(-1)]
torso_skin=[cap((0,452,-3),(0,488,-3),10.5,10.6),ell((0,447,-3),(30,14,12))]
add('skin','body','skin',mesh(lambda p:smin(uni(torso_skin,7)(p),np.minimum(arms[0](p),arms[1](p)),6),(-186,424,-22),(186,490,16),1.5,5200),SKIN,wbody)
for s,n in ((1,'L'),(-1,'R')):
    Q=lambda a,y,z:np.array([s*a,y,z],float); palm=[ell(Q(195,445.4,-3),(13.5,4.7,8.6)),ell(Q(186,445.6,-3),(9,5.4,6.8)),ell(Q(189,444.4,3.6),(8,4.6,5))]
    fg=[]
    for z,l0,l1,r in ((6.6,11.4,20.6,2.3),(1.9,13,24,2.35),(-2.8,12.2,22.2,2.3),(-7.2,9.6,17,2.0)):
        a=Q(203,445.2,z*.9-2.2);m=a+[s*l0,-.9,z*.14];e=a+[s*l1,-2.6,z*.2]; fg+=[cap(a,m,r+.15,r-.05),cap(m,e,r-.05,r-.75)]
    th=[cap(Q(187,444.6,5),Q(196,443.6,11),3.5,2.9),cap(Q(196,443.6,11),Q(204,443,13.6),2.85,2)]
    def wh2(V,n=n,s=s):
        a=V[:,0]*s; t=ss(6.2,8.4,V[:,2])*ss(186,192,a)*(1-ss(206,209,a)); f=ss(202,208,a)*(1-t); g=ss(213,219,a); return W(V,**{'hand'+n:(1-f)*(1-t),f'fing{n}1':f*(1-g),f'fing{n}2':f*g,'thumb'+n:t})
    lo=np.minimum([s*176,436,-14],[s*234,436,-14]);hi=np.maximum([s*176,454,19],[s*234,454,19])
    f=lambda p,palm=palm,fg=fg,th=th:smin(smin(uni(palm,4)(p),np.minimum.reduce([uni(fg[i:i+2],.8)(p) for i in range(0,8,2)]),.9),uni(th,1.5)(p),2.4)
    add('hand'+n,'body','skin',mesh(f,lo,hi,.6,2600),SKIN,wh2)
    coil=[Q(130+40*t/(8*2*np.pi)*1.0,446.2+15.4*np.cos(t),-3+15.4*np.sin(t)) for t in np.linspace(0,8*2*np.pi,8*20)]
    add('coil'+n,'wrist','metal',tube(coil,2.75,6),SILVER,'fore'+n); add('cuffband'+n,'wrist','metal',tube([Q(a,446,-3) for a in (171.6,172,177.4,177.8)],[8,12.2,12.2,8],28),GOLD,'fore'+n)
# ------------------------------------------------------------------ dress bodice
tp =[186,190,196,204,212,220,228,236,244,252,260,268,276,284,294,300]
tw =[12.2,12.8,13.2,16.5,21.5,25,28.5,33.5,37.4,38.8,36.4,32.6,29.4,28.2,28.6,29.6]
tf_=[7.6,8,8.6,10.6,13.4,19,27,33.4,37.2,38,36.2,34.6,33.8,33.8,33.9,34]
tb =[-15,-16.4,-18.5,-21.5,-24.5,-26.5,-27.4,-26.4,-24.2,-21.4,-18.4,-15,-12.6,-12.2,-13.4,-15.4]
def bod(u,v):
    y=186+u*(300-186);w,f,b=[np.interp(y,tp,q) for q in (tw,tf_,tb)];a=2*np.pi*v;sx,cz=np.sin(a),np.cos(a);zc=(f+b)/2;x=w*np.sign(sx)*abs(sx)**.92;z=zc+(f-zc)*np.sign(cz)*abs(cz)**.9 if cz>0 else zc-(zc-b)*abs(cz)**.9
    if cz>0:z+=9.4*np.exp(-((y-250)/(11 if y>250 else 15))**2)*np.exp(-((abs(x)-15.5)/11.5)**2)
    return x,float(H(y)),z
V,F=grid(42,56,bod,True);F,N=orient(V,F)
def wbod(V):
    y=V[:,1];ax=np.abs(V[:,0]);h=1-ss(352,378,y);c=ss(396,420,y);nk=ss(464,474,y);cl=.55*ss(20,32,ax)*ss(428,444,y);b=(1-h)*c*(1-nk);M=dict(hips=h,spine=(1-h)*(1-c),neck=nk,chest=b*(1-cl))
    for s,n in ((1,'L'),(-1,'R')):M['clav'+n]=b*cl*(V[:,0]*s>0)
    return W(V,**M)
def atlas(x,pyv,back):return np.stack([(np.asarray(x)/88+.5)*.5+(.5 if back else 0),(np.asarray(pyv)-180)/240],-1)
for back in (False,True):
    c=V[F].mean(1)[:,2]>np.interp(H(0)-V[F].mean(1)[:,1],tp,(np.array(tf_)+tb)/2); f=F[c!=back];u,i=np.unique(f,return_inverse=True);v=V[u]
    add('bodice'+('B' if back else 'F'),'top','dress',(v,i.reshape(-1,3),N[u]),(1,1,1),wbod,tex='dress',UV=atlas(-v[:,0] if back else v[:,0],665-v[:,1],back))
def surf(x,y,front):
    w,f,b=[np.interp(y,tp,q) for q in (tw,tf_,tb)];zc=(f+b)/2;k=max(0,1-min(1,abs(x)/w)**(2/.92))**.45;return zc+((f-zc) if front else -(zc-b))*k
hole=[(15.4,203),(17.4,208),(19.6,214),(22.4,221),(26,229),(31,236),(36,241)]
for s_ in (1,-1):
    pa=[(s_*x,float(H(y)),surf(x,y,True)+.5) for x,y in hole]+[(s_*38.4,float(H(244)),6)]+[(s_*x,float(H(y)),surf(x,y,False)-.5) for x,y in hole[::-1]]
    add('piping'+'LR'[s_<0],'top','cloth',tube(pa,1.15,6),GOLD*.86,wbod)
# skirt panels hug the hips at the waist, then fall free
fw=([294,306,318,330,345,360,375,390,402,412,418],[31.4,28.8,25.4,22.2,19.2,16.6,13.6,10,6.8,3.4,.8]);bw=([294,306,330,360,390,411],[31.4,29.8,29.2,28.8,28.2,27.8])
def panel(front):
    P=fw if front else bw;top,bot=296,P[0][-1];rows,cols=20,17;Vv=[];UV=[]
    for i in range(rows):
        y=top+(bot-top)*i/(rows-1);w=np.interp(y,*P)
        for j in range(cols):
            u=-1+2*j/(cols-1);x=u*w;hip=np.interp(y,[296,310,325,340,420],[30,34,39.5,43,43])
            if front:zf_=np.interp(y,[296,320,350,418],[34.6,35.2,35.2,34.4]);z=zf_-(zf_-9)*(1-np.sqrt(max(0,1-(x/(hip+1.6))**2)))
            else:zf_=np.interp(y,[296,310,322,336,350,365,411],[-15.2,-20,-27,-33.5,-37.6,-39.6,-40.4]);z=zf_+(-zf_+4)*(1-np.sqrt(max(0,1-(x/(hip+1.6))**2)))
            Vv.append((x,float(H(y)),z));UV.append(atlas(x if front else -x,y,not front))
    Vv=np.array(Vv);UV=np.array(UV);F=[]
    for i in range(rows-1):
        for j in range(cols-1):a=i*cols+j;F+=[[a,a+cols,a+1],[a+1,a+cols,a+cols+1]]
    F=np.array(F);N=normals(Vv,F)
    if (N[:,2].mean()>0)!=front:F=F[:,::-1];N=-N
    n=len(Vv);return (np.vstack([Vv,Vv-N*.9]),np.vstack([F,F[:,::-1]+n]),np.vstack([N,-N])),np.vstack([UV,UV])
for front in (True,False):
    m,uvp=panel(front);b='skirtF' if front else 'skirtB'
    add(b,'top','dress',m,(1,1,1),lambda V,b=b:(lambda h,l:W(V,**{'hips':h,b+'1':(1-h)*(1-l),b+'2':(1-h)*l}))(ss(338,362,V[:,1]),1-ss(290,314,V[:,1])),tex='dress',UV=uvp)
# ------------------------------------------------------------------ hips and legs: one continuous skin
hips=[ell((0,340,6),(36,30,25)),ell((0,324,-6),(39.4,25,24))]
legs=lambda s:[ell((s*24,322,-1),(22.5,26,24.5)),cap((s*25,320,0),(s*30,270,2),24.4,22),cap((s*30,270,2),(s*37,180,0),22,15.8),cap((s*37,180,-1),(s*40.6,130,-6),15.6,15.8),cap((s*40.6,130,-6),(s*45,48,-7.5),15.6,10.2),cap((s*45,48,-7.5),(s*45.6,28,-7),10.2,9.6)]
def wleg(V):
    x,y=V[:,0],V[:,1];M={'hips':ss(300,342,y)*(1-.0)}
    rest=1-M['hips']
    for s,n in ((1,'L'),(-1,'R')):
        on=ss(-3,3,x*s);k=ss(164,194,y);f=1-ss(34,48,y);M['leg'+n]=rest*on*k;M['shin'+n]=rest*on*(1-k)*(1-f);M['foot'+n]=rest*on*(1-k)*f
    return W(V,**M)
lf=lambda p:smin(uni(hips,14)(p),np.minimum(uni(legs(1),8)(p),uni(legs(-1),8)(p)),9)
add('legs','body','skin',mesh(lf,(-68,24,-36),(68,372,38),1.55,6500),SKIN,wleg)
def shortsf(p):
    ax=np.abs(p[...,0]);cut=H(338)+4*np.cos(np.arctan2(p[...,2],ax-24)*2)-ss(16,3,ax)*26;return np.maximum(lf(p)-.9,np.maximum(cut-p[...,1],p[...,1]-362))
add('shorts','bottom','cloth',mesh(shortsf,(-60,H(372),-36),(60,366,38),1.2,1800),BLACK,wleg)
for s,n in ((1,'L'),(-1,'R')): add('sock'+n,'shoes','cloth',mesh(uni([cap((s*45.4,50,-7),(s*45.5,24,-6),10.6,9.8),cap((s*45.5,30,-4),(s*45.6,15,24),9.4,8.4)],6),(s*45.5-14,8,-22),(s*45.5+14,60,38),1.2,600),WHITE,'foot'+n)
add('garter','leg','metal',tube([(-31+0*t,y,1) for t,y in ((0,H(402.5)),(0,H(402)),(0,H(388.5)),(0,H(388)))],[20,25.4,25.4,20],36),GOLD,'legR')
# sheer trousers: a balloon hung from the hip at the sides, open in a V front and back
oy=[395,410,434,448,462,476,490,504,518,532,546,560,574,586,594,600];oo=[51.5,55,59.5,63.5,67,71,75.5,79.8,84.4,88.4,92,93.6,89.6,79,69,63];oi=[8,7,6.6,6,5.2,4.6,3.6,3.2,2.8,2.4,1.8,2.4,7.6,17,25,30]
ozf=[24,24.6,25,25,25,25,24.4,23,19.4,17.4,16,15.4,14.4,14,12,10];ozb=[-24,-24,-23.6,-23.8,-26,-29,-32,-36,-40,-44,-47.6,-49,-45.6,-37,-29,-24]
cut=lambda a:np.interp(np.abs(np.sin(a)),[0,.16,.5,.86,1],[501,493,452,412,396])
for s,n in ((1,'L'),(-1,'R')):
    def pan(u,v,s=s):
        a=2*np.pi*v;t0=cut(a);y=t0+(600-t0)*u;o,i,f,b=[np.interp(y,oy,q) for q in (oo,oi,ozf,ozb)];c=(o+i)/2;r=(o-i)/2;zc=(f+b)/2;fold=1+.012*np.sin(a*14)*ss(470,560,y)
        return s*(c+r*np.sin(a)*fold),float(H(y)),zc+(f-b)/2*np.cos(a)*fold
    V,F=grid(34,48,pan,True);F,N=orient(V,F);yy=665-V[:,1];leg=np.interp(yy,[395,490,540,600],[21,17,16,11]);rr=np.interp(yy,oy,(np.array(oo)-oi)/2)
    wl=lambda V,n=n:(lambda k,f:W(V,**{'leg'+n:k,'shin'+n:(1-k)*(1-f),'foot'+n:(1-k)*f}))(ss(150,206,V[:,1]),(1-ss(56,80,V[:,1]))*.35)
    p=add('trousers'+n,'bottom','sheer',(V,F,N),(1,1,1),wl);p['C']=np.stack([np.clip(np.sqrt(np.maximum(0,1-(leg/rr)**2)),0,.97)]*3,-1)
    add('hem'+n,'bottom','cloth',tube([np.array(pan(0,v)) for v in np.linspace(0,1,72,endpoint=False)],1.5,6,True),BLACK,wl)
    fur=[ell((s*(45.4)+14*np.cos(t),H(607)+(-1)**k*1.2,-8+13*np.sin(t)),(5,6.6,5)) for k,t in enumerate(np.linspace(0,2*np.pi,16,endpoint=False))]
    add('fur'+n,'shoes','cloth',mesh(uni(fur,2),(s*45.4-22,H(617),-30),(s*45.4+22,H(597),14),1.1,1100),WHITE,wl)
    k=np.array([s*49,H(585.5),15.5]);loop=lambda q:[k+[np.sin(t)*12.6*1,np.sin(2*t)*5.2,2.4+np.cos(t)*.6-abs(np.sin(t))*2.4] for t in np.linspace(0,2*np.pi,48,endpoint=False)]
    add('silver'+n,'bottom','metal',fuse([tube(loop(0),1.5,6,True),mesh(ell(k+[0,0,3],(2.8,3.2,2.4)),k-6,k+7,.8,200)]),SILVER,wl)
    # shoes: heel at z=-22, toe at z=52
    zz=[-24,-23,-14,-4,6,18,30,42,49,52.5];sw=[.5,8.8,11,11.6,12,13.2,13.6,12,8,2];st=[640,634,631,634,639,643,646,649,652,655]
    def shoe(u,v,s=s):
        z=np.interp(u,np.linspace(0,1,10),zz);w=np.interp(z,zz,sw);t=float(H(np.interp(z,zz,st)));t=t if w>6 or z>0 else 16+(t-16)*w/8.8;a=np.pi*2*v;return s*45.6+w*np.cos(a),(max(np.sin(a),0)**.8)*(t-10)+10.0-(1.2 if np.sin(a)<0 else 0),z
    V,F=grid(20,20,shoe,True);F,N=orient(V,F);add('shoe'+n,'shoes','cloth',(V,F,N),BLACK,'foot'+n)
    def sole(u,v,s=s):
        z=np.interp(u,np.linspace(0,1,10),zz);w=np.interp(z,zz,sw)+.9;a=2*np.pi*v;c,q=np.cos(a),np.sin(a);lo=0 if (z<-3 or z>16) else 4.4;return s*45.6+w*np.sign(c)*abs(c)**.4,(10.4 if q>0 else lo),z
    V,F=grid(36,20,sole,True);F,N=orient(V,F);add('sole'+n,'shoes','cloth',(V,F,N),GOLD,'foot'+n)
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
    e=[(np.interp(y,*fw)-1.1,y) for y in np.linspace(297,416,30)];L([(-x,y) for x,y in e]+e[::-1],0,2.3);e=[(np.interp(y,*bw)-1.2,y) for y in np.linspace(297,409.6,20)];L([(-x,y) for x,y in e]+e[::-1],1,2.3)
    b=io.BytesIO();im.resize((W0*2*6,H0*6),Image.LANCZOS).save(b,'PNG');return b.getvalue()
IMAGES={'face':face.pic(),'dress':dress_tex()}
if __name__=='__main__':
    try: from motion import clips; C=clips(B)
    except ImportError: C={}
    glb.write(sys.argv[1],PARTS,B,C,IMAGES); print(len(PARTS),'parts',sum(len(p['F']) for p in PARTS),'tris',list(C))
