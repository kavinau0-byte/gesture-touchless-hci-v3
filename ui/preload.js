'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const config = ipcRenderer.sendSync('ghci:get-config');

contextBridge.exposeInMainWorld('ghci', {
  wsUrl: config && typeof config.wsUrl === 'string' ? config.wsUrl : 'ws://127.0.0.1:8765',
  reportState: (state) => {
    ipcRenderer.send('ghci:state', state);
  },
  onSetArmed: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, value) => callback(Boolean(value));
    ipcRenderer.on('ghci:set-armed', handler);
    return () => ipcRenderer.removeListener('ghci:set-armed', handler);
  },
});
