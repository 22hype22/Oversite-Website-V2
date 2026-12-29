// What the overlay's own pages may ask the app for. main.cjs checks who is asking and what for.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('osd', {
  send: (cmd, data) => ipcRenderer.send('osd', String(cmd), data),
  on: fn => { ipcRenderer.on('osd', (_e, m) => fn(m)); },
});
