import {
  app,
  autoUpdater,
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
import { setLang, t, tell } from '../i18n/index.ts';
import { pickLang, type Lang } from '../shared/langs.ts';
import type { Go, UpdateAction, UpdateView } from '../shared/bridge.ts';
import { matters, yes, type Matter } from '../shared/status.ts';
import type { Snapshot } from '../shared/model.ts';
import { valid } from '../shared/requests.ts';
import { UPDATE_KEYS } from '../shared/update-keys.ts';
import { EngineHost } from './engine-host.ts';
import { ownPage, PAGE, pageResponse, SCHEME } from './page.ts';
import { Updates } from './updates.ts';

const HOUR = 3_600_000;
const HUB = 'https://github.com/ilyabazhenov/yakor';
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
/** Выход и перезапуск идут одним путём: `wait` — движок дописывает начатое, `go` — можно закрываться. */
let leaving: 'no' | 'wait' | 'go' = 'no';
async function leave(): Promise<boolean> {
  if (leaving !== 'no') return false;
  leaving = 'wait';
  await engine.stop();
  leaving = 'go';
  return true;
}

const send = (channel: string, value: unknown) => {
  for (const w of [win, pop]) if (w && !w.isDestroyed()) w.webContents.send(channel, value);
};
/** Список языков из настроек macOS. Язык, который человек задал там одному Yakor, стоит в нём первым. */
const macLang = (): Lang => pickLang(test ? [process.env.YAKOR_TEST_LANG ?? 'ru'] : app.getPreferredSystemLanguages());
let lang: Lang = macLang();
setLang(lang);
/** Язык пришёл из движка: он знает и macOS, и выбор человека. Меню macOS само не переведёт. */
function speak(l: Lang): void {
  if (l === lang) return;
  lang = l;
  setLang(l);
  menu();
}

const engine = new EngineHost(
  test || join(here, '../engine/index.js'),
  () => [app.getPath('userData'), process.getSystemVersion?.() ?? release(), macLang()],
  {
    changed: (s) => {
      speak(s.lang);
      send('changed', s);
      applySettings(s);
      mark(s);
    },
    notify: (n, l) => {
      speak(l);
      if (test || !Notification.isSupported()) return;
      const x = new Notification({ title: tell(n.title), body: tell(n.text), silent: true });
      x.on('click', () => show(n.go && GO.test(n.go) ? n.go : 'home'));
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
  native: autoUpdater,
  ready: async () => void (await leave()),
  stay: () => {
    leaving = 'no';
    engine.start();
  },
});

const web = () => ({
  preload: join(here, 'preload.cjs'),
  sandbox: true,
  contextIsolation: true,
  nodeIntegration: false,
  webviewTag: false,
  spellcheck: false,
  devTools: !app.isPackaged,
  backgroundThrottling: !test,
  additionalArguments: [`--yakor-lang=${lang}`],
});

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
let fell = 0;
/** Пока страница грузится, слушать её некому: просьба перейти ждёт здесь. Из нескольких остаётся последняя. */
let loaded = false;
let next: Go | null = null;
function pass(): void {
  if (!loaded || !next) return;
  win?.webContents.send('go', next);
  next = null;
}
/** Куда можно перейти по просьбе страницы, окошка или уведомления. */
const GO = /^(home|certs|source:[\w-]{1,80}|log|set(?::(?:sites|updates))?|ask:[0-9A-F]{64})$/;
function show(go?: Go): void {
  pop?.hide();
  if (go) next = go;
  if (!win || win.isDestroyed()) {
    loaded = false;
    win = new BrowserWindow({
      width: 1000,
      height: 720,
      minWidth: 760,
      minHeight: 560,
      title: 'Yakor',
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 16, y: 18 },
      backgroundColor: '#00000000',
      show: false,
      webPreferences: web(),
    });
    win.once('ready-to-show', () => reveal());
    // Окно закрыли, а Yakor продолжает следить из строки меню.
    win.on('close', (e) => {
      if (leaving === 'go') return;
      e.preventDefault();
      const hide = () => {
        win?.hide();
        app.dock?.hide();
      };
      // Спрятать окно во весь экран нельзя: останется чёрный стол.
      if (!win?.isFullScreen()) return hide();
      win.once('leave-full-screen', hide);
      win.setFullScreen(false);
    });
    // Страница упала: пустое окно ничем не помочь, открываем новое. Второй раз подряд ждём просьбы человека.
    win.webContents.on('render-process-gone', () => {
      const seen = !!win?.isVisible();
      win?.destroy();
      win = null;
      if (leaving !== 'no' || !seen || Date.now() - fell < 60_000) return;
      fell = Date.now();
      show();
    });
    win.webContents.on('did-finish-load', () => {
      loaded = true;
      pass();
    });
    void win.loadURL(PAGE);
  } else {
    pass();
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
      webPreferences: web(),
    });
    pop.on('blur', () => pop?.hide());
    // ⌘W закрывает его насовсем, а обращаться к закрытому окну нельзя.
    pop.on('closed', () => (pop = null));
    void pop.loadURL(`${PAGE}#tray`);
  }
  const b = tray.getBounds();
  pop.setPosition(Math.round(b.x + b.width / 2 - 170), Math.round(b.y + b.height + 4));
  pop.show();
}

