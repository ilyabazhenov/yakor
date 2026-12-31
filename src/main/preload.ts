import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { Bridge } from '../shared/bridge.ts';
import { isLang } from '../shared/langs.ts';

const on =
  <T>(channel: string) =>
  (f: (v: T) => void) => {
    const g = (_: IpcRendererEvent, v: T) => f(v);
    ipcRenderer.on(channel, g);
    return () => void ipcRenderer.off(channel, g);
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
  onGo: on('go'),
};
contextBridge.exposeInMainWorld('yakor', bridge);
