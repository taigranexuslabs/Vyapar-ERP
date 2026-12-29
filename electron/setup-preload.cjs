const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('desktopSetup', {
  save: values => ipcRenderer.invoke('setup-save', values),
})
