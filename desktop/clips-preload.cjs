const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('clips', { send: m => ipcRenderer.send('clips', m), on: fn => { ipcRenderer.on('clips', (_e, m) => fn(m)); } });
