const { contextBridge, ipcRenderer } = require("electron");

const EVENTS = ["theme", "tabs", "downloads", "watch", "update", "settings", "command", "find", "account", "android"];

contextBridge.exposeInMainWorld("ogen", {
  on(name, callback) {
    if (EVENTS.includes(name)) ipcRenderer.on(`app:${name}`, (_e, payload) => callback(payload));
  },
  ready: () => ipcRenderer.send("shell:ready"),
  siteAction: (type, value) => ipcRenderer.send("shell:site-action", type, value),
  command: (name, arg) => ipcRenderer.send("shell:command", name, arg),
  layout: (rect, covered) => ipcRenderer.send("shell:layout", rect, covered),
  focusSite: () => ipcRenderer.send("shell:focus-site"),
  download: (type, id) => ipcRenderer.send("shell:download", type, id),
  find: (text, options) => ipcRenderer.send("shell:find", text, options),
  setting: (key, value) => ipcRenderer.send("shell:setting", key, value),
  android: (type) => ipcRenderer.send("shell:android", type),
  badge: (dataUrl, label) => ipcRenderer.send("shell:badge", dataUrl, label),
  snapshot: () => ipcRenderer.invoke("shell:snapshot"),
  chooseFolder: () => ipcRenderer.invoke("shell:choose-folder"),
  clearCache: () => ipcRenderer.invoke("shell:clear-cache")
});
