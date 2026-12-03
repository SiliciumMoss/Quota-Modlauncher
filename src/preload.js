'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const call = async (ch, ...args) => {
  const r = await ipcRenderer.invoke(ch, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};

const CHANNELS = ['catalog-progress', 'install-progress', 'app-log', 'game-log', 'game-state', 'nxm', 'win-state', 'open-r2z', 'goto', 'os-theme', 'profile-changed', 'console-log', 'console-open', 'console-docked', 'update-progress', 'task-progress'];

contextBridge.exposeInMainWorld('quota', {
  call,
  on(channel, fn) {
    if (!CHANNELS.includes(channel)) throw new Error('bad channel');
    const l = (_e, d) => fn(d);
    ipcRenderer.on(channel, l);
    return () => ipcRenderer.removeListener(channel, l);
  },
});
