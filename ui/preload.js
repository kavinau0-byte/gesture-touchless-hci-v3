'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const config = ipcRenderer.sendSync('ghci:get-config');

contextBridge.exposeInMainWorld('ghci', {
  wsUrl: config && typeof config.wsUrl === 'string' ? config.wsUrl : 'ws://127.0.0.1:8765',
});
