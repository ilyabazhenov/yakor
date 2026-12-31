import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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
  await expect(page.getByText('Вы не подтвердили установку в macOS. Ничего не изменилось')).toBeVisible();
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
