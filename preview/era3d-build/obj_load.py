import numpy as np, pandas as pd, sys, os
d=sys.argv[1]
v=pd.read_csv(d+'/v.txt',sep=' ',header=None,dtype=np.float32,engine='c').values
f=pd.read_csv(d+'/f.txt',sep=' ',header=None,dtype=np.int32,engine='c').values
np.save(d+'/v.npy',v); np.save(d+'/f.npy',f)
print(v.shape,f.shape,v.min(0),v.max(0))
