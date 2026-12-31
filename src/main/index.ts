import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  powerMonitor,
  protocol,
  session,
  shell,
  Tray,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from 'electron';
import updater from 'electron-updater';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { release } from 'node:os';
import type { Go, UpdateAction, UpdateView } from '../shared/bridge.ts';
import type { Snapshot } from '../shared/model.ts';
import { valid } from '../shared/requests.ts';
import { UPDATE_KEYS } from '../shared/update-keys.ts';
import { EngineHost } from './engine-host.ts';
import { ownPage, PAGE, pageResponse, SCHEME } from './page.ts';
import { Updates } from './updates.ts';

const HOUR = 3_600_000;
const here = import.meta.dirname;
/** Подмена движка нужна сквозным тестам. В готовом приложении её нет. */
const test = !app.isPackaged && process.env.YAKOR_TEST_ENGINE ? process.env.YAKOR_TEST_ENGINE : '';

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true } }]);
app.enableSandbox();
// Тесты идут рядом с работающим человеком: ни окна, ни значка в Dock и строке меню он видеть не должен.
if (test) app.setActivationPolicy('prohibited');
/** Без окна: при входе в систему и по просьбе. Yakor следит из строки меню. */
const quiet = process.argv.includes('--background');
if (quiet) app.setActivationPolicy('accessory');
if (!app.requestSingleInstanceLock()) app.exit(0);

let win: BrowserWindow | null = null;
let pop: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;

const send = (channel: string, value: unknown) => {
  for (const w of [win, pop]) if (w && !w.isDestroyed()) w.webContents.send(channel, value);
};
const engine = new EngineHost(
  test || join(here, '../engine/index.js'),
  [app.getPath('userData'), process.getSystemVersion?.() ?? release()],
  {
    changed: (s) => {
      send('changed', s);
      applySettings(s);
      mark(s);
    },
    notify: (n) => {
      if (test || !Notification.isSupported()) return;
      const x = new Notification({ title: n.title, body: n.text, silent: true });
      x.on('click', () => show('home'));
      x.show();
    },
  },
);
const updates = new Updates({
  version: app.getVersion(),
  // Без адреса выпусков и ключей обновлять нечем: так бывает у сборки для себя.
  updater:
    app.isPackaged && UPDATE_KEYS.length && existsSync(join(process.resourcesPath, 'app-update.yml'))
      ? updater.autoUpdater
      : null,
  changed: (v: UpdateView) => send('updated', v),
  ready: async () => {
    quitting = true;
    await engine.stop();
  },
});

const web = {
  preload: join(here, 'preload.cjs'),
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  webviewTag: false,
  spellcheck: false,
  devTools: !app.isPackaged,
  backgroundThrottling: !test,
};

/** Страница рисуется как обычно, а окно прозрачно и пропускает мышь насквозь. */
function invisible(): void {
  win?.setOpacity(0);
  win?.setIgnoreMouseEvents(true);
  win?.setHiddenInMissionControl(true);
  win?.showInactive();
}
/** Во время тестов окно не забирает у человека клавиатуру. */
function reveal(): void {
  if (test) return invisible();
  win?.show();
  void app.dock?.show();
  app.focus({ steal: true });
}
function show(go?: Go): void {
  pop?.hide();
  if (!win || win.isDestroyed()) {
    win = new BrowserWindow({
      width: 1000,
      height: 720,
      minWidth: 760,
      minHeight: 560,
      title: 'Yakor',
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 18, y: 19 },
      backgroundColor: '#00000000',
      show: false,
      webPreferences: web,
    });
    win.once('ready-to-show', () => reveal());
    // Окно закрыли, а Yakor продолжает следить из строки меню.
    win.on('close', (e) => {
      if (quitting) return;
      e.preventDefault();
      win?.hide();
      app.dock?.hide();
    });
    void win.loadURL(PAGE);
    if (go) win.webContents.once('did-finish-load', () => win?.webContents.send('go', go));
  } else {
    if (go) win.webContents.send('go', go);
    if (win.isMinimized()) win.restore();
    reveal();
  }
}

