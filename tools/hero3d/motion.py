"""New motion, written as turns of each bone in model space. Angles in degrees.
Axes: X = character's left, Y = up, Z = forward. +X turn tips a hanging limb back / a raised one forward."""
import numpy as np
def quat(ax,ay,az):
    a=np.radians([ax,ay,az])/2; s,c=np.sin(a),np.cos(a)
    qx=np.array([s[0],0,0,c[0]]);qy=np.array([0,s[1],0,c[1]]);qz=np.array([0,0,s[2],c[2]])
    def m(p,q): x1,y1,z1,w1=p;x2,y2,z2,w2=q; return np.array([w1*x2+x1*w2+y1*z2-z1*y2,w1*y2-x1*z2+y1*w2+z1*x2,w1*z2+x1*y2-y1*x2+z1*w2,w1*w2-x1*x2-y1*y2-z1*z2])
    return m(m(qy,qx),qz)
S=lambda t,p=0:np.sin(2*np.pi*(t+p))
def arm(P,side,fwd=0,down=74,elbow=12,twist=0):
    """fwd: swing forward; down: 0 = T-pose, 90 = along the body; elbow: bend towards the front."""
    s=1 if side=='L' else -1; n=np.array
    P['arm'+side]=(-fwd,0,-s*down,'arm'); P['fore'+side]=(0,-s*elbow,0)
def base(): 
    P={}; arm(P,'L'); arm(P,'R'); return P
def lerp(keys,t):
    ts=[k[0] for k in keys]; vals=[k[1] for k in keys]; return np.interp(t,ts,vals)
def idle(t):
    P=base(); b=S(t); P['hips_t']=(0,-.8+.8*b,0); P['chest']=(1.2*b,0,0); P['head']=(-1*b,0,1.2*S(t,.2)); arm(P,'L',2,72+1.5*b,14); arm(P,'R',2,72+1.5*b,14)
    for s in 'LR': P['braid'+s+'1']=(2*S(t,.7),0,1.5*S(t,.6)); P['braid'+s+'2']=(3*S(t,.55),0,0)
    P['skirtF']=(-1+1.5*S(t,.8),0,0); P['skirtB']=(1+1.5*S(t,.7),0,0); return P
def gait(t,amp,lift,lean,armswing,bob,elbow):
    P=base(); a=S(t); P['hips_t']=(0,bob*np.cos(4*np.pi*t)-abs(bob),0); P['hips']=(lean*.4,5*a,2*S(t,.0)); P['chest']=(lean*.6,-9*a,0); P['head']=(-lean*.7,4*a,-1.5*a)
    for s,ph in (('L',0),('R',.5)):
        x=S(t,ph); swing=np.clip(np.cos(2*np.pi*(t+ph)),0,1); P['leg'+s]=(-amp*x-lift*.25*swing,0,0); P['shin'+s]=(8+lift*swing+max(0,-x)*amp*.35,0,0); P['foot'+s]=(-6*x-lift*.12*swing+4,0,0)
        arm(P,s,-armswing*x,76,elbow+armswing*.25*max(0,-x)); P['braid'+s+'1']=(-lean*.6+6*S(t*2,.2),0,5*S(t,.15)); P['braid'+s+'2']=(-lean*.6+9*S(t*2,.05),0,6*S(t,.05))
    P['skirtF']=(-10-lean*.6-7*abs(a),0,3*a); P['skirtB']=(9+lean*.9+7*abs(a),0,3*a); return P
walk=lambda t:gait(t,30,34,3,30,2.6,16)
run=lambda t:gait(t,48,70,14,52,6,72)
def sit(t):
    P=base(); b=S(t); P['hips_t']=(0,-62,-4); P['chest']=(2+1.2*b,0,0); P['head']=(-2-b,0,1.5*S(t,.2))
    for s in 'LR': P['leg'+s]=(-84,0,0); P['shin'+s]=(80,0,0); P['foot'+s]=(4,0,0); arm(P,s,34,70,34); P['braid'+s+'1']=(2*S(t,.7),0,0)
    P['skirtF']=(-76,0,0); P['skirtB']=(38,0,0); return P
