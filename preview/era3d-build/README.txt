How era-3d.glb.gz (the Redgum 3D map for Emergency Response Australia servers) is made, from ERA's map file (era_rendermap.rbxl):
  python3 rbxl.py <file.rbxl>                 lists what is in the place (the reader is used by the build)
  the build reads parsed.pkl / extra.pkl, made by the snippets at the top of build.py's history; then
  python3 build.py ../era-map.jpg era-3d.glb && gzip -9 -c era-3d.glb > ../era-3d.glb.gz
Plain parts keep their real shape and colour. Custom meshes need a signed-in Roblox account to download, so trees are drawn
as round crowns on trunks and other large meshes as blocks. The ground is the ERA 2D map at road level. The terrain voxels
(Terrain.SmoothGrid) are not used yet.
The server sends the .gz with content-encoding gzip (serve in server.mjs).
