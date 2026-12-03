import numpy as np, pickle
axes=[np.array(v,float) for v in [(1,0,0),(0,1,0),(0,0,1),(-1,0,0),(0,-1,0),(0,0,-1)]]
ROT={}
for i,ax in enumerate(axes):
    for j,ay in enumerate(axes):
        if abs(np.dot(ax,ay))>0: continue
        ROT[6*i+j+1]=np.stack([ax,ay,np.cross(ax,ay)],0)   # rows, as the 9-float form is row-major
def rotmat(r): return np.array(r,float).reshape(3,3) if isinstance(r,tuple) else ROT[r]
