/** Поддельный Electron: main запускается целиком, но ни окон, ни значка, ни процессов на этом Mac не появляется. */
import { EventEmitter } from 'node:events';
import type { FromEngine, ToEngine } from '../../src/engine/serve.ts';

const nothing = () => {};

/** Процесс движка. Отвечает за него тест. */
export class Child extends EventEmitter {
  readonly asked: ToEngine[] = [];
  killed = false;
  postMessage(m: ToEngine): void {
    this.asked.push(m);
  }
  kill(): void {
    this.killed = true;
  }
  say(m: FromEngine): void {
    this.emit('message', m);
  }
  /** Ответить на последнюю просьбу этого вида. */
  answer(type: string, value: unknown = null, ok = true): void {
    const q = this.asked.findLast((m) => m.type === type);
    if (!q) throw new Error(`Движок не просили: ${type}`);
    this.say({ id: q.id, ok, value });
  }
}
class Contents extends EventEmitter {
  readonly sent: [string, unknown][] = [];
  send(channel: string, value: unknown): void {
    this.sent.push([channel, value]);
  }
}
class Window extends EventEmitter {
  readonly webContents = new Contents();
  url = '';
  place: number[] = [];
  private shown = false;
  private gone = false;
  loadURL(url: string): Promise<void> {
    this.url = url;
    return Promise.resolve();
  }
  /** Закрытое окно настоящий Electron не прощает: бросает исключение на любое обращение, кроме `isDestroyed`. */
  private alive(): void {
    if (this.gone) throw new TypeError('Object has been destroyed');
  }
  show(): void {
    this.alive();
    this.shown = true;
  }
  hide(): void {
    this.alive();
    this.shown = false;
  }
  isVisible(): boolean {
    this.alive();
    return this.shown;
  }
  isDestroyed = () => this.gone;
  isMinimized = () => false;
  setPosition(...at: number[]): void {
    this.alive();
    this.place = at;
  }
  /** Так окно закрывают ⌘W и меню. */
  close(): void {
    const e = { stopped: false, preventDefault: () => void (e.stopped = true) };
    this.emit('close', e);
    if (!e.stopped) this.destroy();
  }
  destroy(): void {
    this.gone = true;
    this.emit('closed');
  }
}
class TrayIcon extends EventEmitter {
  tip = '';
  readonly images: string[] = [];
  setToolTip = (x: string) => void (this.tip = x);
  setImage = (x: { path: string }) => void this.images.push(x.path.split('/').at(-1)!);
  getBounds = () => ({ x: 1000, y: 0, width: 30, height: 24 });
}

/** Новый Mac на каждый тест: main запоминает состояние в переменных модуля. */
export function fake() {
  const windows: Window[] = [];
  const trays: TrayIcon[] = [];
  const children: Child[] = [];
  const notes: (EventEmitter & { title: string })[] = [];
  const login = { on: false, set: [] as boolean[] };
  const handlers = new Map<string, (e: unknown, ...a: unknown[]) => unknown>();
  const session = { webRequest: { onBeforeRequest: nothing }, on: nothing, setPermissionRequestHandler: nothing, setPermissionCheckHandler: nothing }; // prettier-ignore
  const app = Object.assign(new EventEmitter(), {
    isPackaged: true,
    quits: 0,
    dock: { show: () => Promise.resolve(), hide: nothing },
    enableSandbox: nothing,
    setActivationPolicy: nothing,
    requestSingleInstanceLock: () => true,
    exit: nothing,
    focus: nothing,
    quit: () => void app.quits++,
    getPath: () => '/нет/такой/папки',
    getVersion: () => '0.1.0',
    getPreferredSystemLanguages: () => ['ru'],
    whenReady: () => Promise.resolve(),
    // Yakor запущен при входе: сам окно не открывает.
    getLoginItemSettings: () => ({ openAtLogin: login.on, wasOpenedAtLogin: true }),
    setLoginItemSettings: ({ openAtLogin }: { openAtLogin: boolean }) => {
      login.on = openAtLogin;
      login.set.push(openAtLogin);
    },
  });
  const electron = {
    app,
    autoUpdater: new EventEmitter(),
    BrowserWindow: class extends Window {
      constructor() {
        super();
        windows.push(this);
      }
    },
    dialog: {},
    ipcMain: Object.assign(new EventEmitter(), {
      handle: (name: string, f: (e: unknown, ...a: unknown[]) => unknown) => handlers.set(name, f),
    }),
    Menu: { setApplicationMenu: nothing, buildFromTemplate: (x: unknown) => x },
    nativeImage: { createFromPath: (path: string) => ({ path, setTemplateImage: nothing }) },
    Notification: class extends EventEmitter {
      static isSupported = () => true;
      readonly title: string;
      constructor(o: { title: string }) {
        super();
        this.title = o.title;
        notes.push(this);
      }
      show = nothing;
    },
    powerMonitor: new EventEmitter(),
    protocol: { registerSchemesAsPrivileged: nothing, handle: nothing },
    session: { defaultSession: session },
    shell: {},
    Tray: class extends TrayIcon {
      constructor() {
        super();
        trays.push(this);
      }
    },
    utilityProcess: {
      fork: () => {
        const c = new Child();
        children.push(c);
        return c;
      },
    },
  };
  return { electron, app, windows, trays, children, notes, login, handlers };
}
