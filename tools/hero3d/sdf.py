"""Vectorised signed distance shapes. Units: pixels of the model sheet. X = character's left, Y up, Z forward."""
import numpy as np
from skimage.measure import marching_cubes
import fast_simplification
def ell(c,r):
    c,r=np.array(c,float),np.array(r,float)
    def f(p):
        q=p-c; k0=np.linalg.norm(q/r,axis=-1); k1=np.linalg.norm(q/r**2,axis=-1)+1e-9
        return k0*(k0-1)/k1
    return f
def cap(a,b,ra,rb=None):
    a,b=np.array(a,float),np.array(b,float); rb=ra if rb is None else rb; d=b-a; L=(d*d).sum()
    def f(p):
        t=np.clip(((p-a)*d).sum(-1)/L,0,1); return np.linalg.norm(p-a-t[...,None]*d,axis=-1)-(ra+(rb-ra)*t)
    return f
def torus(c,n,R,r):
    c,n=np.array(c,float),np.array(n,float); n/=np.linalg.norm(n)
    def f(p):
        q=p-c; h=(q*n).sum(-1); w=np.linalg.norm(q-h[...,None]*n,axis=-1); return np.hypot(w-R,h)-r
    return f
def box(c,h,r,ax=None):
    c,h=np.array(c,float),np.array(h,float)
    def f(p):
        q=p-c
        if ax is not None: q=q@np.array(ax,float).T
        q=np.abs(q)-h+r; return np.linalg.norm(np.maximum(q,0),axis=-1)+np.minimum(q.max(-1),0)-r
    return f
def smin(a,b,k):
    h=np.maximum(k-np.abs(a-b),0)/k; return np.minimum(a,b)-h*h*k*.25
def uni(fs,k=0):
    def f(p):
        d=fs[0](p)
        for g in fs[1:]: d=smin(d,g(p),k) if k else np.minimum(d,g(p))
        return d
    return f
def band(f,g,v,s=4):
    """Distances on a grid, worked out in full only near the surface; elsewhere just the sign matters."""
    if g.size<900000: return f(g)
    c=f(g[::s,::s,::s]); near=np.abs(c)<2*s*v; R=[np.minimum(np.arange(n)//s,m-1) for n,m in zip(g.shape[:3],c.shape)]
    k=near.copy()
    for ax in range(3):
        q=np.moveaxis(k,ax,0); r=q.copy(); r[:-1]|=q[1:]; r[1:]|=q[:-1]; k=np.moveaxis(r,0,ax)
    ix=np.ix_(*R); d=c[ix].copy(); m=k[ix]; d[m]=f(g[m]); return d
def mesh(f,lo,hi,v=2.0,tris=None,hide=None):
    lo,hi=np.array(lo,float),np.array(hi,float); n=np.ceil((hi-lo)/v).astype(int)+1
    g=np.stack(np.meshgrid(*[lo[i]+np.arange(n[i])*v for i in range(3)],indexing='ij'),-1)
    d=band(f,g,v)
    V,F,N,_=marching_cubes(d,0,spacing=(v,)*3); V=V+lo; F=F[:,::-1]
    if hide is not None:
        # what clothes always cover goes first, so the budget is spent on what shows
        F=F[~hide(V)[F].all(1)]; u,i=np.unique(F,return_inverse=True); V=V[u]; F=i.reshape(-1,3)
    if tris and len(F)>tris: V,F=fast_simplification.simplify(V.astype(np.float32),F.astype(np.int32),1-tris/len(F)); V=V.astype(float)
    e=.6; N=np.stack([f(V+np.eye(3)[i]*e)-f(V-np.eye(3)[i]*e) for i in range(3)],-1); N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-9
    # outward winding
    fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); 
    if (fn*N[F[:,0]]).sum()<0: F=F[:,::-1]
    return V,F,N
def refine(f,m,zone,L):
    """Splits edges longer than L inside a zone and puts the new points back on the shape: joints need rows to bend."""
    V,F,_=m
    for _i in range(3):
        E=np.sort(np.concatenate([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]),1); U,inv=np.unique(E,axis=0,return_inverse=True); inv=inv.reshape(3,-1).T
        mid=(V[U[:,0]]+V[U[:,1]])/2; cut=(np.linalg.norm(V[U[:,0]]-V[U[:,1]],axis=1)>L)&zone(mid)
        if not cut.any(): break
        idx=np.full(len(U),-1); idx[cut]=len(V)+np.arange(cut.sum()); V=np.vstack([V,mid[cut]]); out=[]
        for (a,b,c),e in zip(F.tolist(),idx[inv].tolist()):
            k=[i for i in range(3) if e[i]>=0]; T=[a,b,c]
            if not k: out.append(T)
            elif len(k)==3: out+=[[a,e[0],e[2]],[e[0],b,e[1]],[e[2],e[1],c],[e[0],e[1],e[2]]]
            elif len(k)==1: i=k[0]; p,q,r=T[i],T[(i+1)%3],T[(i+2)%3]; out+=[[p,e[i],r],[e[i],q,r]]
            else:
                i=next(j for j in range(3) if e[j]<0); p,q,r=T[i],T[(i+1)%3],T[(i+2)%3]; x,y=e[(i+1)%3],e[(i+2)%3]; out+=[[p,q,x],[p,x,y],[y,x,r]]
        F=np.array(out)
    N=grad(f,V)
    for _i in range(3): z=zone(V); V=V-(N*np.clip(f(V),-1,1)[:,None])*z[:,None]; N=grad(f,V)
    return V,F,N
def grad(f,V,e=.6):
    N=np.stack([f(V+np.eye(3)[i]*e)-f(V-np.eye(3)[i]*e) for i in range(3)],-1); return N/(np.linalg.norm(N,axis=1,keepdims=True)+1e-9)
def loft(rings,seg=32,close=True):
    """rings: (y, cx, rx, zfront, zback, power). Returns V,F,N."""
    V=[];t=np.linspace(0,2*np.pi,seg,endpoint=False)
    for y,cx,rx,zf,zb,pw in rings:
        c,s=np.cos(t),np.sin(t); cc=np.sign(c)*np.abs(c)**pw; ss=np.sign(s)*np.abs(s)**pw
        zc,zr=(zf+zb)/2,(zf-zb)/2; V.append(np.stack([cx+rx*cc,np.full(seg,y),zc+zr*ss],-1))
    m=len(rings); V=np.concatenate(V); F=[]
    for i in range(m-1):
        for j in range(seg):
            a,b=i*seg+j,i*seg+(j+1)%seg; F+=[[a,b,a+seg],[b,b+seg,a+seg]]
    if close:
        for i in (0,m-1):
            c=len(V); V=np.vstack([V,V[i*seg:(i+1)*seg].mean(0)])
            for j in range(seg): F.append([c,i*seg+j,i*seg+(j+1)%seg] if i else [c,i*seg+(j+1)%seg,i*seg+j])
    F=np.array(F); return V,*orient(V,F)
def orient(V,F):
    N=normals(V,F); 
    if ((V-V.mean(0))*N).sum()<0: F=F[:,::-1]; N=-N
    return F,N
def normals(V,F):
    fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]); N=np.zeros_like(V)
    for i in range(3): np.add.at(N,F[:,i],fn)
    return N/(np.linalg.norm(N,axis=1,keepdims=True)+1e-9)
