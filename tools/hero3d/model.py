import numpy as np, sys, io
from sdf import *; import face, glb
rng=np.random.default_rng(3)
def col(h): return np.array([int(h[i:i+2],16)/255 for i in (1,3,5)])
SKIN,HAIR,WHITE,GOLD,SILVER,NAVY,BLACK,TEAL=map(col,['#ffe3d3','#54403a','#fbf8f4','#c08a4f','#c9d2de','#22384a','#2b2430','#39a7b8'])
BONES={'root':(None,(0,0,0)),'hips':('root',(0,150,0)),'spine':('hips',(0,176,0)),'chest':('spine',(0,205,0)),'neck':('chest',(0,248,0)),'head':('neck',(0,262,0)),
 'skirtF':('hips',(0,174,16)),'skirtB':('hips',(0,174,-16))}
for s,n in ((1,'L'),(-1,'R')):
    BONES.update({f'arm{n}':('chest',(s*36,235,0)),f'fore{n}':(f'arm{n}',(s*76,235,0)),f'hand{n}':(f'fore{n}',(s*116,235,0)),f'leg{n}':('hips',(s*19,148,0)),f'shin{n}':(f'leg{n}',(s*21,88,0)),f'foot{n}':(f'shin{n}',(s*21,30,0)),
     f'braid{n}1':('head',(s*66,318,-22)),f'braid{n}2':(f'braid{n}1',(s*92,268,-20))})
BN=list(BONES); PARTS=[]
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def W(V,**w):
    M=np.zeros((len(V),len(BN)))
    for k,v in w.items(): M[:,BN.index(k)]=v
    return M
def add(name,slot,mat,m,c,w,**k):
    V,F,N=m; C=np.broadcast_to(c,(len(V),3)).copy() if not callable(c) else c(V,N)
    PARTS.append(dict(name=name,slot=slot,mat=mat,V=V,F=F,N=N,C=C,W=w(V) if callable(w) else W(V,**{w:1}),**k))
def fuse(ms):
    V=[];F=[];N=[];n=0
    for v,f,m in ms: V.append(v);F.append(f+n);N.append(m);n+=len(v)
    return np.vstack(V),np.vstack(F),np.vstack(N)
def ring(c,n,R,r,seg=24,tube=7):
    n=np.array(n,float);n/=np.linalg.norm(n);a=np.cross(n,[0,1,0] if abs(n[1])<.9 else [1,0,0]);a/=np.linalg.norm(a);b=np.cross(n,a);V=[]
    for i in range(seg):
        t=2*np.pi*i/seg;d=np.cos(t)*a+np.sin(t)*b
        for j in range(tube): u=2*np.pi*j/tube; V.append(np.array(c)+d*(R+r*np.cos(u))+n*r*np.sin(u))
    V=np.array(V);F=[]
    for i in range(seg):
        for j in range(tube):
            p=i*tube+j;q=i*tube+(j+1)%tube;r1=((i+1)%seg)*tube+j;s1=((i+1)%seg)*tube+(j+1)%tube;F+=[[p,q,r1],[q,s1,r1]]
    F=np.array(F);N=normals(V,F);cen=np.repeat([np.array(c)+R*(np.cos(2*np.pi*i/seg)*a+np.sin(2*np.pi*i/seg)*b) for i in range(seg)],tube,0)
    if ((V-cen)*N).sum()<0: F=F[:,::-1];N=-N
    return V,F,N
