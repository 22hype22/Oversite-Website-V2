import numpy as np, pickle, sys
sys.path.insert(0,'.')
from geom import rotmat
ic, pr, pa = pickle.load(open('parsed.pkl','rb'))
C=[];S=[];K=[];col=[];ids=[]
for x,c in ic.items():
    if c not in ('Part','WedgePart','CornerWedgePart','MeshPart','UnionOperation','TrussPart'): continue
    p=pr.get(x,{})
    if 'CFrame' not in p or 'size' not in p: continue
    (px,py,pz),r=p['CFrame']; R=rotmat(r); s=np.array(p['size'])
    ext=np.abs(R)@s/2
    C.append((px,py,pz)); S.append(ext); col.append(p.get('Color3uint8',(160,160,160))); ids.append(x)
C=np.array(C);S=np.array(S);col=np.array(col)
print('rbxl parts',len(C),'centre range',C.min(0).round(),C.max(0).round())
np.savez('rb.npz',C=C,S=S,col=col,ids=np.array(ids))
mn=np.load('objsplit/gmin.npy');mx=np.load('objsplit/gmax.npy')
g=[l.split() for l in open('objsplit/g.txt')]
ter=np.array([x[1].startswith('Terrain') for x in g])
oc=((mn+mx)/2)[~ter]; print('obj centre range',oc.min(0).round(),oc.max(0).round())
from scipy.spatial import cKDTree
for name,T in [('same',lambda a:a),('flipx',lambda a:a*[-1,1,1]),('flipz',lambda a:a*[1,1,-1]),('flipxz',lambda a:a*[-1,1,-1])]:
    t=cKDTree(T(C)); d,_=t.query(oc[::20]); print(name, np.median(d).round(2), (d<0.5).mean().round(3))