function showTray(): void {
  if (!tray) return;
  if (pop?.isVisible()) return pop.hide();
  if (!pop || pop.isDestroyed()) {
    pop = new BrowserWindow({
      width: 340,
      height: 160,
      show: false,
      frame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      roundedCorners: true,
      webPreferences: web,
    });
    pop.on('blur', () => pop?.hide());
    void pop.loadURL(`${PAGE}#tray`);
  }
  const b = tray.getBounds();
  pop.setPosition(Math.round(b.x + b.width / 2 - 170), Math.round(b.y + b.height + 4));
  pop.show();
}

let was = '';
/** Точка у значка: есть поломка или что-то ждёт решения. */
function mark(s: Snapshot): void {
  if (!tray) return;
  const bad = !!s.broken;
  const wait = s.certs.some((c) => c.decision === 'wait');
  const now = bad || wait ? 'mark' : 'plain';
  tray.setToolTip(
    bad
      ? `Yakor: ${s.broken!.tool} не доверяет сертификатам`
      : wait
        ? 'Yakor: сертификат ждёт решения'
        : 'Yakor: всё на месте',
  );
  if (now === was) return;
  was = now;
  tray.setImage(trayIcon(now === 'mark'));
}
function trayIcon(marked: boolean) {
  const i = nativeImage.createFromPath(join(here, '../assets', marked ? 'trayMarkTemplate.png' : 'trayTemplate.png'));
  i.setTemplateImage(true);
  return i;
}

let login: boolean | null = null;
function applySettings(s: Snapshot): void {
  updates.setAuto(s.settings.autoUpdate);
  // Запуск при входе нужен, только когда уже есть что поддерживать.
  const want = s.settings.login && s.certs.some((c) => c.decision === 'yes');
  if (!app.isPackaged || want === login) return;
  login = want;
  if (app.getLoginItemSettings().openAtLogin !== want) app.setLoginItemSettings({ openAtLogin: want });
}

const mine = (e: IpcMainInvokeEvent | IpcMainEvent) => {
  const f = e.senderFrame;
  return !!f && f.parent === null && ownPage(f.url);
};
ipcMain.handle('ask', (e, type: unknown, body: unknown) => {
  if (!mine(e) || !valid(type, body)) throw new Error('Просьба отклонена');
  return engine.ask(type, (body ?? null) as never);
});
ipcMain.handle('pick', async (e) => {
  if (!mine(e) || !win) throw new Error('Просьба отклонена');
  const file = test
    ? process.env.YAKOR_TEST_FILE
    : (
        await dialog.showOpenDialog(win, {
          title: 'Сертификат компании',
          buttonLabel: 'Выбрать',
          properties: ['openFile'],
          filters: [{ name: 'Сертификаты', extensions: ['pem', 'crt', 'cer', 'der', 'cert'] }],
        })
      ).filePaths[0];
  return file ? engine.ask('addFile', { path: file }) : null;
});
ipcMain.handle('update', (e, a: UpdateAction) => {
  if (!mine(e)) throw new Error('Просьба отклонена');
  if (a === 'check') return updates.check();
  if (a === 'load') return updates.load();
  if (a === 'restart') return updates.restart();
  return undefined;
});
ipcMain.handle('update-state', (e) => (mine(e) ? updates.view : null));
ipcMain.on('open', (e, go: unknown) => {
  if (mine(e) && typeof go === 'string' && /^(home|certs|sources|log|set|ask:[0-9A-F]{64})$/.test(go)) show(go as Go);
});
ipcMain.on('tray-size', (e, h: unknown) => {
  if (mine(e) && pop && typeof h === 'number' && h > 40 && h < 600) pop.setSize(340, Math.ceil(h));
});

/** Страница никуда не ходит, ничего не открывает и ни о чём не просит систему. */
app.on('web-contents-created', (_, c) => {
  c.setWindowOpenHandler(() => ({ action: 'deny' }));
  c.on('will-navigate', (e) => e.preventDefault());
  c.on('will-frame-navigate', (e) => e.preventDefault());
  c.on('will-attach-webview', (e) => e.preventDefault());
});

