import numpy as np, pickle, collections
d='objsplit/'
v=np.load(d+'v.npy'); f=np.load(d+'f.npy')
g=[(l.rstrip('\n').split(' ')+['',''])[:3] for l in open(d+'g.txt')]
names=[x[1] for x in g]; mtl=[x[2] for x in g]
gid=f[:,3]; tri=f[:,:3]-1
ng=len(g)
cnt=np.bincount(gid,minlength=ng)
vi=tri[:,0]
mn=np.full((ng,3),1e9,np.float32); mx=np.full((ng,3),-1e9,np.float32)
P=v[vi]
for k in range(3):
    np.minimum.at(mn[:,k],gid,P[:,k]); np.maximum.at(mx[:,k],gid,P[:,k])
np.save(d+'gmin.npy',mn); np.save(d+'gmax.npy',mx); np.save(d+'gcnt.npy',cnt)
o=np.argsort(-cnt)
for i in o[:30]: print(cnt[i],names[i],mtl[i],mn[i].round(),mx[i].round())
cat=collections.Counter()
for i in range(ng):
    n=names[i].rstrip('0123456789'); cat[n]+=cnt[i]
print(cat.most_common(40))
ter=np.array([n.startswith('Terrain') for n in names]); print('terrain tris',cnt[ter].sum(),'other',cnt[~ter].sum())
