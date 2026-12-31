import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { from, make } from '../tests/support/certs';
import { expect, test } from './app';

const MER = 'git@bitbucket.org:meridian/ca-certificates.git';

test('от первого запуска до доверия, отмена и возврат', async ({ open }) => {
  const { page, known } = await open('first');
  await page.getByRole('button', { name: 'Подключить репозиторий' }).click();
  await expect(page.locator('[data-in=addr]')).toBeFocused();
  await page.locator('[data-in=addr]').fill('не адрес');
  await expect(page.getByText('Это не похоже на адрес репозитория')).toBeVisible();
  await page.locator('[data-in=addr]').fill(MER);
  await expect(page.getByText('Доступ есть, найдено 3 сертификата')).toBeVisible();
  await expect(page.getByText('Файл old-server.p12 пропущен')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Подтвердите 3 сертификата' })).toBeVisible();

  await page.getByRole('button', { name: 'Посмотреть первый' }).click();
  const install = page.getByRole('button', { name: 'Установить', exact: true });
  await expect(install).toHaveAttribute('aria-disabled', 'true');
  // До сверки отпечатка на экране нет: списать его отсюда нельзя.
  expect(await page.content()).not.toContain(known.c27.fp.slice(0, 4) + '</span>');
  await page.locator('[data-in=fp]').fill(known.c24.fp);
  await expect(page.getByText('Отпечатки разные')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(install).toHaveAttribute('aria-disabled', 'true');
  await page.locator('[data-in=fp]').fill(`SHA256 Fingerprint=${known.c27.fp.match(/../g)!.join(':')}`);
  await expect(page.getByText('Отпечатки совпали')).toBeVisible();
  await install.click();
  await expect(page.getByText('Meridian Root CA 2027 установлен')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ещё 2 сертификата ждут подтверждения' })).toBeVisible();
  expect(readFileSync(join(known.home, '.zshenv'), 'utf8')).toContain('# Yakor');

  await page.getByRole('status').getByRole('button', { name: 'Отменить' }).click();
  await expect(page.getByRole('heading', { name: 'Подтвердите 3 сертификата' })).toBeVisible();
  expect(existsSync(join(known.home, '.zshenv'))).toBe(false);
});

test('неподходящий файл: окно говорит, что в нём и что нужно, и даёт выбрать другой', async ({ open }) => {
  const { page, willPick } = await open('first');
  const ca = make({ name: 'Romashka Issuing CA' });
  const site = 'portal.romashka.test';
  await willPick(make({ name: site, san: site, ca: false, by: ca }).pem);
  const pick = page.getByRole('button', { name: 'Выбрать файл' });
  await pick.click();
  const box = page.getByRole('dialog', { name: 'Нужен другой сертификат' });
  await expect(box).toContainText(`В файле сертификат сайта ${site}.`);
  await expect(box).toContainText('Romashka Issuing CA');
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  await expect(pick).toBeFocused();

  await pick.click();
  const other = box.getByRole('button', { name: 'Выбрать другой файл' });
  // Передумал: объяснение на месте.
  await willPick(null);
  await other.click();
  await expect(box).toContainText(site);
  await willPick(make({ name: 'Old Root', days: [from(-9), from(-2)] }).pem);
  await other.click();
  await expect(box).toContainText('Сертификат истёк');
  await expect(box).toContainText('Old Root');
  await willPick(ca.pem);
  await other.click();
  await expect(page.getByRole('dialog', { name: 'Установить Romashka Issuing CA?' })).toBeVisible();
  await expect(page.locator('[data-in=fp]')).toBeFocused();
  await expect(box).toBeHidden();
});

test('отказ в окне macOS и отмена из Yakor ничего не меняют', async ({ open }) => {
  const { page, known, order } = await open('queue');
  await page.getByRole('button', { name: 'Посмотреть первый' }).click();
  await order('deny');
  await page.locator('[data-in=fp]').fill(known.c27.fp);
  await page.keyboard.press('Enter');
  await expect(page.getByText('Вы не подтвердили установку в macOS. Ничего не изменилось')).toBeVisible();
  await order('allow');
  await order('hang');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Подтвердите в окне macOS')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Вы отменили установку. Ничего не изменилось')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  // Фокус возвращается на кнопку, с которой открыли окно.
  await expect(page.getByRole('button', { name: 'Посмотреть первый' })).toBeFocused();
});

test('поломка: исправить, отменить, настроить снова', async ({ open }) => {
  const { page } = await open('bad');
  await expect(page.getByRole('heading', { name: 'Java 21 не доверяет сертификатам компании' })).toBeVisible();
  await page.getByRole('button', { name: 'Исправить' }).click();
  await expect(page.getByText('Java 21 снова доверяет сертификатам')).toBeVisible();
  await page.getByRole('status').getByRole('button', { name: 'Отменить' }).click();
  // Новый сертификат ещё ждёт, поэтому отменённое видно в строке инструмента.
  await expect(page.locator('.yk-tool', { hasText: 'Java 21' }).getByText('Не настроен')).toBeVisible();
  await page.locator('.yk-tool', { hasText: 'Java 21' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Настроить снова' }).click();
  await expect(page.getByText('Java 21 снова доверяет сертификатам')).toBeVisible();
});

test('поломку замечает сам, пока окно открыто', async ({ open }) => {
  const { page, order } = await open('ok');
  await expect(page.getByRole('heading', { name: 'Всё на месте' })).toBeVisible({ timeout: 15_000 });
  await order('break');
  await expect(page.getByRole('heading', { name: 'Homebrew не доверяет сертификатам компании' })).toBeVisible();
});

test('убрать всё и вернуть', async ({ open }) => {
  const { page, known } = await open('ok');
  await page.locator('.yk-side').getByRole('button', { name: 'Настройки' }).click();
  await page.getByRole('button', { name: 'Убрать всё' }).click();
  await expect(page.getByText('Yakor убрал всё, что добавлял')).toBeVisible();
  expect(existsSync(join(known.home, '.zshenv'))).toBe(false);
  await page.getByRole('status').getByRole('button', { name: 'Вернуть' }).click();
  await page.locator('.yk-side').getByRole('button', { name: 'Обзор' }).click();
  await expect(page.getByRole('heading', { name: 'Подтвердите 4 сертификата' })).toBeVisible();
});

test('источник отключается, установленное остаётся', async ({ open }) => {
  const { page } = await open('ok');
  await page.locator('.yk-side').getByRole('button', { name: 'Источники' }).click();
  await page.locator('.yk-tool-head').first().click();
  await page.getByRole('button', { name: 'Отключить' }).click();
  await expect(page.locator('.yk-tool-head')).toHaveCount(1);
  await page.locator('.yk-side').getByRole('button', { name: 'Сертификаты' }).click();
  await expect(page.locator('.yk-cert')).toHaveCount(4);
});

test('страница заперта', async ({ open }) => {
  const { page, app } = await open('queue');
  const r = await page.evaluate(async () => {
    const ask = window.yakor.ask as unknown as (t: string, b: unknown) => Promise<unknown>;
    const no = (p: Promise<unknown>) =>
      p.then(
        () => 'пустили',
        () => 'нет',
      );
    return {
      node: typeof (globalThis as { require?: unknown }).require,
      file: await no(ask('addFile', { path: '/etc/hosts' })),
      idle: await no(ask('idle', null)),
      extra: await no(ask('fix', { all: true })),
      proto: await no(ask('__proto__', null)),
      net: await no(fetch('https://example.com')),
      disk: await no(fetch('file:///etc/hosts').then((x) => x.text())),
      up: await fetch('yakor://app/..%2f..%2fpackage.json').then(
        (x) => x.status,
        () => 'нет',
      ),
      popup: window.open('https://example.com') === null,
    };
  });
  expect(r).toEqual({
    node: 'undefined',
    file: 'нет',
    idle: 'нет',
    extra: 'нет',
    proto: 'нет',
    net: 'нет',
    disk: 'нет',
    up: 'нет',
    popup: true,
  });
  await page.evaluate(() => (location.href = 'https://example.com'));
  await page.waitForTimeout(300);
  expect(page.url()).toBe('yakor://app/index.html');
  const prefs = await app.evaluate(({ BrowserWindow }) =>
    (
      BrowserWindow.getAllWindows()[0]!.webContents as unknown as { getLastWebPreferences(): Record<string, unknown> }
    ).getLastWebPreferences(),
  );
  expect(prefs).toMatchObject({ sandbox: true, contextIsolation: true, nodeIntegration: false });
});

test('в узком окне ничего не вылезает, с клавиатуры всё доступно', async ({ open }) => {
  const { page, app } = await open('ok');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(760, 560));
  for (const title of ['Обзор', 'Сертификаты', 'Источники', 'История', 'Настройки']) {
    await page.locator('.yk-side').getByRole('button', { name: title }).click();
    const wide = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.yk-body, .yk-detail, .yk-master-list')]
        .filter((e) => e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.className),
    );
    expect(wide, title).toEqual([]);
  }
  await page.locator('.yk-side').getByRole('button', { name: 'Сертификаты' }).click();
  await page.locator('.yk-cert').first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.yk-cert').nth(1)).toBeFocused();
  await expect(page.locator('.yk-detail h1')).toHaveText('Meridian Root CA 2024');
});

test('окошко у значка: что случилось и одно действие', async ({ open }) => {
  const { page, app } = await open('bad');
  await expect(page.getByRole('heading', { name: 'Java 21 не доверяет' })).toBeVisible();
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0]!;
    w.setSize(760, 560);
    return w.loadURL('yakor://app/index.html#tray');
  });
  await page.reload();
  await expect(page.getByText('Java 21 не доверяет сертификатам')).toBeVisible();
  await expect(page.getByText('Meridian Root CA 2027 ждёт решения')).toBeVisible();
  if (process.env.YAKOR_SHOTS)
    await page.screenshot({
      path: `${process.env.YAKOR_SHOTS}/tray.png`,
      clip: { x: 0, y: 0, width: 340, height: 260 },
    });
  await page.getByRole('button', { name: 'Исправить' }).click();
  await expect(page.getByText('Java 21 не доверяет сертификатам')).toBeHidden();
});

