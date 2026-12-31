import { mkdirSync, writeFileSync } from 'node:fs';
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

for (const scene of [
  'first',
  'ok',
  'bad',
  'wait',
  'queue',
  'gone',
  'source',
  'special',
  'left',
  'torn',
  'fresh',
  'fish',
])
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
      await shot('ask-other');
      await page.locator('[data-in=fp]').fill('AB'.repeat(32));
      await shot('ask-alarm');
      await page.getByRole('button', { name: word('alarm.again') }).click();
      await page.locator('[data-in=fp]').fill(known.c27.fp);
      await shot('ask-same');
      await page.keyboard.press('Enter');
      await page.locator('.yk-dlg .yk-eyebrow.is-ok').waitFor();
      await shot('ask-next');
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
        ['log', word('nav.log')],
      ] as const) {
        await page.locator('.yk-side').getByRole('button', { name: title }).click();
        await shot(name);
        if (name === 'certs') {
          await page.locator('.yk-group').last().click();
          await shot('repo');
        }
      }
    if (scene === 'ok') {
      await page
        .locator('.yk-side')
        .getByRole('button', { name: word('nav.set') })
        .click();
      for (const name of ['general', 'sites', 'updates', 'wipe'] as const) {
        await page
          .getByRole('dialog')
          .getByRole('button', { name: word(`set.${name}`) })
          .click();
        await shot(`set-${name}`);
      }
    }
  });

/** Снимки для сайта: npm run site:shots. Телефону нужна только суть экрана, целое окно там не прочесть. */
test('снимки: сайт', async ({ open }) => {
  mkdirSync(dir!, { recursive: true });
  const { page } = await open('bad');
  await expect(page.locator('h1').first()).toContainText('Java 21');
  await expect(page.getByText(word('ui.checking'), { exact: true }).first()).toBeHidden({ timeout: 20_000 });
  const cdp = await page.context().newCDPSession(page);
  const narrow = { width: 574, height: 560, deviceScaleFactor: 3 };
  await cdp.send('Emulation.setDeviceMetricsOverride', { ...narrow, mobile: false });
  // Заголовок на разных языках занимает от одной строки до трёх, поэтому низ ищем по кнопке под ним.
  const fix = await page
    .getByRole('button', { name: word('ui.fix'), exact: true })
    .first()
    .boundingBox();
  const TOP = 60;
  for (const [name, size, clip] of [
    ['window', { width: 1000, height: 720, deviceScaleFactor: 2 }, { x: 0, y: 0, width: 1000, height: 720 }],
    ['phone', narrow, { x: 208, y: TOP, width: 346, height: Math.round(fix!.y + fix!.height) + 16 - TOP }],
  ] as const) {
    await cdp.send('Emulation.setDeviceMetricsOverride', { ...size, mobile: false });
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.waitForTimeout(400);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 } });
      writeFileSync(`${dir}/${name}-${colorScheme}.png`, Buffer.from(data, 'base64'));
    }
  }
});
