import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { Bridge, Go } from '../shared/bridge.ts';
import { isLang } from '../shared/langs.ts';

const on =
  <T>(channel: string) =>
  (f: (v: T) => void) => {
    const g = (_: IpcRendererEvent, v: T) => f(v);
    ipcRenderer.on(channel, g);
    return () => void ipcRenderer.off(channel, g);
  };
/** Просьба перейти приходит и раньше, чем страница начнёт слушать. Последнюю держим до этого времени. */
let hear: ((go: Go) => void) | null = null;
let early: Go | null = null;
ipcRenderer.on('go', (_: IpcRendererEvent, go: Go) => {
  if (hear) hear(go);
  else early = go;
});
const onGo = (f: (go: Go) => void) => {
  hear = f;
  const go = early;
  early = null;
  if (go) f(go);
  return () => {
    if (hear === f) hear = null;
  };
};
const lang = process.argv.find((a) => a.startsWith('--yakor-lang='))?.slice(13);
const bridge: Bridge = {
  lang: isLang(lang) ? lang : 'en',
  ask: (type, body) => ipcRenderer.invoke('ask', type, body),
  pickFile: () => ipcRenderer.invoke('pick'),
  update: (a) => ipcRenderer.invoke('update', a),
  updateState: () => ipcRenderer.invoke('update-state'),
  open: (go) => ipcRenderer.send('open', go),
  resizeTray: (h) => ipcRenderer.send('tray-size', h),
  onChange: on('changed'),
  onUpdate: on('updated'),
  onGo,
};
contextBridge.exposeInMainWorld('yakor', bridge);