test('пока идёт установка, окно согласия не закрыть из меню', async ({ open }) => {
  const { page, app, order, known } = await open('queue');
  await page.getByRole('button', { name: 'Посмотреть первый' }).click();
  const title = await page.getByRole('dialog').getByRole('heading').first().textContent();
  const first = [known.c27, known.c24, known.c12, known.vos];
  await order('hang');
  const field = page.locator('[data-in="fp"]');
  for (const c of first) {
    await field.fill(c.fp);
    if (await page.getByText('Отпечатки совпали').isVisible()) break;
  }
  await page.getByRole('button', { name: 'Установить', exact: true }).click();
  await expect(page.getByText('Подтвердите в окне macOS').last()).toBeVisible();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.send('go', 'log'));
  await expect(page.getByRole('dialog').getByRole('heading').first()).toHaveText(title!);
  await page.getByRole('button', { name: 'Отменить' }).click();
  await expect(page.getByText('Вы не подтвердили установку')).toBeVisible();
});

test('после исправления фокус переходит на заголовок', async ({ open }) => {
  const { page } = await open('bad');
  const fix = page.getByRole('button', { name: 'Исправить' });
  await fix.focus();
  await page.keyboard.press('Enter');
  await expect(fix).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('H1');
});

test('⌘Q во время обычной проверки закрывает сразу', async ({ open }) => {
  const { app } = await open('ok');
  const at = Date.now();
  const gone = new Promise<void>((ok) => app.process().once('exit', () => ok()));
  await app.evaluate(({ app: a }) => a.quit()).catch(() => {});
  await gone;
  expect(Date.now() - at).toBeLessThan(4000);
});