# ---------------------------------------------------------------- head
skull=uni([ell((0,336,-3),(62,62,60)),ell((0,306,10),(46,41,44)),ell((0,282,17),(22,17,24))],22)
ears=uni([ell((s*61,312,-3),(6,12,8)) for s in (1,-1)])
headf=lambda p:smin(skull(p),ears(p),5)
def wh(V): return W(V,head=1)
add('head','head','face',mesh(headf,(-74,254,-70),(74,404,70),2.0,4200),SKIN,wh,tex='face'); PARTS[-1]['UV']=face.uv(PARTS[-1]['V']); PARTS[-1]['C'][PARTS[-1]['N'][:,2]<.12]=SKIN
bk=PARTS[-1]['N'][:,2]<.15; PARTS[-1]['UV'][bk]=0.001
# ---------------------------------------------------------------- hair
def strands(p,k,a): return a*np.abs(np.sin(np.arctan2(p[...,0],p[...,2])*k+p[...,1]*.012))
outer=ell((0,338,-4),(74,73,73)); inner=ell((0,334,-5),(64,64,62))
def hairf(p):
    x,y,z=p[...,0],p[...,1],p[...,2]; ax=np.abs(x)
    o=outer(p)+strands(p,13,2.2)-.8
    # below the ears the shell hangs straight instead of following the skull inwards
    hang=np.hypot(x/72,(z+4)/70); o2=(hang-1)*66+strands(p,13,1.8); o=np.where(y<338,np.minimum(o,np.maximum(o2,y-338)),o)
    shell=np.maximum(o,-inner(p)*1.0-0.5)
    shell=np.where(y<330,np.maximum(shell,-((np.hypot(x/62.5,(z+4)/60.5)-1)*58)),shell)
    # cut line: blunt fringe on the brow, long locks in front of the ears, bob at the back
    notch=np.minimum.reduce([np.abs(x-c) for c in (-31,-17,-3,12,27)])
    fringe=346+np.where(notch<3.4,8*(1-notch/3.4),0)
    lock=284+.3*np.abs(z-16)
    back=284+3*np.sin(np.arctan2(x,-z)*9)
    front=ss(6,16,z); side=ss(41,46,ax)*(1-ss(24,30,z))
    line=(1-front)*back+front*((1-side)*fringe+side*lock)
    return np.maximum(shell,line-y)
def haircol(V,N):
    band=np.exp(-((V[:,1]-(376+3*np.sin(np.arctan2(V[:,0],V[:,2]+4)*13)))/5.5)**2)*ss(.1,.5,N[:,2]*.7+N[:,1]*.6); shade=.86+.2*ss(280,400,V[:,1]); g=np.abs(np.sin(np.arctan2(V[:,0],V[:,2])*13+V[:,1]*.012)); return HAIR*(shade*(.80+.30*g))[:,None]+band[:,None]*np.array([.30,.25,.25])
add('hair','hair','hair',mesh(hairf,(-84,274,-86),(84,416,84),1.6,12000),haircol,wh)
def bun(s):
    c=np.array([s*61,389,-16.]); e=ell(c,(31,31,31))
    def f(p):
        q=(p-c); a=np.arctan2(q[...,1],q[...,2]); r=np.linalg.norm(q,axis=-1); return e(p)+.9*np.abs(np.sin(a*4+r*.09*s+q[...,0]*.05))
    return mesh(f,c-36,c+36,1.4,3400)
buns=[bun(1),bun(-1)]; add('buns','hair','hair',fuse(buns),lambda V,N:HAIR*(.88+.24*ss(360,418,V[:,1]))[:,None],wh)
bead=[]
for s in (1,-1):
    c=np.array([s*50,379,-13.]); n=np.array([s*.83,.52,-.12]); n/=np.linalg.norm(n); a=np.cross(n,[0,0,1]);a/=np.linalg.norm(a);b=np.cross(n,a)
    bead+=[ell(c+26.5*(np.cos(t)*a+np.sin(t)*b),(5.4,5.4,5.4)) for t in np.linspace(0,2*np.pi,20,endpoint=False)]
add('lace','headwear','cloth',mesh(uni(bead,3),(-92,340,-60),(92,424,36),1.7,3600),WHITE,wh)
bow=[]
for s in (1,-1):
    k=np.array([s*68,353,14.]); bow+=[ell(k,(5,5,5)),cap(k,k+[s*17,-5,1],3,6.5),cap(k,k+[s*13,-19,2],3,6),cap(k,k+[s*1,-24,3],2.6,6)]
