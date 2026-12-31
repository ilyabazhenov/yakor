import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { tellIn } from '../src/i18n/index';
import { LANGS, type Lang } from '../src/shared/langs';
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
      if (own && box.right > innerWidth + 1) bad.push(`за краем ${say}`);
      if (/auto|scroll/.test(css.overflowX) && e.scrollWidth > e.clientWidth + 1) bad.push(`прокрутка вбок ${say}`);
      if (e.tagName === 'BUTTON' && own && !e.closest('.yk-tool-head, .yk-cert')) {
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
        if (pen.measureText(o.text).width > room) bad.push(`не влезло в списке языков: ${o.text}`);
    }
    return [...new Set(bad)];
  });

for (const lang of langs)
  for (const scene of ['bad', 'queue', 'gone', 'source', 'special', 'left'] as const)
    test(`${lang}: ${scene} — ничего не обрезано`, async ({ open }) => {
      const { page, app } = await open(scene, { YAKOR_TEST_LANG: lang });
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
        await tabs.first().click();
        if (scene === 'queue') {
          await page.locator('.yk-hero button').first().click();
          await page.locator('[data-in=fp]').waitFor();
          await page.locator('.yk-into button').click();
          await look(`${w}, согласие`);
          await page.locator('[data-in=fp]').fill('AB'.repeat(32));
          await look(`${w}, отпечатки разные`);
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
  await tab('History').click();
  await expect(page.locator('.yk-body')).toContainText('installed');
  expect(await page.locator('body').innerText()).not.toMatch(/[а-яё]/i);
  const saved = () => (JSON.parse(readFileSync(join(data, 'state.json'), 'utf8')) as { settings: object }).settings;
  await expect.poll(saved).toMatchObject({ lang: 'en' });
});