function menu(): void {
  const go = (g: Go) => () => show(g);
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'Yakor',
        submenu: [
          { role: 'about', label: 'О программе Yakor' },
          { label: 'Проверить обновления…', enabled: app.isPackaged, click: () => { show('set'); void updates.check(); } }, // prettier-ignore
          { type: 'separator' },
          { label: 'Настройки…', accelerator: 'Cmd+,', click: go('set') },
          { type: 'separator' },
          { role: 'hide', label: 'Скрыть Yakor' },
          { role: 'hideOthers', label: 'Скрыть остальные' },
          { type: 'separator' },
          { role: 'quit', label: 'Завершить Yakor' },
        ],
      },
      {
        label: 'Правка',
        submenu: [
          { role: 'undo', label: 'Отменить ввод' },
          { role: 'redo', label: 'Повторить ввод' },
          { type: 'separator' },
          { role: 'cut', label: 'Вырезать' },
          { role: 'copy', label: 'Скопировать' },
          { role: 'paste', label: 'Вставить' },
          { role: 'selectAll', label: 'Выбрать всё' },
        ],
      },
      {
        label: 'Разделы',
        submenu: (
          [
            ['Обзор', 'home'],
            ['Сертификаты', 'certs'],
            ['Источники', 'sources'],
            ['История', 'log'],
          ] as const
        ).map(([label, g], i) => ({ label, accelerator: `Cmd+${i + 1}`, click: go(g) })),
      },
      {
        role: 'windowMenu',
        label: 'Окно',
        submenu: [
          { role: 'close', label: 'Закрыть окно' },
          { role: 'minimize', label: 'Свернуть' },
          { role: 'zoom', label: 'Изменить масштаб' },
        ],
      },
      {
        role: 'help',
        label: 'Справка',
        submenu: [
          { label: 'Yakor на GitHub', click: () => void shell.openExternal('https://github.com/ilyabazhenov/yakor') },
        ],
      },
    ]),
  );
}

app.on('second-instance', () => show());
app.on('activate', () => show());
app.on('window-all-closed', () => {});
/** ⌘Q ждёт, пока движок допишет начатое. */
app.on('before-quit', (e) => {
  if (quitting) return;
  e.preventDefault();
  quitting = true;
  void engine.stop().then(() => app.quit());
});

function menuBar(): void {
  tray = new Tray(trayIcon(false));
  tray.on('click', showTray);
  tray.on('right-click', () =>
    tray?.popUpContextMenu(
      Menu.buildFromTemplate([
        { label: 'Открыть Yakor', click: () => show() },
        { label: 'Завершить', role: 'quit' },
      ]),
    ),
  );
}

void app.whenReady().then(() => {
  const page = join(here, '../renderer');
  protocol.handle(SCHEME, (r) => pageResponse(page, r));
  const s = session.defaultSession;
  s.setPermissionRequestHandler((_, what, ok) => ok(what === 'clipboard-sanitized-write'));
  s.setPermissionCheckHandler((_, what) => what === 'clipboard-sanitized-write');
  s.webRequest.onBeforeRequest((d, ok) =>
    ok({ cancel: !d.url.startsWith(`${SCHEME}://app/`) && !d.url.startsWith('devtools://') }),
  );
  s.on('will-download', (e) => e.preventDefault());
  menu();
  engine.start();
  if (!test) menuBar();
  if (quiet || app.getLoginItemSettings().wasOpenedAtLogin) app.dock?.hide();
  else show();

  // После сна часы пропускают много часов, но проверка всё равно одна.
  let due = Date.now() + HOUR;
  const tick = () => {
    if (Date.now() < due) return;
    due = Date.now() + HOUR;
    void engine.ask('background', null).catch(() => {});
  };
  setInterval(tick, 60_000).unref();
  powerMonitor.on('resume', () => {
    due = Math.min(due, Date.now() + 15_000);
    setTimeout(tick, 20_000).unref();
  });
  void engine
    .ask('snapshot', null)
    .then((x) => updates.start(x.settings.autoUpdate))
    .catch(() => updates.start(true));
});
