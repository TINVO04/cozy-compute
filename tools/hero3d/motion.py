"""Motion the way pixelfx does it: a pose says where hands and feet are; fixed-length bones work out the rest.
Model space in sheet pixels: x = her left, y up, z forward. Angles in degrees."""
import numpy as np
D=np.pi/180;unit=lambda v:np.asarray(v,float)/(np.linalg.norm(v)+1e-9);v3=lambda *a:np.array(a,float)
def rx(a):c,s=np.cos(a*D),np.sin(a*D);return np.array([[1,0,0],[0,c,-s],[0,s,c]])
def ry(a):c,s=np.cos(a*D),np.sin(a*D);return np.array([[c,0,s],[0,1,0],[-s,0,c]])
def rz(a):c,s=np.cos(a*D),np.sin(a*D);return np.array([[c,-s,0],[s,c,0],[0,0,1]])
E=lambda p=0,y=0,r=0:ry(y)@rx(p)@rz(r)
def frame(d,p):x=unit(d);y=unit(np.asarray(p,float)-x*(x@np.asarray(p,float)));return np.stack([x,y,np.cross(x,y)],1)
def aim(a,b):
    a,b=unit(a),unit(b);v=np.cross(a,b);c=a@b;K=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);return np.eye(3)+K+K@K/(1+c+1e-9)
def quat(M):
    t=np.trace(M)
    if t>0:s=2*np.sqrt(t+1);q=[(M[2,1]-M[1,2])/s,(M[0,2]-M[2,0])/s,(M[1,0]-M[0,1])/s,s/4]
    else:
        i=int(np.argmax(np.diag(M)));j,k=(i+1)%3,(i+2)%3;s=2*np.sqrt(max(1e-9,1+M[i,i]-M[j,j]-M[k,k]));q=[0]*4;q[i]=s/4;q[3]=(M[k,j]-M[j,k])/s;q[j]=(M[j,i]+M[i,j])/s;q[k]=(M[k,i]+M[i,k])/s
    return unit(q)
def half(R):
    """The same turn, half as far: what the flesh around a joint does."""
    q=quat(R);q=-q if q[3]<0 else q;q=unit(q+np.array([0,0,0,1.]));x,y,z,w=q
    return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(min(1,max(0,(x-a)/(b-a))))