def bowf(p): return uni(bow,2)(p)
add('bows','headwear','cloth',mesh(bowf,(-100,318,-2),(100,366,30),1.6,1600),WHITE,wh)
bz=[];tie=[];gem=[]
for s,n in ((1,'L'),(-1,'R')):
    path=[np.array([s*x,y,z]) for x,y,z in [(66,316,-24),(74,304,-26),(82,292,-26),(88,279,-25),(92,266,-23),(94,253,-20),(94,241,-17)]]
    fs=[ell(q,(10.5-.5*i,8.6-.3*i,10-.5*i)) for i,q in enumerate(path)]; e=path[-1]
    tuft=cap(e+[0,-9,1],e+[s*1,-26,4],5,11); tf=lambda p,t=tuft,e=e:np.maximum(t(p)+1.4*np.abs(np.sin(np.arctan2(p[...,0]-e[0],p[...,2]-e[2])*5)),(e[1]-29+3*np.abs(np.sin(p[...,0]*.5)))-p[...,1])
    f=lambda p,fs=fs,tf=tf:np.minimum(uni(fs,2.5)(p),tf(p))
    lo=np.array([min(s*50,s*112),205,-42]);hi=np.array([max(s*50,s*112),332,2])
    add('braid'+n,'hair','hair',mesh(f,lo,hi,1.7,1900),lambda V,N:HAIR*(.9+.16*N[:,1])[:,None],lambda V,n=n:W(V,**{f'braid{n}1':ss(262,276,V[:,1]),f'braid{n}2':1-ss(262,276,V[:,1])}))
    tie.append((ring(e+[0,-7,0],(0,1,0),6,3.2),f'braid{n}2')); 
    add('tie'+n,'hair','metal',ring(e+[0,-7,1],(0,1,0),5.4,3.4),GOLD,f'braid{n}2'); add('gem'+n,'hair','metal',mesh(ell(e+[0,-7,9],(3.4,3.4,2.4)),e-[6,14,-3],e+[6,0,14],.9),TEAL,f'braid{n}2')
    add('earring'+n,'face2','metal',mesh(uni([box((s*63,281,6),(4.2,11,1.8),1.2),ell((s*63,297,5),(3.4,3.4,2.4))]),(s*63-8,266,0),(s*63+8,304,12),1.0,300),GOLD,wh)
# ---------------------------------------------------------------- body
def wtorso(V):
    y=V[:,1]; a=ss(160,180,y);b=ss(192,212,y);c=ss(244,254,y); return W(V,hips=1-a,spine=a*(1-b),chest=b*(1-c),neck=c)
add('neck','body','skin',mesh(uni([cap((0,232,-2),(0,276,2),13.5,12.5),ell((0,229,1),(30,12,11))],12),(-44,206,-26),(44,284,26),2,700),SKIN,wtorso)
SY=np.array([417,370,330,294,266,240,205,186.]); MY=np.array([96,128,156,182,198,214,243,258.]); GAIN=1.12
sheet_y=lambda y:np.interp(y,MY,SY)
def atlas(p,back):
    """Pattern coordinates → the drawn dress sheet: front on the left half, back on the right."""
    c=1049.5 if back else 231.5; return np.stack([((p[:,0]-c)/84+.5)*.5+(.5 if back else 0),(p[:,1]-180)/244],-1)
def dressuv(V,back):
    u=(1049.5-V[:,0]/GAIN) if False else ((1049.5-V[:,0]/GAIN) if back else (231.5+V[:,0]/GAIN)); return np.stack([u,sheet_y(V[:,1])],-1)
