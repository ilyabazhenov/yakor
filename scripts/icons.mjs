// Иконки приложения и строки меню из SVG: npm run icons. Рисует сам Electron, лишних программ не нужно.
import { app, BrowserWindow } from 'electron';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ANCHOR = 'M8 6V14M5.5 7.5h5M2.5 9.5c0 3 2.5 4.75 5.5 4.75s5.5-1.75 5.5-4.75';
/** Значок строки меню: чёрный с прозрачностью, macOS красит его сама. Якорь почти во весь холст, вровень с соседями. */
const tray = (mark) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18" width="18" height="18"><g transform="translate(-0.28 -0.425) scale(1.16)" fill="none" stroke="#000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="${ANCHOR}"/><circle cx="8" cy="3.75" r="1.75"/></g>${mark ? '<circle cx="15.4" cy="2.6" r="2.6" fill="#000"/>' : ''}</svg>`;

// Ждать готовности на верхнем уровне нельзя: Electron начинает работу только после загрузки модуля.
app.dock?.hide();
void app
  .whenReady()
  .then(draw)
  .then(
    () => app.exit(0),
    (e) => {
      console.error(e);
      app.exit(1);
    },
  );

async function draw() {
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  await w.loadURL('data:text/html,<body></body>');
  async function png(svg, size, file) {
    const url = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
    const out = await w.webContents.executeJavaScript(`(async () => {
    const i = new Image(); i.src = ${JSON.stringify(url)}; await i.decode();
    const c = document.createElement('canvas'); c.width = c.height = ${size};
    c.getContext('2d').drawImage(i, 0, 0, ${size}, ${size});
    return c.toDataURL('image/png').split(',')[1];
  })()`);
    writeFileSync(file, Buffer.from(out, 'base64'));
  }
  const big = readFileSync('build/icon.svg', 'utf8');
  const small = readFileSync('build/icon-small.svg', 'utf8');
  const dir = join(mkdtempSync(join(tmpdir(), 'yakor-icon-')), 'icon.iconset');
  mkdirSync(dir);
  // Мельче 64 точек не кладём: macOS 26 ставит такую картинку на серую плитку, а без неё сама уменьшает большую.
  // Из 64 получаются значки в списках, поэтому рисунок там проще: огонёк без кольца.
  await png(small, 64, join(dir, 'icon_32x32@2x.png'));
  for (const s of [128, 256, 512]) {
    await png(big, s, join(dir, `icon_${s}x${s}.png`));
    await png(big, s * 2, join(dir, `icon_${s}x${s}@2x.png`));
  }
  execFileSync('iconutil', ['-c', 'icns', '-o', 'build/icon.icns', dir]);
  rmSync(join(dir, '..'), { recursive: true });
  mkdirSync('build/tray', { recursive: true });
  for (const [name, mark] of [
    ['trayTemplate', false],
    ['trayMarkTemplate', true],
  ]) {
    await png(tray(mark), 18, `build/tray/${name}.png`);
    await png(tray(mark), 36, `build/tray/${name}@2x.png`);
  }
}
