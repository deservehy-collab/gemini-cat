const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('geminiCat', {
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (patch) => ipcRenderer.invoke('save-config', patch),
  dragWindow: (dx, dy) => ipcRenderer.send('window-drag', { dx, dy }),
  snapEdge: () => ipcRenderer.invoke('window-snap-edge'),
  resetPosition: () => ipcRenderer.invoke('reset-position'),
  checkAgyInstalled: () => ipcRenderer.invoke('check-agy-installed'),
  installAgyCli: () => ipcRenderer.invoke('install-agy-cli'),
  onAgyInstallProgress: (cb) => ipcRenderer.on('agy-install-progress', (_e, info) => cb(info)),
  fetchAgyUsage: () => ipcRenderer.invoke('fetch-agy-usage'),
  openAgyLogin: () => ipcRenderer.invoke('open-agy-login'),
  pickCustomAvatar: () => ipcRenderer.invoke('pick-custom-avatar'),
  quitApp: () => ipcRenderer.invoke('quit-app'),
  onConfigUpdated: (cb) => ipcRenderer.on('config-updated', (_e, cfg) => cb(cfg))
});
