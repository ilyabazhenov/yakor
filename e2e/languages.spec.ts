import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { tellIn } from '../src/i18n/index';
import type { Key } from '../src/i18n/say';
import { LANGS, type Lang } from '../src/shared/langs';
import { from, make } from '../tests/support/certs';
import { expect, test } from './app';

const langs = (process.env.YAKOR_LANGS?.split(',') ?? Object.keys(LANGS)) as Lang[];

/**
 * Что обрезано или вылезло. Имена сертификатов, файлов и строки истории сокращаются нарочно:
 * полный текст есть в подсказке `title`, поэтому такие места не считаем.
 */
const cut = (page: Page) =>
  page.evaluate(() => {
    const bad: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>('body *')) {
      const box = e.getBoundingClientRect();
      if (!box.width || !box.height || e.closest('.sr-only, svg, select, input')) continue;
      const css = getComputedStyle(e);
      if (css.visibility === 'hidden') continue;
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
      const say = `${e.className || e.tagName}: ${e.textContent.trim().slice(0, 80)}`;
      if (own && css.overflowX !== 'visible' && css.overflowX !== 'auto' && e.scrollWidth > e.clientWidth + 1)
        if (!e.closest('[title]')) bad.push(`обрезано ${say}`);
      if (e.matches('.yk-name') && !own && e.scrollWidth > e.clientWidth + 1 && !e.closest('[title]'))
        bad.push(`обрезано ${say}`);
      if (e.matches('.yk-bar') && e.scrollWidth > e.clientWidth + 1) bad.push(`не влезла полоса ${say}`);
      if (own && box.right > innerWidth + 1) bad.push(`за краем ${say}`);
      if (/auto|scroll/.test(css.overflowX) && e.scrollWidth > e.clientWidth + 1) bad.push(`прокрутка вбок ${say}`);
      if (e.tagName === 'BUTTON' && own && !e.closest('.yk-tool-head, .yk-cert, .yk-group')) {
        const text = document.createRange();
        text.selectNodeContents(e);
        const t = text.getBoundingClientRect();
        if (t.left < box.left - 1 || t.right > box.right + 1 || t.height > box.height + 1) bad.push(`не влезло ${say}`);
      }
    }
    const pick = document.querySelector<HTMLSelectElement>('[data-in=lang]');
    if (pick) {
      const pen = document.createElement('canvas').getContext('2d')!;
      pen.font = getComputedStyle(pick).font;
      const room = pick.clientWidth - 12 - 32;
      for (const o of pick.options)
        if (pen.measureText(o.text).width > room)
          bad.push(`не влезло в списке языков: ${o.text}, ${pen.measureText(o.text).width} из ${room}`);
    }
    return [...new Set(bad)];
  });

for (const lang of langs)
  for (const scene of ['bad', 'queue', 'gone', 'source', 'special', 'left'] as const)
    test(`${lang}: ${scene} — ничего не обрезано`, async ({ open }) => {
      const { page, app, known } = await open(scene, { YAKOR_TEST_LANG: lang });
      const busy = page.getByText(tellIn(lang, { k: 'ui.checking' }), { exact: true }).first();
      await expect(busy).toBeHidden({ timeout: 20_000 });
      await expect(page.locator('html')).toHaveAttribute('lang', new RegExp(`^${lang}`));
      const bad: string[] = [];
      const look = async (where: string) => bad.push(...(await cut(page)).map((x) => `${where} — ${x}`));
      for (const [w, h] of [
        [1000, 720],
        [760, 560],
      ] as const) {
        await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0]!.setSize(s[0]!, s[1]!), [w, h]);
        await expect.poll(() => page.evaluate(() => innerWidth)).toBe(w);
        const tabs = page.locator('.yk-side nav button');
        for (let i = 0; i < (await tabs.count()); i++) {
          await tabs.nth(i).click();
          await look(`${w}, раздел ${i + 1}`);
          // Открыта всегда одна строка: щелчок по следующей закрывает прошлую.
          for (const row of await page.locator('.yk-tool-head').all()) {
            await row.click();
            await look(`${w}, раздел ${i + 1}, строка`);
          }
        }
        await tabs.nth(1).click();
        for (const repo of await page.locator('.yk-group').all()) {
          await repo.click();
          await look(`${w}, репозиторий`);
        }
        await page.locator('.yk-foot .hx-nav-row').last().click();
        for (const row of await page.locator('.hx-set-item').all()) {
          await row.click();
          await look(`${w}, настройки, ${await row.innerText()}`);
        }
        await page.keyboard.press('Escape');
        await tabs.first().click();
        if (scene === 'queue') {
          await page.locator('.yk-hero button').first().click();
          await page.locator('[data-in=fp]').waitFor();
          await look(`${w}, сверка`);
          const field = page.locator('[data-in=fp]');
          for (const typed of ['?', 'AB', 'AB'.repeat(20), 'AB'.repeat(33), `yakor-${'AB'.repeat(32)}`]) {
            await field.fill(typed);
            await look(`${w}, ответ на «${typed}»`);
          }
          await field.fill(known.c24.fp);
          await look(`${w}, отпечаток соседа`);
          await field.fill('AB'.repeat(32));
          await page.getByRole('alertdialog').waitFor();
          await look(`${w}, тревога`);
          await page.keyboard.press('Escape');
          await page.locator('[data-in=fp]').waitFor({ state: 'detached' });
        }
      }
      // Окошко у значка: своя страница, шириной 340.
      await page.setViewportSize({ width: 340, height: 420 });
      await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0]!.loadURL('yakor://app/index.html#tray'),
      );
      await page.reload();
      await page.getByText(tellIn(lang, { k: 'tray.open' })).waitFor();
      await look('окошко');
      expect(await page.locator('.yk-pop').evaluate((e) => e.clientWidth)).toBe(340);
      if (process.env.YAKOR_SHOTS)
        await page.screenshot({ path: `${process.env.YAKOR_SHOTS}/tray-${lang}-${scene}.png` });
      expect(bad).toEqual([]);
    });

