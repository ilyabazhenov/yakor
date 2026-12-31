// Снимки приложения и картинки для ссылок. Запускаем, когда поменялся вид приложения, знак или заголовок.  npm run site:shots
// Только картинки для ссылок, без сборки приложения:  npm run site:shots -- og
// Только окна для README, из готовых снимков сайта:  npm run site:shots -- readme
// Нужны Chrome и cwebp (brew install webp). Файлы после этого посмотрите глазами: их хеши попадают в список разрешённых.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { css } from './build.mjs';
import { headline } from './home.mjs';
import { LANGS, speak } from './lang.mjs';
import { ic, mark, root } from './parts.mjs';

const run = (bin, args, env = {}) =>
  execFileSync(bin, args, {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
const tmp = mkdtempSync(join(tmpdir(), 'yakor-site-'));
const made = [];
const only = process.argv[2];
try {
  if (!only) {
    run(process.execPath, ['scripts/build.mjs', '--test']);
    for (const { id } of LANGS) {
      run('node_modules/.bin/playwright', ['test', 'shots', '-g', 'снимки: сайт'], {
        YAKOR_SHOTS: join(tmp, id),
        YAKOR_TEST_LANG: id,
      });
      mkdirSync(join(root, 'site/shots', id), { recursive: true });
      for (const [name, size] of [
        ['window', ['-resize', '1600', '1152']],
        ['phone', []],
      ])
        for (const theme of ['light', 'dark']) {
          const file = `site/shots/${id}/${name}-${theme}.webp`;
          run('cwebp', ['-quiet', '-q', '84', ...size, join(tmp, id, `${name}-${theme}.png`), '-o', file]);
          made.push(file);
        }
    }
  }

  const browser = await chromium.launch({ channel: 'chrome' });
  if (only !== 'readme') {
    // Картинка, которую чаты и соцсети показывают рядом со ссылкой. Размер 1200 × 630.
    run(process.execPath, ['site/build.mjs']);
    const card = (lang, title) =>
      `<!doctype html><html lang="${lang.tag}"><meta charset="utf-8"><style>${css(pathToFileURL(join(root, 'dist-site/fonts/')).href)}
.og{position:relative;width:1200px;height:630px;padding:72px;background:var(--bg-0)}
.og .mark{width:120px;height:120px;margin:-12px}
.og h1{margin-top:60px;font-size:78px;line-height:86px}
.og p{display:flex;gap:36px;margin-top:56px;font:500 32px/44px var(--font-mono)}
.og s{color:var(--danger);text-decoration-thickness:2px}
.og span{display:flex;align-items:center;gap:12px;color:var(--success)}
.og .ic{width:30px;height:30px}
.og div{position:absolute;right:72px;top:92px;color:var(--fg-muted);font:500 32px/44px var(--font-sans)}</style>
<body class="og">${mark}<div>Yakor · macOS</div><h1>${title}</h1><p><s>SELF_SIGNED_CERT_IN_CHAIN</s><span>${ic('check')}added 214 packages</span></p>`;
    const page = await browser.newPage({
      viewport: { width: 1200, height: 630 },
      colorScheme: 'light',
    });
    for (const lang of LANGS) {
      const t = speak(lang);
      const file = join(tmp, `${lang.id}.html`);
      writeFileSync(file, card(lang, headline(t)));
      await page.goto(pathToFileURL(file).href);
      await page.evaluate(async () => {
        await document.fonts.ready;
        // Немецкий и французский заголовки длиннее: уменьшаем, пока он не займёт три строки.
        const h1 = document.querySelector('h1');
        for (let px = 78; h1.offsetHeight > 270; px -= 2) h1.style.cssText = `font-size:${px}px;line-height:1.1`;
      });
      await page.screenshot({ path: join(root, `site/og/${lang.id}.png`) });
      made.push(`site/og/${lang.id}.png`);
    }
  }

  // Окно для README: GitHub не даёт стилей, поэтому скругление, кнопки окна и тень уже в картинке, фон прозрачный.
  if (only !== 'og') {
    const page = await browser.newPage({ viewport: { width: 1760, height: 1312 } });
    mkdirSync(join(root, 'docs/images'), { recursive: true });
    for (const id of ['en', 'ru'])
      for (const theme of ['light', 'dark']) {
        const shot = pathToFileURL(join(root, `site/shots/${id}/window-${theme}.webp`)).href;
        const html = join(tmp, 'window.html');
        writeFileSync(
          html,
          `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:64px 80px 96px}
div{position:relative;border-radius:24px;box-shadow:0 0 0 2px ${theme === 'dark' ? '#44433f' : '#d2d0ca'},0 24px 64px rgba(0,0,0,${theme === 'dark' ? 0.5 : 0.18})}
img{display:block;width:1600px;height:1152px;border-radius:24px}
p{position:absolute;left:26px;top:26px;display:flex;gap:16px;margin:0}
i{width:24px;height:24px;border-radius:50%;background:#ff5f57}i:nth-child(2){background:#febc2e}i:nth-child(3){background:#28c840}
</style><div><img src="${shot}"><p><i></i><i></i><i></i></p></div>`,
        );
        await page.goto(pathToFileURL(html).href);
        const png = join(tmp, 'window.png');
        await page.screenshot({ path: png, omitBackground: true });
        const file = `docs/images/window-${id}-${theme}.webp`;
        run('cwebp', ['-quiet', '-q', '88', png, '-o', file]);
        made.push(file);
      }
  }
  await browser.close();
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

const list = join(root, 'scripts/leaks-allowed.json');
const allowed = JSON.parse(readFileSync(list, 'utf8'));
for (const file of made)
  allowed[file] = createHash('sha256')
    .update(readFileSync(join(root, file)))
    .digest('hex');
writeFileSync(list, `${JSON.stringify(allowed, null, 2)}\n`);
console.log(`Готово, посмотрите их:\n  ${made.join('\n  ')}`);
