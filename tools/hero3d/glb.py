"""Writes a skinned, animated GLB. Every bone rests unrotated, so poses are plain model-space turns."""
import numpy as np, json, struct
byte=lambda a:np.round(np.clip(a,0,1)*255).astype(np.uint8)
def whole(w):
    """Weights as bytes that still add up to one."""
    q=np.round(w*255).astype(int);q[:,0]+=255-q.sum(1);return q.astype(np.uint8)
def write(path,parts,bones,clips,images,scale=.01):
    buf=bytearray(); views=[]; acc=[]
    def add(a,typ,comp,target=None,mm=False,norm=False):
        while len(buf)%4: buf.append(0)
        b=a.tobytes(); views.append({'buffer':0,'byteOffset':len(buf),'byteLength':len(b),**({'target':target} if target else {})}); buf.extend(b)
        acc.append({'bufferView':len(views)-1,'componentType':comp,'count':len(a),'type':typ,**({'normalized':True} if norm else {}),**({'min':a.min(0).tolist() if a.ndim>1 else [float(a.min())],'max':a.max(0).tolist() if a.ndim>1 else [float(a.max())]} if mm else {})}); return len(acc)-1
    names=list(bones); nodes=[]
    for n in names:
        par,pos=bones[n]; off=np.array(pos,float)-(np.array(bones[par][1],float) if par else 0)
        nodes.append({'name':n,'translation':(off*scale).tolist()})
    for i,n in enumerate(names):
        k=[j for j,m in enumerate(names) if bones[m][0]==n]
        if k: nodes[i]['children']=k
    ibm=np.zeros((len(names),4,4),np.float32)
    for i,n in enumerate(names): ibm[i]=np.eye(4); ibm[i][3,:3]=-np.array(bones[n][1])*scale
    ib=add(ibm.reshape(-1,16),'MAT4',5126); mats=[];matid={};meshes=[]
    imgs=[]
    for im in images.values():
        while len(buf)%4: buf.append(0)
        views.append({'buffer':0,'byteOffset':len(buf),'byteLength':len(im)}); buf.extend(im); imgs.append({'bufferView':len(views)-1,'mimeType':'image/png'})
    keys=list(images)
    for p in parts:
        V,F,N,C,W=p['V'],p['F'],p['N'],p['C'],p['W']; top=np.argsort(-W,1)[:,:4]; w=np.take_along_axis(W,top,1); w/=w.sum(1,keepdims=True)
        at={'POSITION':add((V*scale).astype(np.float32),'VEC3',5126,34962,True),'NORMAL':add(N.astype(np.float32),'VEC3',5126,34962),'COLOR_0':add(byte(np.hstack([C,np.ones((len(C),1))])),'VEC4',5121,34962,norm=True),'JOINTS_0':add(top.astype(np.uint8),'VEC4',5121,34962),'WEIGHTS_0':add(whole(w),'VEC4',5121,34962,norm=True)}
        if 'UV' in p: at['TEXCOORD_0']=add(p['UV'].astype(np.float32),'VEC2',5126,34962)
        key=(p['mat'],p.get('tex'))
        if key not in matid:
            matid[key]=len(mats); pb={'metallicFactor':0,'roughnessFactor':1}
            if p.get('tex'): pb['baseColorTexture']={'index':keys.index(p['tex'])}
            mats.append({'name':p['mat'],'pbrMetallicRoughness':pb,'doubleSided':p.get('two',False)})
        meshes.append({'name':p['name'],'primitives':[{'attributes':at,'indices':add(F.astype(np.uint16).reshape(-1),'SCALAR',5123,34963) if len(V)<65535 else add(F.astype(np.uint32).reshape(-1),'SCALAR',5125,34963),'material':matid[key]}]})
    base=len(nodes)
    for i,p in enumerate(parts): nodes.append({'name':p['name'],'mesh':i,'skin':0,'extras':{'slot':p['slot']}})
    anims=[]
    for name,(T,tracks) in clips.items():
        t=add(np.array(T,np.float32),'SCALAR',5126,None,True); ch=[];sa=[]
        for (bone,kind),val in tracks.items():
            val=np.array(val,np.float32); 
            if kind=='translation': val=(val*scale+np.array(nodes[names.index(bone)]['translation'])).astype(np.float32)
            sa.append({'input':t,'output':add(val,'VEC4' if kind=='rotation' else 'VEC3',5126),'interpolation':'LINEAR'}); ch.append({'sampler':len(sa)-1,'target':{'node':names.index(bone),'path':kind}})
        anims.append({'name':name,'samplers':sa,'channels':ch})
    g={'asset':{'version':'2.0','generator':'cozy hero builder'},'scene':0,'scenes':[{'nodes':[names.index(n) for n in names if not bones[n][0]]+list(range(base,len(nodes)))}],'nodes':nodes,'meshes':meshes,'materials':mats,'skins':[{'joints':list(range(len(names))),'inverseBindMatrices':ib}],'accessors':acc,'bufferViews':views,'buffers':[{'byteLength':len(buf)}]}
    if anims: g['animations']=anims
    if imgs: g['images']=imgs; g['textures']=[{'source':i,'sampler':0} for i in range(len(imgs))]; g['samplers']=[{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071}]
    j=json.dumps(g).encode(); j+=b' '*(-len(j)%4); b=bytes(buf)+b'\0'*(-len(buf)%4)
    data=(struct.pack('<III',0x46546C67,2,28+len(j)+len(b))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(b),0x004E4942)+b)
    with open(path,'wb') as f: f.write(data)