rings=[(158,0,33,24,-23,.95),(168,0,32,24,-22,.95),(180,0,30.5,23,-20,.95),(192,0,32,25,-20,.95),(204,0,36,28,-21,.92),(214,0,38,28.5,-22,.9),(224,0,36,26,-21,.88),(234,0,30,21,-19,.88),(242,0,22,17,-16,.92),(248,0,16,14.5,-14.5,1),(258,0,14.8,15,-13.5,1)]
V,F,N=loft(rings,64,False); D=dict(V=V,F=F,N=N)
def split(V,F,N):
    out=[]
    c=V[F].mean(1)[:,2]>1.5
    for back,sel in ((False,c),(True,~c)):
        f=F[sel]; u,i=np.unique(f,return_inverse=True); out.append((back,(V[u],i.reshape(-1,3),N[u])))
    return out
for back,m in split(V,F,N):
    uvp=dressuv(m[0],back); half=np.interp(uvp[:,1],[186,205,224,240,254,266,280,294,310,330],[13,20,24,33,37,31,26,26,29,30]); cx=1049.5 if back else 231.5; uvp[:,0]=cx+np.clip(uvp[:,0]-cx,-half,half)
    add('dress'+('B' if back else 'F'),'top','dress',m,(1,1,1),wtorso,tex='dress',UV=atlas(uvp,back))
def panel(front):
    ys=np.linspace(172,98 if front else 104,16); V=[];UV=[]
    for y in ys:
        t=(172-y)/(172-98); py=np.interp(y,[98,172],[415,306] if front else [409,306])
        hw=np.interp(py,[306,330,360,385,400,416],[29,24,17.5,12,8,.8]) if front else np.interp(py,[306,330,409],[29,28,27.5])
        for u in np.linspace(-1,1,17):
            x=u*hw*GAIN; z=(23.5+16*t**.8)*(1-.32*(x/38)**2)+1.5 if front else -((22.5+17*t**.8)*(1-.32*(x/38)**2)+1.5)
            V.append((x,y,z)); UV.append(((231.5+u*(hw-1.2)) if front else (1049.5-u*(hw-1.2)),py))
    V=np.array(V);n=17;F=[]
    for i in range(15):
        for j in range(16): a=i*n+j; F+=[[a,a+n,a+1],[a+1,a+n,a+n+1]]
    F=np.array(F);N=normals(V,F)
    if (N[:,2].mean()>0)!=front: F=F[:,::-1];N=-N
    V2=V-N*1.6; return np.vstack([V,V2]),np.vstack([F,F[:,::-1]+len(V)]),np.vstack([N,-N]),atlas(np.vstack([UV,UV]),not front)
for front in (True,False):
    v,f,n,uvp=panel(front); b='skirtF' if front else 'skirtB'
    add(b,'top','dress',(v,f,n),(1,1,1),lambda V,b=b:W(V,**{b:1-ss(160,172,V[:,1]),'hips':ss(160,172,V[:,1])}),tex='dress',UV=uvp)
