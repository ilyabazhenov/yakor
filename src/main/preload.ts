import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { Bridge } from '../shared/bridge.ts';

const on =
  <T>(channel: string) =>
  (f: (v: T) => void) => {
    const g = (_: IpcRendererEvent, v: T) => f(v);
    ipcRenderer.on(channel, g);
    return () => void ipcRenderer.off(channel, g);
  };
const bridge: Bridge = {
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