S=lambda t:np.sin(2*np.pi*t);C=lambda t:np.cos(2*np.pi*t);SD=(('L',1),('R',-1))
BASE=dict(hip=(0,-3,0),hipR=(0,0,0),spine=(0,0,0),chest=(0,0,0),look=(0,0,0),footL=(36,40,-6),footR=(-36,40,-2),toeL=0,toeR=0,outL=10,outR=10,handL=(66,318,10),handR=(-66,318,10),poleL=(.25,0,-1),poleR=(-.25,0,-1),curlL=16,curlR=16,wristL=0,wristR=0,braid=(0,0,0),skirt=0)
def solve(B,q):
    q={**BASE,**q};P={k:np.array(v[1],float) for k,v in B.items()};L={};WR={};WP={}
    def put(b,R):   # R: local turn
        par=B[b][0];Rp,pp=(WR[par],WP[par]) if par else (np.eye(3),np.zeros(3));WP[b]=pp+Rp@(P[b]-(P[par] if par else 0));L[b]=R;WR[b]=Rp@R
    put('root',np.eye(3));put('hips',E(*q['hipR']));WP['hips']=P['hips']+np.array(q['hip'],float)
    put('spine',E(*q['spine']));put('chest',E(*q['chest']));put('neck',E(q['chest'][0]*-.3));put('head',WR['neck'].T@E(*q['look']))
    for n,s in SD:
        tgt=np.array(q['hand'+n],float);par='chest';sh=WP['chest']+WR['chest']@(P['arm'+n]-P['chest']);up=np.clip((tgt[1]-sh[1]+30)/150,0,1);fw=np.clip((tgt[2]-sh[2])/140,-1,1)
        put('clav'+n,rz(s*22*up)@ry(-s*12*fw))
        a=WP['clav'+n]+WR['clav'+n]@(P['arm'+n]-P['clav'+n]);u0,f0=P['fore'+n]-P['arm'+n],P['hand'+n]-P['fore'+n];l1,l2=np.linalg.norm(u0),np.linalg.norm(f0)
        # elbows hang down and back; overhead they open outward
        pole=v3(*q['pole'+n])*(1-up)+v3(s*.9,-.3,-.35)*up+v3(0,-.55,0)*max(0,fw)*(1-up)
        el,en,d1,p1=ik(a,tgt,l1,l2,pole);n1=np.cross(d1,p1);d2=unit(en-el);p2=np.cross(n1,d2);R1=frame(d1,p1)@frame(u0,(0,0,-1)).T;R2=frame(d2,p2)@frame(f0,(0,0,-1)).T
        put('arm'+n,WR['clav'+n].T@R1);put('fore'+n,WR['arm'+n].T@R2);put('hand'+n,rz(-s*q['wrist'+n]));L['delt'+n],L['elb'+n],L['wri'+n]=half(L['arm'+n]),half(L['fore'+n]),half(L['hand'+n]);c=q['curl'+n];put(f'fing{n}1',rz(-s*c));put(f'fing{n}2',rz(-s*c*1.15));put('thumb'+n,rz(-s*c*.35)@ry(s*c*.4))
    for n,s in SD:
        h=WP['hips']+WR['hips']@(P['leg'+n]-P['hips']);tgt=np.array(q['foot'+n],float);u0,f0=P['shin'+n]-P['leg'+n],P['foot'+n]-P['shin'+n]
        kn,en,d1,p1=ik(h,tgt,np.linalg.norm(u0),np.linalg.norm(f0),v3(s*.22+np.sin(q['out'+n]*D)*s*.6,0,1));n1=np.cross(d1,p1);d2=unit(en-kn);p2=np.cross(n1,d2);R1=frame(d1,p1)@frame(u0,(0,0,1)).T;R2=frame(d2,p2)@frame(f0,(0,0,1)).T
        L['leg'+n]=WR['hips'].T@R1;WR['leg'+n]=R1;L['shin'+n]=R1.T@R2;L['foot'+n]=R2.T@E(q['toe'+n],s*q['out'+n]);L['hipj'+n],L['knee'+n]=half(L['leg'+n]),half(L['shin'+n])
        q['th'+n]=np.arctan2(d1[2],-d1[1])/D
    fwd=max(0,q['thL'],q['thR']);bak=max(0,-q['thL'],-q['thR']);k=q['skirt'];hp=q['hipR'][0]
    L['skirtF1']=rx(-fwd*.72-3-k*.4-hp);L['skirtF2']=rx(fwd*.34+k*.6);L['skirtB1']=rx(bak*.8+3+k-hp);L['skirtB2']=rx(-bak*.2+k*.8)
    b=np.array(q['braid'],float)
    for n,s in SD:
        # each length of the plait hangs on its own, the lower ones freer than the upper
        prev=WR['head'];tips=[P[f'braid{n}2'],P[f'braid{n}3'],P[f'braid{n}3']+v3(s*17,-2,-13)]
        for i,(d,g) in enumerate(((v3(s*11,-30,-13),.35),(v3(s*7,-30,-7),.75),(v3(s*4,-30,-3),1.))):
            w=aim(tips[i]-P[f'braid{n}{i+1}'],d+b*g*.6);L[f'braid{n}{i+1}']=prev.T@w;prev=w
    return L,np.array(q['hip'],float)
def ik(a,t,l1,l2,pole):
    to=t-a;d=np.linalg.norm(to);m=(l1+l2)*.998
    if d>m:to*=m/d;d=m
    d=max(d,abs(l1-l2)+2);u=unit(to);al=(l1*l1-l2*l2+d*d)/(2*d);h=np.sqrt(max(0,l1*l1-al*al));p=np.asarray(pole,float);v=unit(p-u*(u@p));j=a+u*al+v*h;d1=unit(j-a);return j,a+u*d,d1,unit(v-d1*(v@d1))