/** Тестовая сборка не обновляется, поэтому состояние обновления присылаем сами. */
for (const lang of langs)
  test(`${lang}: обновление в узком окне — ничего не обрезано`, async ({ open }) => {
    const { page, app } = await open('ok', { YAKOR_TEST_LANG: lang });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(760, 560));
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(760);
    await page.locator('.yk-foot .hx-nav-row').last().click();
    await page.locator('.hx-set-item').nth(2).click();
    const bad: string[] = [];
    for (const phase of ['found', 'ready', 'offline', 'failed', 'forged', 'latest']) {
      await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows()[0]!.webContents.send('updated', u), {
        phase,
        version: '0.1.0',
        next: '0.2.0',
      });
      const buttons = page.locator('.yk-upd > .hx-btn');
      await expect(buttons).toHaveCount(phase === 'failed' ? 2 : 1);
      // Слово, которое шире своей колонки, режется посередине.
      expect(await page.locator('.yk-upd > .yk-cell').evaluate((e) => e.clientWidth)).toBeGreaterThan(150);
      bad.push(...(await cut(page)).map((x) => `${phase} — ${x}`));
      if (process.env.YAKOR_SHOTS)
        await page.screenshot({ path: `${process.env.YAKOR_SHOTS}/update-${lang}-${phase}.png` });
    }
    expect(bad).toEqual([]);
  });

