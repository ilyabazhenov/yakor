import { mkdirSync } from 'node:fs';
import { tellIn } from '../src/i18n/index';
import { say, type Key } from '../src/i18n/say';
import { isLang } from '../src/shared/langs';
import { expect, test } from './app';

/** Снимки экранов для просмотра глазами: YAKOR_SHOTS=папка npm run e2e. Язык задаёт YAKOR_TEST_LANG. */
const dir = process.env.YAKOR_SHOTS;
test.skip(!dir, 'нужна папка для снимков');
const asked = process.env.YAKOR_TEST_LANG;
const lang = isLang(asked) ? asked : 'ru';
const word = (k: Key) => tellIn(lang, say(k as 'nav.home'));

for (const scene of ['first', 'ok', 'bad', 'wait', 'queue', 'gone', 'source', 'special', 'left', 'torn'])
  test(`снимки: ${scene}`, async ({ open }) => {
    mkdirSync(dir!, { recursive: true });
    const { page, known } = await open(scene);
    const shot = async (name: string) => {
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        // Цвета меняются плавно: снимок раньше времени показывает смесь двух тем.
        await page.waitForTimeout(350);
        await page.screenshot({ path: `${dir}/${scene}-${name}-${colorScheme}.png` });
      }
    };
    await expect(page.getByText(word('ui.checking'), { exact: true }).first()).toBeHidden({ timeout: 20_000 });
    await shot('home');
    if (scene === 'first') {
      await page.getByRole('button', { name: word('ui.connect') }).click();
      await page.locator('[data-in=addr]').fill('git@bitbucket.org:meridian/ca-certificates.git');
      await page.locator('.yk-under .is-ok').waitFor();
      await shot('add');
      await page.locator('[data-in=addr]').fill('git@bitbucket.org:nobody/nothing.git');
      await page.getByText(word('repo.denied')).waitFor();
      await shot('add-denied');
    }
    if (scene === 'queue') {
      await page.getByRole('button', { name: word('home.lookFirst') }).click();
      await shot('ask');
      await page.locator('[data-in=fp]').fill(known.c24.fp);
      await shot('ask-diff');
    }
    if (scene === 'special' || scene === 'bad') {
      await page.locator('.yk-tool-head').nth(1).click();
      await shot('tool');
    }
    if (scene === 'torn') {
      await page.locator('.yk-tool-head').first().click();
      await shot('tool');
    }
    if (scene === 'left') {
      await page.locator('.yk-tool-head').last().click();
      await shot('tool');
    }
    if (scene === 'ok' || scene === 'bad' || scene === 'gone' || scene === 'source')
      for (const [name, title] of [
        ['certs', word('nav.certs')],
        ['sources', word('nav.sources')],
        ['log', word('nav.log')],
        ['set', word('nav.set')],
      ] as const) {
        await page.locator('.yk-side').getByRole('button', { name: title }).click();
        if (name === 'sources') await page.locator('.yk-tool-head').last().click();
        await shot(name);
      }
  });
