// The safe bridge between the windows and the main process.
// The windows can only call the functions listed here (window.api.*).

import { contextBridge, ipcRenderer, IpcRendererEvent } from "electron";

function on(channel: string, listener: (payload: any) => void) {
  const wrapped = (_e: IpcRendererEvent, payload: unknown) => listener(payload);
  ipcRenderer.on(channel, wrapped);
  return () => ipcRenderer.removeListener(channel, wrapped);
}

contextBridge.exposeInMainWorld("api", {
  search: (text: string) => ipcRenderer.invoke("bible:search", text),
  neighbour: (ref: unknown, direction: "next" | "previous") => ipcRenderer.invoke("bible:neighbour", ref, direction),
  missing: (text: string) => ipcRenderer.invoke("bible:missing", text),
  translation: () => ipcRenderer.invoke("bible:translation"),
  translations: () => ipcRenderer.invoke("bible:translations"),
  setTranslation: (id: string) => ipcRenderer.invoke("bible:setTranslation", id),

  show: (verse: unknown) => ipcRenderer.invoke("output:show", verse),
  clear: () => ipcRenderer.invoke("output:clear"),

  getSettings: () => ipcRenderer.invoke("settings:get"),
  updateSettings: (patch: unknown) => ipcRenderer.invoke("settings:update", patch),
  importBackground: () => ipcRenderer.invoke("background:import"),

  listDisplays: () => ipcRenderer.invoke("displays:list"),
  openOutput: (displayId: number | null) => ipcRenderer.invoke("displays:open", displayId),
  closeOutput: () => ipcRenderer.invoke("displays:close"),

  onShow: (fn: (verse: any) => void) => on("output:show", fn),
  onClear: (fn: () => void) => on("output:clear", fn),
  onStyle: (fn: (style: any) => void) => on("output:style", fn),
  onTranslation: (fn: (change: any) => void) => on("translation:changed", fn),
  onDisplays: (fn: (info: any) => void) => on("displays:changed", fn),
});