# ---------------------------------------------------------------- cycles
def idle(t):
    b=S(t);w=S(t*1.0-.12);return dict(hip=(5,-2.2+.8*b,0),hipR=(0,0,-2.4),spine=(0,0,1.6),chest=(1.0*b,3,1.4),look=(1-.8*b,-3+2*S(t*.5+.1)*0,-1.2),footL=(33,40,-8),footR=(-40,40,6),outL=6,outR=22,handL=(70,320+1.6*b,8),handR=(-67,322+1.6*b,13),curlL=20,curlR=24,braid=(1.5*w,0,2.5*w),skirt=1.2*w)
def step(p,front,back,lift,duty,strike,push):
    if p<duty:
        k=p/duty;z=front+(back-front)*k;h=ss(.62,1,k);return z,40+push*.62*h,-strike*(1-ss(0,.16,k))+push*1.25*h
    k=(p-duty)/(1-duty);e=k*k*(3-2*k);return back+(front-back)*e,40+push*.62*(1-ss(0,.5,k))+lift*np.sin(np.pi*min(1,k*1.05))**1.2,push*1.25*(1-ss(0,.55,k))-strike*ss(.55,1,k)
def walk(t):
    q=dict(hip=(3.2*S(t+.02),-6.2-3.4*C(2*t-.16),0),hipR=(2,-7*C(t),2.6*S(t)),spine=(1,3*C(t),-1.4*S(t)),chest=(2.5,9*C(t),-1.6*S(t)),look=(1,0,0),skirt=2+2.5*S(2*t+.2),braid=(4*S(t+.1),0,-6+5*S(2*t+.1)))
    for n,s,ph in (('L',1,0),('R',-1,.5)):
        z,y,toe=step((t+ph)%1,58,-62,30,.6,17,34);q['foot'+n]=(s*27,y,z-4);q['toe'+n]=toe;q['out'+n]=7
        a=-C(t+ph-.03);an=(27*a+5)*D;r=134-9*max(0,a);q['hand'+n]=(s*(62-9*max(0,a)),447-r*np.cos(an),-3+r*np.sin(an));q['curl'+n]=20;q['wrist'+n]=4
    return q
def run(t):
    q=dict(hip=(2*S(t),-13+8*C(2*t+.36),4),hipR=(9,-11*C(t),3*S(t)),spine=(5,5*C(t),0),chest=(6,16*C(t),-2*S(t)),look=(4,0,0),skirt=13+6*S(2*t+.1),braid=(5*S(t+.1),24,-38+9*S(2*t+.15)))
    for n,s,ph in (('L',1,0),('R',-1,.5)):
        z,y,toe=step((t+ph)%1,74,-92,86,.36,8,46);q['foot'+n]=(s*20,y,z);q['toe'+n]=toe;q['out'+n]=4;a=-C(t+ph-.02);k=(a+1)/2
        q['hand'+n]=(s*(68-34*k),352+66*k**1.3,-52+122*k);q['pole'+n]=(s*.35,-.2,-1);q['curl'+n]=62
    return q
def sit(t):
    b=S(t);return dict(hip=(0,-128,-14),hipR=(-3,0,0),spine=(3,0,0),chest=(2+1.2*b,0,0),look=(2-b,0,1.2*S(t+.2)),footL=(33,40,128),footR=(-33,40,122),outL=8,outR=8,handL=(36,226+b,96),handR=(-36,226+b,92),poleL=(.9,-.1,-.6),poleR=(-.9,-.1,-.6),curlL=26,curlR=26,wristL=-16,wristR=-16,braid=(0,0,3*b),skirt=0)
def keys(K,t):
    """Eased blend between key poses; 'snap' arrives fast, the way a blow does."""
    for (t0,a,_),(t1,b,mode) in zip(K,K[1:]):
        if t<=t1:
            k=(t-t0)/(t1-t0);k={'snap':1-(1-k)**4,'ease':k*k*(3-2*k),'in':k*k}[mode];A,Bq={**BASE,**a},{**BASE,**b};return {n:tuple(np.array(A[n],float)*(1-k)+np.array(Bq[n],float)*k) if isinstance(A[n],tuple) else A[n]*(1-k)+Bq[n]*k for n in A}
    return K[-1][1]