add('shorts','bottom','cloth',loft([(136,0,31,21,-22,.95),(146,0,34,23,-24,.95),(158,0,33.4,23,-23.5,.95),(170,0,32,22.5,-22,.95),(176,0,30,21,-19,.95)],48),BLACK,'hips')
for s,n in ((1,'L'),(-1,'R')):
    def wleg(V,n=n,s=s):
        y=V[:,1]; h=ss(138,156,y); k=ss(80,98,y); f=1-ss(26,36,y); return W(V,hips=h,**{f'leg{n}':(1-h)*k,f'shin{n}':(1-k)*(1-f),f'foot{n}':f})
    x=s*21
    pf=lambda p,x=x:(lambda q:uni([ell((x,132,0),(17.5,30,19)),ell((x*1.06,92,-1),(23,40,23)),ell((x*1.1,66,-2),(27.5,26,27))],16)(p)+1.1*np.abs(np.sin(np.arctan2(p[...,0]-x,p[...,2])*5))*ss(120,70,p[...,1]))(0)
    pants=lambda p,pf=pf:np.maximum(pf(p),43-p[...,1])
    add('pants'+n,'bottom','cloth',mesh(pants,(x-34,40,-34),(x+34,160,34),1.6,2200),(1,1,1),wleg,tex='pants')
    v=PARTS[-1]; f=v['N'][:,2]>-.05; v['UV']=np.stack([(v['V'][:,0]*s-x*s+36)/72*.5+np.where(f,0,.5),(164-v['V'][:,1])/128],-1)
    fur=[ell((x+10.5*np.cos(t),39,10.5*np.sin(t)),(6,5.5,6)) for t in np.linspace(0,2*np.pi,10,endpoint=False)]
    add('cuff'+n,'shoes','cloth',mesh(uni(fur,3),(x-20,30,-20),(x+20,48,20),1.6,900),WHITE,wleg)
    add('leg'+n,'body','skin',mesh(cap((x,44,0),(x,14,0),8.6,8),(x-12,8,-12),(x+12,52,12),2,700),SKIN,wleg)
    shoe=uni([ell((x,12,15),(12.5,10.5,17)),ell((x,13,-5),(11,11.5,12))],9); 
    def shoef(p,shoe=shoe,x=x): return np.maximum(np.maximum(shoe(p),6-p[...,1]),-np.maximum(ell((x,24,5),(8.4,10,13))(p),0-0*p[...,0]) if False else np.maximum(shoe(p),6-p[...,1]))
    add('shoe'+n,'shoes','cloth',mesh(shoef,(x-16,3,-20),(x+16,28,36),1.5,800),BLACK,wleg)
    sole=lambda p,shoe=shoe,x=x:np.maximum(np.maximum(shoe(p*[1,0,1]+[0,12,0])-1.2,p[...,1]-7),0.6-p[...,1])
    add('sole'+n,'shoes','cloth',mesh(sole,(x-18,-2,-22),(x+18,10,38),1.4,500),GOLD,wleg)
    add('strap'+n,'shoes','cloth',ring((x,23,2),(0,1,.25),9.2,2),BLACK,wleg)
    b=[torus((x*1.08+u*5.6,56,26.5),(.12*u,.1,1),4.6,1.7) for u in (1,-1)]+[ell((x*1.08,56,28),(2.6,2.6,2.6))]
    add('knot'+n,'bottom','metal',mesh(uni(b,1),(x*1.08-15,47,20),(x*1.08+15,65,34),1.0,700),SILVER,wleg)
    # arms lie along X; the elbow bends at x=76
    def warm(V,n=n,s=s):
        a=V[:,0]*s; c=1-ss(28,42,a); f=ss(68,84,a); h=ss(110,120,a); return W(V,chest=c,**{f'arm{n}':(1-c)*(1-f),f'fore{n}':f*(1-h),f'hand{n}':h})
    P=lambda a,y=235,z=0:(s*a,y,z)
    add('arm'+n,'body','skin',mesh(uni([ell(P(34,233),(13,12.5,12)),cap(P(34),P(76),11,9.2),cap(P(76),P(116),9.4,7.2)],5),(min(s*18,s*122),218,-16),(max(s*18,s*122),252,16),1.7,900),SKIN,warm)
    hand=[ell(P(128),(12,9,10.5)),cap(P(134,236,-4),P(143,235,-4),4.6,4),cap(P(134,236,2),P(144,235,2),4.6,4),cap(P(122,236,8),P(131,238,14),4.4,3.6)]
    add('hand'+n,'body','skin',mesh(uni(hand,4),(min(s*112,s*152),222,-16),(max(s*112,s*152),250,22),1.3,800),SKIN,f'hand{n}')
    add('bangles'+n,'wrist','metal',fuse([ring(P(a),(1,0,0),12.6,2.9) for a in (90,95.6,101.2,106.8)]),SILVER,f'fore{n}')
    add('band'+n,'wrist','metal',ring(P(112.6),(1,0,0),10.4,3.1),GOLD,f'fore{n}')