def slash(t):
    P=base(); w=lerp([(0,0),(.28,1),(.42,1),(.55,-1),(.8,-1),(1,0)],t); P['hips_t']=(0,-6*abs(w),6*max(0,-w)); P['hips']=(0,-16*w,0); P['chest']=(6*max(0,-w)-4*max(0,w),-34*w,0); P['head']=(0,30*w,0)
    arm(P,'R',lerp([(0,10),(.28,150),(.42,155),(.55,20),(.8,-10),(1,10)],t),lerp([(0,72),(.28,60),(.55,64),(1,72)],t),lerp([(0,14),(.3,60),(.55,6),(1,14)],t)); arm(P,'L',-10-20*w,58,40)
    P['legL']=(-26*abs(w),0,4); P['shinL']=(30*abs(w),0,0); P['legR']=(18*abs(w),0,-4); P['shinR']=(12*abs(w),0,0); P['skirtF']=(-14*abs(w),0,-8*w); P['skirtB']=(14*abs(w),0,-8*w)
    for s in 'LR': P['braid'+s+'1']=(0,0,16*w); P['braid'+s+'2']=(0,0,22*w)
    return P
def cast(t):
    P=base(); w=lerp([(0,0),(.35,1),(.5,1),(.62,-.35),(1,0)],t); P['chest']=(-10*w,-14*w,0); P['head']=(6*w,8*w,0); P['hips_t']=(0,-2*abs(w),0)
    arm(P,'R',lerp([(0,52),(.35,165),(.5,165),(.62,48),(1,52)],t),62,lerp([(0,30),(.4,60),(.62,8),(1,30)],t)); arm(P,'L',lerp([(0,46),(.35,120),(.62,44),(1,46)],t),52,48); P['legL']=(-14*abs(w),0,0); P['shinL']=(14*abs(w),0,0); return P
def cheer(t):
    P=base(); b=abs(S(t*.5)); P['hips_t']=(0,12*b,0); arm(P,'L',0,-58-8*b,18); arm(P,'R',0,-58-8*b,18); P['head']=(-8,0,4*S(t))
    for s in 'LR': P['leg'+s]=(-10*b,0,0); P['shin'+s]=(24*b,0,0); P['braid'+s+'1']=(0,0,(8 if s=='L' else -8)*b)
    P['skirtF']=(-12*b,0,0); P['skirtB']=(12*b,0,0); return P
CLIPS={'idle':(idle,2.0,16,True),'walk':(walk,.64,16,True),'run':(run,.46,12,True),'sit':(sit,2.0,12,True),'slash':(slash,.5,14,False),'cast':(cast,.9,18,False),'cheer':(cheer,.8,12,True)}
def clips(B):
    out={}
    for name,(f,dur,n,loop) in CLIPS.items():
        T=np.linspace(0,1,n+1); P=[f(t) for t in T]; tr={}
        for b in B:
            if any(b in p for p in P):
                qs=[]
                for p in P:
                    v=p.get(b,(0,0,0)); 
                    if len(v)==4:
                        # lower the arm first, then swing the lowered arm about the shoulder
                        q1=quat(0,0,v[2]); q2=quat(v[0],0,0); x1,y1,z1,w1=q2;x2,y2,z2,w2=q1
                        q=np.array([w1*x2+x1*w2+y1*z2-z1*y2,w1*y2-x1*z2+y1*w2+z1*x2,w1*z2+x1*y2-y1*x2+z1*w2,w1*w2-x1*x2-y1*y2-z1*z2])
                    else: q=quat(*v)
                    if qs and (qs[-1]*q).sum()<0: q=-q
                    qs.append(q)
                tr[(b,'rotation')]=qs
            if any(b+'_t' in p for p in P): tr[(b,'translation')]=[p.get(b+'_t',(0,0,0)) for p in P]
        out[name]=(T*dur,tr)
    return out