GUARD=dict(hip=(0,-24,2),hipR=(4,-22,0),chest=(4,-12,0),look=(2,0,0),footL=(26,40,42),footR=(-38,40,-46),outL=4,outR=30,handL=(34,420,62),handR=(-40,392,48),curlL=62,curlR=70,skirt=3)
COCK={**GUARD,'hip':(-6,-32,-14),'hipR':(2,-44,0),'spine':(-3,-12,0),'chest':(-6,-30,-5),'handR':(-74,540,-44),'handL':(44,424,82),'footR':(-44,40,-56),'skirt':6,'braid':(-14,0,10)}
CUT={**GUARD,'hip':(6,-50,30),'hipR':(9,4,0),'spine':(8,7,0),'chest':(12,16,5),'handR':(20,366,112),'handL':(70,376,2),'footL':(24,40,86),'footR':(-34,58,-60),'toeR':30,'skirt':16,'braid':(26,10,-26)}
END={**CUT,'handR':(64,322,70),'chest':(13,24,6),'hip':(6,-46,28),'skirt':6,'braid':(8,0,-6)}
slash=lambda t:keys([(0,GUARD,''),(.32,COCK,'ease'),(.42,COCK,'ease'),(.54,CUT,'snap'),(.68,END,'snap'),(.78,END,'ease'),(1,GUARD,'ease')],t)
HOLD=dict(hip=(0,-8,0),hipR=(0,-14,0),chest=(2,-8,0),footL=(28,40,26),footR=(-36,40,-24),outR=24,handL=(6,372,78),handR=(-20,356,58),curlL=70,curlR=70)
BACK={**HOLD,'hip':(-4,-14,-14),'hipR':(-3,-30,0),'chest':(-9,-24,-4),'look':(-4,0,0),'handR':(-52,536,-34),'handL':(-22,508,-4),'braid':(-6,0,12)}
FLING={**HOLD,'hip':(3,-18,18),'hipR':(6,2,0),'chest':(10,12,0),'handR':(-20,442,116),'handL':(8,412,104),'footR':(-34,52,-34),'toeR':24,'skirt':9,'braid':(6,8,-18)}
cast=lambda t:keys([(0,HOLD,''),(.36,BACK,'ease'),(.46,BACK,'ease'),(.58,FLING,'snap'),(.74,FLING,'ease'),(1,HOLD,'ease')],t)
def cheer(t):
    j=max(0,np.sin(2*np.pi*(t-.18)/.64*.5)) if .18<t<.82 else 0;c=ss(0,.16,t)*(1-ss(.18,.3,t))+ss(.8,.9,t)*(1-ss(.92,1,t));h=52*j;q=dict(hip=(0,-6-24*c+h,0),chest=(-6*j,0,0),look=(-8*j,0,0),skirt=10*j,braid=(0,40*(j-.3) if j else 0,0))
    for n,s in SD:q['foot'+n]=(s*(32-6*j),40+h*1.0+16*j,-6-18*j);q['toe'+n]=30*j;u=ss(.12,.4,t)*(1-ss(.72,.98,t));q['hand'+n]=(s*(66+14*u*np.sin(np.pi*u)),318+(272)*u,10+24*np.sin(np.pi*u));q['curl'+n]=20+46*u
    return q
CLIPS={'idle':(idle,2.6,24),'walk':(walk,.86,24),'run':(run,.56,20),'sit':(sit,2.6,16),'slash':(slash,.7,36),'cast':(cast,1.1,36),'cheer':(cheer,.95,28)}
def clips(B):
    out={}
    for name,(f,dur,n) in CLIPS.items():
        T=np.linspace(0,1,n+1);R=[solve(B,f(t)) for t in T];tr={}
        for b in R[0][0]:
            if b=='root':continue
            qs=[]
            for L,_ in R:
                x=quat(L[b]);qs.append(-x if qs and qs[-1]@x<0 else x)
            tr[(b,'rotation')]=qs
        tr[('hips','translation')]=[h for _,h in R];out[name]=(T*dur,tr)
    return out