test('сертификатов уже нет, а остаток есть: видно, где он и какой командой убрать', async ({ open }) => {
  const { page, app } = await open('left');
  await expect(page.getByRole('heading', { name: 'Один вопрос Yakor не решит сам' })).toBeVisible();
  await page.getByRole('button', { name: 'Homebrew wget' }).click();
  await expect(page.locator('.yk-cmd')).toContainText('sudo sed');
  await expect(page.getByRole('button', { name: 'Скопировать команду' })).toBeVisible();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.loadURL('yakor://app/index.html#tray'));
  await page.reload();
  await expect(page.getByText('Сертификат остался')).toBeVisible();
});

test('macOS доверяет без согласия: видно и убирается одной кнопкой', async ({ open }) => {
  const { page } = await open('torn');
  await expect(page.getByRole('heading', { name: 'Один вопрос Yakor не решит сам' })).toBeVisible();
  await page.getByRole('button', { name: 'Связка ключей' }).click();
  await expect(page.getByText('macOS доверяет Meridian Root CA 2012')).toBeVisible();
  await page.getByRole('button', { name: 'Убрать', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Всё на месте' })).toBeVisible();
});

test('репозиторий не читается: видно у значка, а пропущенные файлы — в источнике', async ({ open }) => {
  const { page, app } = await open('source');
  await expect(page.getByRole('heading', { name: 'Нет доступа к репозиторию' })).toBeVisible();
  await page.locator('.yk-side').getByRole('button', { name: 'Источники' }).click();
  await page.getByRole('button', { name: /^Meridian/ }).click();
  await expect(page.getByText('old-server.p12 (в файле может быть закрытый ключ)')).toBeVisible();
  if (process.env.YAKOR_SHOTS) await page.screenshot({ path: `${process.env.YAKOR_SHOTS}/skipped.png` });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.loadURL('yakor://app/index.html#tray'));
  await page.reload();
  await expect(page.getByText('Репозиторий не читается')).toBeVisible();
  if (process.env.YAKOR_SHOTS)
    await page.screenshot({
      path: `${process.env.YAKOR_SHOTS}/deaf.png`,
      clip: { x: 0, y: 0, width: 340, height: 220 },
    });
});