# ---------------------------------------------------------------- drawn cloth
from PIL import Image,ImageDraw,ImageFilter
def dress_tex():
    k=9; W0,H0=84,244; im=Image.new('RGB',(W0*2*k,H0*k),'#fdfbf8'); gold='#c4935a'; dark='#8d6238'
    def pt(x,y,back=0): return ((x+42+back*84)*k,(y-180)*k)
    # soft folds: shade first, blurred, so the cloth is not a flat white
    sh=Image.new('L',im.size,0); d=ImageDraw.Draw(sh)
    for b in (0,1):
        for x0,y0,x1,y1,w,a in [(-24,262,-4,270,5,70),(24,262,4,270,5,70),(-20,300,-9,360,4,60),(18,300,9,350,4,55),(-3,318,1,400,3,45),(-26,288,-16,300,5,75),(26,288,16,300,5,75),(-12,296,14,292,3,45)]: d.line([pt(x0,y0,b),pt(x1,y1,b)],fill=a,width=w*k)
    sh=sh.filter(ImageFilter.GaussianBlur(2.6*k)); im=Image.composite(Image.new('RGB',im.size,'#b9b3cf'),im,sh); d=ImageDraw.Draw(im)
    L=lambda pts,b=0,w=2.4,c=gold:d.line([pt(x,y,b) for x,y in pts],fill=c,width=int(w*k),joint='curve')
    for b in (0,1):
        L([(-14,187),(14,187)],b,3); L([(-15,203),(15,203)],b,1.8)                                     # collar
        for s in (1,-1): L([(s*17,203),(s*23,216),(s*27,232),(s*36,246)],b,2.6); L([(s*31,300),(s*25,300)],b,2.4)   # armholes
    hem=[(27,306),(22,330),(15.6,360),(10,385),(6,400),(0,411)]; L([(-x,y) for x,y in hem]+hem[::-1],0,3.2); L([(-26.4,306),(-25.4,330),(-24.6,406),(24.6,406),(25.4,330),(26.4,306)],1,3.2)
    L([(0,188),(0,212),(12,224),(26,236)],0,2.4,'#a87842')                                                       # slanted opening
    for x,y in [(0,195),(0,209),(12,224)]:                                                           # frog buttons
        for s in (1,-1): d.ellipse([pt(x+s*5-3,y-2.2),pt(x+s*5+3,y+2.2)],outline=dark,width=int(1.6*k))
        d.ellipse([pt(x-2.2,y-2.2),pt(x+2.2,y+2.2)],fill=gold,outline=dark,width=int(.6*k))
    b=io.BytesIO(); im.resize((W0*2*5,H0*5),Image.LANCZOS).save(b,'PNG'); return b.getvalue()
def pants_tex():
    k=8; im=Image.new('RGB',(144*k,128*k),'#22384a'); d=ImageDraw.Draw(im)
    P=lambda pts:[((x+36)*k,(164-y)*k) for x,y in pts]
    # x>0 is the outer side; the stocking shows through a tall opening down the front
    shape=[(-3,136),(9,104),(11.5,76),(9,50),(8,40),(-9,40),(-11,58),(-11,84),(-7,112)]
    d.polygon(P(shape),fill='#5d4a47'); d.line(P(shape+shape[:2]),fill='#d2a066',width=int(2.6*k),joint='curve'); d.line(P([(1.5,122),(1.2,84),(0,46)]),fill='#6e5a55',width=int(4*k))
    b=io.BytesIO(); im.resize((576,512),Image.LANCZOS).save(b,'PNG'); return b.getvalue()
IMAGES={'pants':pants_tex(),'face':face.pic(),'dress':dress_tex()}
if __name__=='__main__':
    from motion import clips
    glb.write(sys.argv[1],PARTS,BONES,clips(BONES),IMAGES)
    print(len(PARTS),'parts',sum(len(p['F']) for p in PARTS),'tris')
