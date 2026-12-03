How era-3d.glb.gz (the Redgum 3D map for Emergency Response Australia servers) is made.

Now (from ERA's OBJ export of the whole map, about 2 GB, with the place file era_rendermap.rbxl for colours):
  1. split the OBJ into plain lists (run in objsplit/, next to obj/era.obj):
       LC_ALL=C mawk '$1=="v"{print $2,$3,$4 > "v.txt"; next} $1=="f"{split($2,a,"/"); split($3,b,"/"); for(i=4;i<=NF;i++){split($i,c,"/"); print a[1],b[1],c[1],g > "f.txt"; b[1]=c[1]} next}
                      $1=="g"{g++; name=$2; next} $1=="usemtl"{print g,name,$2 > "g.txt"}' BEGIN{g=-1} ../obj/era.obj
       then drop the faces that hold a carriage return (grep -v $'\r' f.txt) and strip them from g.txt (sed 's/\r//g')
  2. python3 obj_load.py objsplit        v.npy / f.npy
     python3 obj_stats.py                each part's bounds (gmin/gmax/gcnt.npy)
     python3 obj_frame.py                the place file's parts (rb.npz: centre, size, colour, transparency; needs parsed.pkl from rbxl.py)
     python3 fill.py                     ground for the terrain chunks the export lost
     python3 build_obj.py ../era-map.jpg era-3d.glb && gzip -9 -c era-3d.glb > ../era-3d.glb.gz
What the build does:
  - every part keeps its real mesh, welded and simplified per part (cells about a 14th of its size); props under 1.2 studs are left out,
    small ones (under 5 studs) are a detail level the viewer hides from far away
  - the OBJ came without its .mtl, so each part takes the colour of the place-file part at the same spot (98% match); leaves and trunks
    whose colour is only in a texture get green and brown
  - terrain: the underside is dropped, flat ground is simplified more than hills, the 2D map is draped on it as its texture
  - the export was cut off at the end: most of the water and about a hundred terrain chunks in the east are missing. The sea is set at
    -4 studs (the water's surface) by a marker mesh named "ocean", the missing chunks are filled with ground blended from around them,
    and ground under the sea where the 2D map shows land is lifted just above it
  - positions are 16-bit per tile (KHR_mesh_quantization), normals 8-bit
The older build.py drew the map from the place file alone (meshes as blocks). The server sends the .gz with content-encoding gzip.
