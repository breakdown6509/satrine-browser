'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('satrineFloat', {
  onState: (cb) => {
    const listener = (_event, data) => cb(data);
    ipcRenderer.on('adv:float-state', listener);
    return () => ipcRenderer.removeListener('adv:float-state', listener);
  },
  onNote: (cb) => {
    const listener = (_event, data) => cb(data);
    ipcRenderer.on('adv:float-note', listener);
    return () => ipcRenderer.removeListener('adv:float-note', listener);
  },
  cmd: (payload) => ipcRenderer.send('adv:float-cmd', payload || {}),
});
