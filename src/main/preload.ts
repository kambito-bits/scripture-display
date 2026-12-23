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
  missing: (text: string) => ipcRenderer.invoke("bible:missing", text),
  command: (text: string) => ipcRenderer.invoke("bible:command", text),
  translation: () => ipcRenderer.invoke("bible:translation"),
  translations: () => ipcRenderer.invoke("bible:translations"),
  setTranslation: (id: string) => ipcRenderer.invoke("bible:setTranslation", id),

  show: (verses: unknown) => ipcRenderer.invoke("output:show", verses),
  move: (direction: "next" | "previous", count: number, from?: unknown) =>
    ipcRenderer.invoke("output:move", direction, count, from),
  clear: () => ipcRenderer.invoke("output:clear"),

  getSettings: () => ipcRenderer.invoke("settings:get"),
  updateSettings: (patch: unknown) => ipcRenderer.invoke("settings:update", patch),
  importBackground: () => ipcRenderer.invoke("background:import"),

  listDisplays: () => ipcRenderer.invoke("displays:list"),
  openOutput: (displayId: number | null) => ipcRenderer.invoke("displays:open", displayId),
  closeOutput: () => ipcRenderer.invoke("displays:close"),

  onShow: (fn: (slide: any) => void) => on("output:show", fn),
  onClear: (fn: () => void) => on("output:clear", fn),
  onStyle: (fn: (style: any) => void) => on("output:style", fn),
  onTranslation: (fn: (change: any) => void) => on("translation:changed", fn),
  onDisplays: (fn: (info: any) => void) => on("displays:changed", fn),

  startSpeech: () => ipcRenderer.invoke("speech:start"),
  stopSpeech: () => ipcRenderer.invoke("speech:stop"),
  sendAudio: (samples: Float32Array) => ipcRenderer.send("speech:audio", samples),
  onHeard: (fn: (heard: any) => void) => on("speech:text", fn),
  onSpeechStatus: (fn: (status: any) => void) => on("speech:status", fn),
});