for (const lang of langs)
  test(`${lang}: файл не подошёл и поиск корня — ничего не обрезано`, async ({ open }) => {
    const { page, app, willPick, known } = await open('find', { YAKOR_TEST_LANG: lang });
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(760, 560));
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(760);
    // Окно появляется плавно: на снимке оно бы просвечивало.
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: lang === 'en' ? 'dark' : 'light' });
    const word = (k: Key) => tellIn(lang, { k });
    const button = (k: Key) => page.getByRole('button', { name: word(k), exact: true });
    const bad: string[] = [];
    const look = async (name: string) => {
      bad.push(...(await cut(page)).map((x) => `${name} — ${x}`));
      // Цвета и кнопки меняются плавно: снимок раньше времени показывает прошлое состояние.
      if (process.env.YAKOR_SHOTS) {
        await page.waitForTimeout(250);
        await page.screenshot({ path: `${process.env.YAKOR_SHOTS}/find-${lang}-${name}.png` });
      }
    };
    const ca = make({ name: 'Romashka Corporate Root Certification Authority G2' });
    const san = 'confluence-and-other-services.moscow.romashka-corporation.test';
    const far = 'pki-distribution.moscow.romashka-corporation.test';
    const aia = [`http://${far}/aia/issuing/romashka-root-g2.crt`, `http://backup.${far}:9080/aia/cert`];
    const files = {
      early: make({ days: [from(5), from(9)] }),
      expired: make({ days: [from(-9), from(-5)] }),
      weak: make({ key: ['-algorithm', 'RSA', '-pkeyopt', 'rsa_keygen_bits:1024'] }),
      unsure: make({ key: ['-algorithm', 'EC', '-pkeyopt', 'ec_paramgen_curve:secp256k1'] }),
      damaged: { pem: ca.pem.replace(/\n.{20}/, '\n') },
      letter: make({ name: 'Portal', san, ca: false, by: ca }),
      self: make({ name: 'Portal', san: `${'a'.repeat(63)}.${'b'.repeat(63)}.test`, ca: false }),
      ask: make({ name: 'Portal', san, ca: false, by: ca, aia }),
    };
    await look('first');
    await button('find.link').click();
    await look('form');
    await page.keyboard.press('Escape');
    await button('ui.connect').click();
    await page.locator('[data-in=addr]').waitFor();
    await look('connect');
    await page.keyboard.press('Escape');
    for (const [kind, { pem }] of Object.entries(files)) {
      const was = await page.locator('.yk-lead').allInnerTexts();
      await willPick(pem);
      if (was.length && !(await button('wrong.other').isVisible())) await page.keyboard.press('Escape');
      await ((await button('wrong.other').isVisible()) ? button('wrong.other') : button('home.pick')).first().click();
      await expect(page.locator('.yk-dlg .yk-lead')).not.toHaveText(was[0] ?? '');
      await look(kind);
    }
    await button('find.write').click();
    await expect(page.locator('.yk-letter')).toBeVisible();
    await look('ask-letter');
    await page.keyboard.press('Escape');
    for (const [name, url] of [
      ['silent', 'https://127.0.0.1:1'],
      ['wrong', 'http://a.test'],
      ['public', known.sites.public],
    ] as const) {
      await button('find.link').click();
      await page.locator('[data-in=find]').fill(url);
      await page.keyboard.press('Enter');
      await page
        .locator(name === 'public' ? '.yk-chain' : '.yk-find-says .is-attn, .yk-find-says .is-error')
        .first()
        .waitFor();
      await look(name);
      await page.keyboard.press('Escape');
    }
    // Найденный корень: строка над заголовком и своя подсказка в сверке.
    await button('find.link').click();
    await page.locator('[data-in=find]').fill(known.sites.mac);
    await page.keyboard.press('Enter');
    await page.locator('[data-in=fp]').waitFor();
    await look('found');
    await button('find.write').click();
    await look('plea');
    await button('find.back').click();
    await page.locator('[data-in=fp]').fill('AB'.repeat(32));
    await page.getByRole('alertdialog').waitFor();
    await look('alarm');
    await button('ask.later').click();
    await willPick(make({ name: 'Romashka Corporate Root Certification Authority G3' }).pem);
    await page.locator('.yk-side button').nth(1).click();
    await page.getByRole('button', { name: word('certs.add') }).click();
    await button('home.pick').click();
    await button('ask.bare').waitFor();
    await look('soft');
    await button('ask.bare').click();
    await look('bare');
    await page.keyboard.press('Escape');
    await look('list');
    await page.getByRole('button', { name: word('certs.add') }).click();
    await button('find.link').click();
    await page.locator('[data-in=find]').fill(known.sites.trust);
    await page.keyboard.press('Enter');
    await button('ask.yes').waitFor();
    await look('known');
    expect(bad).toEqual([]);
  });

test('язык меняется сразу, вместе с историей, и остаётся после перезапуска', async ({ open }) => {
  const { page, app, data } = await open('ok');
  const tab = (name: string) => page.locator('.yk-side').getByRole('button', { name });
  await tab('Настройки').click();
  const pick = page.locator('[data-in=lang]');
  await expect(pick.locator('option').first()).toHaveText('Как в macOS: Русский');
  await pick.selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(pick.locator('option').first()).toHaveText('Same as macOS: Русский');
  // Меню и подпись значка живут в main и меняются вместе с окном.
  const menu = () =>
    app.evaluate(({ Menu }) => Menu.getApplicationMenu()!.items.flatMap((i) => i.submenu!.items.map((x) => x.label)));
  await expect.poll(menu).toContain('Quit Yakor');
  await page.keyboard.press('Escape');
  await tab('History').click();
  await expect(page.locator('.yk-body')).toContainText('installed');
  expect(await page.locator('body').innerText()).not.toMatch(/[а-яё]/i);
  const saved = () => (JSON.parse(readFileSync(join(data, 'state.json'), 'utf8')) as { settings: object }).settings;
  await expect.poll(saved).toMatchObject({ lang: 'en' });
});
