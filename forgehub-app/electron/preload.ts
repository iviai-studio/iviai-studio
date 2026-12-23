import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("forgehub", {
  platform: process.platform,
  backendUrl: "http://127.0.0.1:8484",
  onBackendStatus: (cb: (msg: string) => void) =>
    ipcRenderer.on("backend-status", (_e, msg: string) => cb(msg)),
  checkForUpdates: () => ipcRenderer.invoke("update:check"),
  openExternal: (url: string) => ipcRenderer.send("update:open", url),
  selectDirectory: (defaultPath?: string) => ipcRenderer.invoke("dialog:select-directory", defaultPath),
  revealFile: (filePath: string) => ipcRenderer.invoke("shell:reveal-file", filePath),
  openPath: (dirPath: string) => ipcRenderer.invoke("shell:open-path", dirPath),
  getSystemLocale: () => ipcRenderer.invoke("app:get-locale"),
  getZoom: () => ipcRenderer.invoke("zoom:get"),
  setZoom: (factor: number) => ipcRenderer.invoke("zoom:set", factor),
  zoomIn: () => ipcRenderer.invoke("zoom:step", 0.1),
  zoomOut: () => ipcRenderer.invoke("zoom:step", -0.1),
  zoomReset: () => ipcRenderer.invoke("zoom:reset"),
  onZoomChanged: (cb: (factor: number) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, factor: number) => cb(factor);
    ipcRenderer.on("zoom-changed", listener);
    return () => ipcRenderer.removeListener("zoom-changed", listener);
  },
  zipBuild: (name: string, files: Array<{ name: string; path?: string; url?: string }>) =>
    ipcRenderer.invoke("zip:build", { name, files }),
});