let was = '';
/** Точка у значка: человеку есть что сделать. Отменил сам или осталось открыть терминал — это не беда. */
function mark(s: Snapshot): void {
  if (!tray) return;
  const [first] = matters(s);
  const now = first && first.is !== 'off' && first.is !== 'fresh' ? 'mark' : 'plain';
  tray.setToolTip(tip(s, first));
  if (now === was) return;
  was = now;
  tray.setImage(trayIcon(now === 'mark'));
}
function tip(s: Snapshot, first: Matter | undefined): string {
  if (first?.is === 'lost') return t('tip.lost', { tool: first.tools[0]!.name });
  if (first) return t(first.is === 'deaf' ? 'tip.unread' : `tip.${first.is}`);
  return !s.ready ? 'Yakor' : t(yes(s).length ? 'tip.fine' : 'tip.none');
}
function trayIcon(marked: boolean) {
  const i = nativeImage.createFromPath(join(here, '../assets', marked ? 'trayMarkTemplate.png' : 'trayTemplate.png'));
  i.setTemplateImage(true);
  return i;
}

let login: boolean | null = null;
function applySettings(s: Snapshot): void {
  // Нечитаемые данные ничего не значат: ни «сертификатов нет», ни прежних настроек.
  if (!s.ready || s.damaged) return;
  updates.setAuto(s.settings.autoUpdate);
  // Запуск при входе нужен, только когда есть что поддерживать или доубрать.
  const want = s.settings.login && (s.mine || yes(s).length > 0);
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
          title: t('pick.title'),
          buttonLabel: t('pick.button'),
          properties: ['openFile'],
          filters: [{ name: t('pick.filter'), extensions: ['pem', 'crt', 'cer', 'der', 'cert'] }],
        })
      ).filePaths[0];
  return file ? engine.ask('addFile', { path: file }) : null;
});
ipcMain.handle('update', (e, a: UpdateAction) => {
  if (!mine(e)) throw new Error('Просьба отклонена');
  if (a === 'check') return updates.check();
  if (a === 'load') return updates.load();
  if (a === 'restart') return updates.restart();
  if (a === 'page') return shell.openExternal(`${HUB}/releases`);
  return undefined;
});
ipcMain.handle('update-state', (e) => (mine(e) ? updates.view : null));
ipcMain.on('open', (e, go: unknown) => {
  if (mine(e) && typeof go === 'string' && GO.test(go)) show(go as Go);
});
ipcMain.on('tray-size', (e, h: unknown) => {
  if (mine(e) && pop && typeof h === 'number' && h > 40) pop.setSize(340, Math.min(600, Math.ceil(h)));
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
          { role: 'about', label: t('menu.about') },
          { label: t('menu.updates'), enabled: app.isPackaged, click: () => { show('set:updates'); void updates.check(); } }, // prettier-ignore
          { type: 'separator' },
          { label: t('menu.settings'), accelerator: 'Cmd+,', click: go('set') },
          { type: 'separator' },
          { role: 'hide', label: t('menu.hide') },
          { role: 'hideOthers', label: t('menu.hideOthers') },
          { type: 'separator' },
          { role: 'quit', label: t('menu.quit') },
        ],
      },
      {
        label: t('menu.edit'),
        submenu: [
          { role: 'undo', label: t('menu.undo') },
          { role: 'redo', label: t('menu.redo') },
          { type: 'separator' },
          { role: 'cut', label: t('menu.cut') },
          { role: 'copy', label: t('menu.copy') },
          { role: 'paste', label: t('menu.paste') },
          { role: 'selectAll', label: t('menu.selectAll') },
        ],
      },
      {
        label: t('menu.view'),
        submenu: (
          [
            [t('nav.home'), 'home'],
            [t('nav.certs'), 'certs'],
            [t('nav.log'), 'log'],
          ] as const
        ).map(([label, g], i) => ({ label, accelerator: `Cmd+${i + 1}`, click: go(g) })),
      },
      {
        role: 'windowMenu',
        label: t('menu.window'),
        submenu: [
          { role: 'close', label: t('menu.close') },
          { role: 'minimize', label: t('menu.minimize') },
          { role: 'zoom', label: t('menu.zoom') },
        ],
      },
      {
        role: 'help',
        label: t('menu.help'),
        submenu: [{ label: t('menu.hub'), click: () => void shell.openExternal(HUB) }],
      },
    ]),
  );
}

app.on('second-instance', () => show());
app.on('activate', () => show());
app.on('window-all-closed', () => {});
/** ⌘Q ждёт, пока движок допишет начатое. */
app.on('before-quit', (e) => {
  if (leaving === 'go') return;
  // Обычная проверка выходу не мешает. Иначе и выключение Mac пришлось бы отменять.
  if (leaving === 'no' && !engine.changing) {
    leaving = 'go';
    return engine.kill();
  }
  e.preventDefault();
  void leave().then((mine) => mine && app.quit());
});

function menuBar(): void {
  tray = new Tray(trayIcon(false));
  tray.on('click', showTray);
  tray.on('right-click', () =>
    tray?.popUpContextMenu(
      Menu.buildFromTemplate([
        { label: t('tray.open'), click: () => show() },
        { label: t('menu.quitShort'), role: 'quit' },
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
    .then((x) => updates.start(x.settings.autoUpdate && !x.damaged))
    // Настройку не узнали: ищем выпуск, но без спроса не качаем. Когда узнаем, её применит applySettings.
    .catch(() => updates.start(false));
});
