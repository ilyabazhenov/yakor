import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { from, make } from '../tests/support/certs';
import type { Page } from '@playwright/test';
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
  await expect(page.getByRole('heading', { name: 'Сверьте 3 сертификата' })).toBeVisible();

  await page.getByRole('button', { name: 'Сверить первый' }).click();
  const install = page.getByRole('button', { name: 'Установить', exact: true });
  await expect(install).toHaveAttribute('aria-disabled', 'true');
  await page.locator('[data-in=fp]').fill(`SHA256 Fingerprint=${known.c27.fp.match(/../g)!.join(':')}`);
  await expect(page.getByText('Отпечатки совпали')).toBeVisible();
  await install.click();
  // Следующий идёт сразу, а «Позже» закрывает всё.
  await expect(page.getByText('Meridian Root CA 2027 установлен')).toBeVisible();
  await expect(page.getByText('Сертификат 2 из 3')).toBeVisible();
  await expect(page.locator('[data-in=fp]')).toHaveValue('');
  await page.getByRole('button', { name: 'Позже' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Ещё 2 сертификата ждут сверки' })).toBeVisible();
  expect(readFileSync(join(known.home, '.zshenv'), 'utf8')).toContain('# Yakor');

  await page.locator('.yk-side').getByRole('button', { name: 'История' }).click();
  await page.locator('.yk-ev', { hasText: 'установлен' }).getByRole('button', { name: 'Отменить' }).click();
  await page.locator('.yk-side').getByRole('button', { name: 'Обзор' }).click();
  await expect(page.getByRole('heading', { name: 'Сверьте 3 сертификата' })).toBeVisible();
  expect(existsSync(join(known.home, '.zshenv'))).toBe(false);
});

test('«Добавить»: повтор после VPN и файл из того же окна', async ({ open }) => {
  const { page, order, willPick } = await open('ok');
  await page.locator('.yk-side').getByRole('button', { name: 'Сертификаты' }).click();
  await page.getByRole('button', { name: 'Добавить' }).click();
  const field = page.locator('[data-in=addr]');
  await field.fill('не адрес');
  // Неверный адрес повторять незачем.
  await expect(page.getByRole('button', { name: 'Подключить', exact: true })).toHaveAttribute('aria-disabled', 'true');
  await order('down');
  await field.fill(MER);
  await expect(page.getByRole('button', { name: 'Повторить' })).toBeVisible();
  await order('up');
  await field.press('Enter');
  await expect(page.getByText('Доступ есть, найдено 3 сертификата')).toBeVisible();
  await willPick(null);
  await page.getByRole('button', { name: 'Выбрать файл' }).click();
  await expect(field).toBeVisible();
  await willPick(make({ name: 'Lab Root CA' }).pem);
  await page.getByRole('button', { name: 'Выбрать файл' }).click();
  await expect(page.getByRole('heading', { name: 'Сверьте Lab Root CA' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});

/** Всё, что человек может прочесть или списать с экрана. */
const shown = (page: Page) =>
  page.evaluate(() =>
    [document.body.innerText, ...[...document.querySelectorAll('[title], [aria-label]')].map((e) => e.outerHTML)]
      .join(' ')
      .replace(/[^0-9a-f]/gi, '')
      .toUpperCase(),
  );
const chunks = (fp: string) => Array.from({ length: 57 }, (_, i) => fp.slice(i, i + 8));

test('сверку не обойти: настоящего отпечатка на экране нет, а начало не подсказывает', async ({ open }) => {
  const { page, known } = await open('queue');
  await page.getByRole('button', { name: 'Сверить первый' }).click();
  const field = page.locator('[data-in=fp]');
  const install = page.getByRole('button', { name: 'Установить', exact: true });
  const { fp } = known.c27;
  const flip = (s: string) => s.replace(/./g, (c) => (c === '0' ? '1' : '0'));
  const secret = async (typed: string) => {
    const on = await shown(page);
    for (const x of chunks(fp)) if (!typed.includes(x)) expect(on, `после «${typed}»`).not.toContain(x);
  };
  await secret('');
  const says: unknown[] = [];
  for (const start of [fp.slice(0, 20), flip(fp.slice(0, 20))]) {
    await field.fill(start);
    await expect(page.getByText('Введено 20 из 64 знаков')).toBeVisible();
    says.push([await page.locator('.yk-dlg').innerText(), await field.getAttribute('aria-invalid')]);
    await secret(start);
  }
  expect(says[0]).toEqual(says[1]);
  for (const [typed, answer] of [
    ['это не отпечаток', 'Это не похоже на отпечаток'],
    [fp.slice(0, 40), 'это SHA-1'],
    [`${fp}AB`, 'Введено 66'],
    [`keytool -delete -cacerts -alias yakor-${fp.toLowerCase()}`, 'Это из команды Yakor'],
    [known.c24.fp, 'Это отпечаток другого сертификата: Meridian Root CA 2024. Он тоже ждёт сверки'],
  ] as const) {
    await field.fill(typed);
    await expect(page.getByText(answer)).toBeVisible();
    await expect(install).toHaveAttribute('aria-disabled', 'true');
    await secret(typed.toUpperCase());
  }
  // К соседу переходим с пустым полем: его отпечаток надо ввести заново.
  await page.getByRole('button', { name: 'Сверить его' }).click();
  await expect(page.getByRole('dialog', { name: 'Сверьте Meridian Root CA 2024' })).toBeVisible();
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
});

test('чужой отпечаток — тревога: Enter ничего не решает, «Не доверять» отклоняет', async ({ open }) => {
  const { page, known } = await open('queue');
  const fake = '0'.repeat(64);
  await page.getByRole('button', { name: 'Сверить первый' }).click();
  const field = page.locator('[data-in=fp]');
  await field.fill(fake);
  const alarm = page.getByRole('alertdialog', { name: 'Отпечаток не совпал' });
  await expect(alarm).toContainText('Возможна подмена');
  await expect(alarm.getByRole('heading', { name: 'Отпечаток не совпал' })).toBeFocused();
  await expect(alarm.getByRole('button', { name: 'Установить' })).toHaveCount(0);
  for (const x of chunks(known.c27.fp)) expect(await shown(page)).not.toContain(x);
  await page.keyboard.press('Enter');
  await expect(alarm).toBeVisible();
  // Введённое на месте и выделено: новая вставка его заменит.
  await alarm.getByRole('button', { name: 'Ввести заново' }).click();
  await expect(field).toHaveValue(fake);
  await expect(field).toBeFocused();
  expect(await field.evaluate((e: HTMLInputElement) => e.selectionEnd! - e.selectionStart!)).toBe(64);
  await field.fill('1'.repeat(64));
  await alarm.getByRole('button', { name: 'Не доверять' }).click();
  await expect(page.getByText('Meridian Root CA 2027 отклонён')).toBeVisible();
  await expect(page.getByText('Сертификат 2 из 4')).toBeVisible();
  // Уже решённый узнаём по имени, но сверять его больше не зовём.
  await field.fill(known.c27.fp);
  await expect(page.getByText('Вы его отклонили')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Сверить его' })).toHaveCount(0);
});

test('очередь от первого до последнего, начиная не с первого', async ({ open }) => {
  const { page, known } = await open('queue');
  await page.locator('.yk-side').getByRole('button', { name: 'Сертификаты' }).click();
  await page.locator('.yk-cert', { hasText: 'Meridian Root CA 2012' }).click();
  await page.locator('.yk-detail').getByRole('button', { name: 'Сверить' }).click();
  const title = page.getByRole('dialog').getByRole('heading').first();
  const field = page.locator('[data-in=fp]');
  const all = [known.c12, known.c27, known.c24, known.vos];
  const names = ['Meridian Root CA 2012', 'Meridian Root CA 2027', 'Meridian Root CA 2024', 'Vostok Retail'];
  for (const [i, c] of all.entries()) {
    await expect(title).toContainText(names[i]!);
    await expect(page.getByText(`Сертификат ${i + 1} из 4`)).toBeVisible();
    await expect(field).toHaveValue('');
    if (i === 2) {
      await page.getByRole('button', { name: 'Не доверять' }).click();
      continue;
    }
    await field.fill(c.fp);
    await expect(page.getByText('Отпечатки совпали')).toBeVisible();
    await page.keyboard.press('Enter');
  }
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('status').getByText('Vostok Retail')).toBeVisible();
  await expect(page.locator('.yk-count')).toHaveCount(0);
  // Отклонённый пересматриваем отдельно, без счётчика.
  await page.locator('.yk-cert', { hasText: 'Meridian Root CA 2024' }).click();
  await page.getByRole('button', { name: 'Пересмотреть' }).click();
  await expect(title).toContainText('Meridian Root CA 2024');
  await expect(page.locator('.yk-step')).toHaveCount(0);
});

test('оборванная установка в очереди: пока macOS ждёт пароль, следующего не показываем', async ({ open }) => {
  const { page, order } = await open('ok');
  await order('slip');
  await order('deny');
  await page.locator('.yk-count').waitFor();
  await page.locator('.yk-side').getByRole('button', { name: 'Сертификаты' }).click();
  await page.locator('.yk-cert', { hasText: 'Meridian Root CA 2024' }).click();
  await page.locator('.yk-detail').getByRole('button', { name: 'Сверить' }).click();
  const title = page.getByRole('dialog').getByRole('heading').first();
  await page.getByRole('button', { name: 'Не доверять' }).click();
  await expect(page.locator('.yk-dlg-note')).toContainText('Ничего не изменилось');
  await expect(title).toContainText('Meridian Root CA 2024');
  await order('allow');
  await order('hang');
  await page.getByRole('button', { name: 'Не доверять' }).click();
  await expect(page.locator('.yk-dlg-foot')).toContainText('Подтвердите в окне macOS');
  await expect(title).toContainText('Meridian Root CA 2024');
  await page.getByRole('button', { name: 'Отменить' }).click();
  await expect(page.getByRole('button', { name: 'Не доверять' })).toBeVisible();
  await order('allow');
  await page.getByRole('button', { name: 'Не доверять' }).click();
  await expect(title).toContainText('Meridian Root CA 2012');
  await expect(page.getByText('Сертификат 2 из 2')).toBeVisible();
});

test('неподходящий файл: сертификат сайта ведёт к письму, истёкший корень — к другому файлу', async ({ open }) => {
  const { page, willPick } = await open('first');
  const ca = make({ name: 'Romashka Issuing CA' });
  const site = 'portal.romashka.test';
  await willPick(make({ name: site, san: site, ca: false, by: ca }).pem);
  const pick = page.getByRole('button', { name: 'Выбрать файл' });
  await pick.click();
  const letter = page.getByRole('dialog', { name: 'Попросите сертификат у ИТ-поддержки' });
  await expect(letter).toContainText(`которым подтверждён ${site}.`);
  await expect(letter).toContainText('Не хватает сертификата «Romashka Issuing CA»');
  await page.keyboard.press('Escape');
  await expect(letter).toBeHidden();
  await expect(pick).toBeFocused();

  await willPick(make({ name: 'Old Root', days: [from(-9), from(-2)] }).pem);
  await pick.click();
  const box = page.getByRole('dialog', { name: 'Нужен другой сертификат' });
  await expect(box).toContainText('Сертификат истёк');
  await expect(box).toContainText('Old Root');
  const other = box.getByRole('button', { name: 'Выбрать другой файл' });
  // Передумал: объяснение на месте.
  await willPick(null);
  await other.click();
  await expect(box).toContainText('Old Root');
  await willPick(ca.pem);
  await other.click();
  await expect(page.getByRole('dialog', { name: 'Сверьте Romashka Issuing CA' })).toBeVisible();
  await expect(page.locator('[data-in=fp]')).toBeFocused();
  await expect(box).toBeHidden();
});

test('отказ в окне macOS и отмена из Yakor ничего не меняют', async ({ open }) => {
  const { page, known, order } = await open('queue');
  await page.getByRole('button', { name: 'Сверить первый' }).click();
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
  await expect(page.getByRole('button', { name: 'Сверить первый' })).toBeFocused();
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
  await page.getByRole('dialog').getByRole('button', { name: 'Удаление' }).click();
  await page.getByRole('button', { name: 'Убрать всё' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('status').getByText('Yakor убрал всё, что добавлял')).toBeVisible();
  expect(existsSync(join(known.home, '.zshenv'))).toBe(false);
  await expect(page.getByRole('heading', { name: 'Yakor убрал всё, что добавлял' })).toBeVisible();
  await expect(page.getByText('Теперь приложение можно удалить')).toBeVisible();
  await page.getByRole('status').getByRole('button', { name: 'Вернуть' }).click();
  await expect(page.getByRole('heading', { name: 'Сверьте 4 сертификата' })).toBeVisible();
});

test('новый терминал: видно после установки, пока человек не нажал «Готово»', async ({ open }) => {
  const { page, app } = await open('fresh');
  await expect(page.getByRole('heading', { name: 'Осталось открыть новый терминал' })).toBeVisible();
  await expect(page.locator('.yk-tool', { hasText: 'Node.js' })).toContainText('В новом терминале');
  await expect(page.locator('.yk-tool', { hasText: 'wget' })).not.toContainText('В новом терминале');
  await page.getByRole('button', { name: 'Указать адрес' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Проверка сайтом' })).toBeVisible();
  await expect(page.locator('[data-in=site]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Указать адрес' })).toBeFocused();
  await page.getByRole('button', { name: 'Готово' }).click();
  await expect(page.getByRole('heading', { name: 'Всё на месте' })).toBeVisible();
  await expect(page.getByText('Проверить на внутреннем сайте')).toBeHidden();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.loadURL('yakor://app/index.html#tray'));
  await page.reload();
  await expect(page.getByText('Всё на месте')).toBeVisible();
});

test('fish: команды на обзоре, проверка по кнопке', async ({ open }) => {
  const { page, order } = await open('fish');
  await expect(page.getByRole('heading', { name: 'Выполните 3 команды в терминале' })).toBeVisible();
  await expect(page.locator('.yk-cmd')).toHaveCount(3);
  await expect(page.locator('.yk-cmd').first()).toContainText('set -Ux NODE_EXTRA_CA_CERTS');
  await order('typed');
  await page.getByRole('button', { name: 'Проверить' }).click();
  await expect(page.getByRole('heading', { name: 'Всё на месте' })).toBeVisible();
});

test('своя настройка: оставить как есть и передумать', async ({ open }) => {
  const { page } = await open('special');
  await expect(page.getByRole('heading', { name: 'Закончите настройку Node.js' })).toBeVisible();
  await expect(page.getByText('но такого файла нет')).toBeVisible();
  await page.getByRole('button', { name: 'Оставить как есть' }).click();
  await expect(page.getByRole('heading', { name: 'Всё на месте' })).toBeVisible();
  await expect(page.getByText('Кроме: Node.js')).toBeVisible();
  await page.getByRole('status').getByRole('button', { name: 'Отменить' }).click();
  await expect(page.getByRole('heading', { name: 'Закончите настройку Node.js' })).toBeVisible();
});

test('репозиторий: страница, стрелки, отключение оставляет установленное', async ({ open }) => {
  const { page } = await open('ok');
  await page.locator('.yk-side').getByRole('button', { name: 'Сертификаты' }).click();
  // Стрелки ходят и по репозиториям, и по сертификатам.
  await page.locator('.yk-cert').nth(2).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.yk-group').nth(1)).toBeFocused();
  await expect(page.locator('.yk-detail h1')).toHaveText('Vostok-retail-infrastructure');
  await page.locator('.yk-group').first().click();
  await expect(page.locator('.yk-detail')).toContainText('Репозиторий, 3 сертификата');
  await expect(page.locator('.yk-detail')).toContainText('meridian/ca-certificates в Bitbucket');
  await page.getByRole('button', { name: 'Отключить' }).click();
  await expect(page.locator('.yk-group')).toHaveCount(1);
  await expect(page.locator('.yk-cert')).toHaveCount(4);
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
  for (const title of ['Обзор', 'Сертификаты', 'История']) {
    await page.locator('.yk-side').getByRole('button', { name: title }).click();
    // VoiceOver называет страницу по единственному заголовку первого уровня.
    await expect(page.locator('h1')).toHaveCount(1);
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

test('настройки: окно поверх раздела, фокус внутри, закрываются меню и Esc', async ({ open }) => {
  const { page, app } = await open('ok');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(760, 560));
  await expect.poll(() => page.evaluate(() => innerWidth)).toBe(760);
  const side = page.locator('.yk-side');
  await side.getByRole('button', { name: 'Сертификаты' }).click();
  const gear = side.getByRole('button', { name: 'Настройки' });
  await gear.click();
  const dlg = page.getByRole('dialog', { name: 'Настройки' });
  // Кнопки окна macOS остаются свободными.
  await page.waitForTimeout(300);
  expect((await dlg.boundingBox())!.y).toBeGreaterThanOrEqual(38);
  await expect(dlg.getByRole('button', { name: 'Общие' })).toBeFocused();
  const seen = new Set<string>();
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Tab');
    seen.add(
      await page.evaluate(() => {
        const e = document.activeElement as HTMLElement;
        return e.closest('[aria-modal]') ? (e.dataset.in ?? e.tagName) : 'снаружи';
      }),
    );
  }
  expect([...seen]).toContain('lang');
  expect([...seen]).not.toContain('снаружи');
  // Неверный адрес окно не закрывает.
  await dlg.getByRole('button', { name: 'Проверка сайтом' }).click();
  await page.locator('[data-in=site]').fill('нет');
  await page.keyboard.press('Enter');
  await expect(dlg).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await expect(gear).toBeFocused();
  await expect(page.locator('.yk-detail h1')).toBeVisible();
  await gear.click();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.send('go', 'log'));
  await expect(dlg).toBeHidden();
  await expect(page.locator('h1')).toHaveText('История');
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
  await expect(page.getByText('Meridian Root CA 2027 ждёт сверки')).toBeVisible();
  if (process.env.YAKOR_SHOTS)
    await page.screenshot({
      path: `${process.env.YAKOR_SHOTS}/tray.png`,
      clip: { x: 0, y: 0, width: 340, height: 260 },
    });
  await page.getByRole('button', { name: 'Исправить' }).click();
  await expect(page.getByText('Java 21 не доверяет сертификатам')).toBeHidden();
});

test('уведомление: сертификата уже нет или окно только открылось — очередь та же', async ({ open }) => {
  const { page, app, known } = await open('queue');
  const step = page.getByText('Сертификат 1 из 4');
  await app.evaluate(
    ({ BrowserWindow }, to) => BrowserWindow.getAllWindows()[0]!.webContents.send('go', to),
    `ask:${'AB'.repeat(32)}`,
  );
  await expect(step).toBeVisible();
  await app.evaluate(({ BrowserWindow }, to) => {
    const c = BrowserWindow.getAllWindows()[0]!.webContents;
    c.once('did-finish-load', () => c.send('go', to));
    c.reload();
  }, `ask:${known.c24.fp}`);
  await expect(page.getByRole('heading', { name: 'Сверьте Meridian Root CA 2024' })).toBeVisible();
  await expect(step).toBeVisible();
});

test('просьба перейти не теряется, пока окно только открывается', async ({ open }) => {
  const { app } = await open('queue');
  const opened = app.waitForEvent('window');
  // Окна нет, как после входа в систему. Меню открывает его и, пока страница грузится, просит другой раздел.
  await app.evaluate(({ BrowserWindow, Menu }) => {
    BrowserWindow.getAllWindows()[0]!.destroy();
    const [, , view] = Menu.getApplicationMenu()!.items;
    const [, certs, log] = view!.submenu!.items;
    // В типах Electron `click` — просто `Function`.
    for (const x of [certs, log]) (x!.click as () => void)();
  });
  await expect((await opened).locator('h1')).toHaveText('История');
});

test('пока идёт установка, окно согласия не закрыть из меню', async ({ open }) => {
  const { page, app, order, known } = await open('queue');
  await page.getByRole('button', { name: 'Сверить первый' }).click();
  const title = await page.getByRole('dialog').getByRole('heading').first().textContent();
  await order('hang');
  await page.locator('[data-in="fp"]').fill(known.c27.fp);
  await page.getByRole('button', { name: 'Установить', exact: true }).click();
  await expect(page.getByText('Подтвердите в окне macOS').last()).toBeVisible();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.send('go', 'log'));
  await expect(page.getByRole('dialog').getByRole('heading').first()).toHaveText(title!);
  await page.getByRole('button', { name: 'Отменить' }).click();
  await expect(page.getByText('Вы отменили установку')).toBeVisible();
});

test('после исправления фокус переходит на заголовок', async ({ open }) => {
  const { page } = await open('bad');
  const fix = page.getByRole('button', { name: 'Исправить' });
  // Пока идёт первая проверка, кнопка неактивна и Enter пропал бы. `click` ждёт этого сам, клавиатура — нет.
  await expect(fix).toBeEnabled();
  await fix.focus();
  await page.keyboard.press('Enter');
  await expect(fix).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('H1');
});

test('движок упал: Yakor поднимает его сам, и окно работает дальше', async ({ open }) => {
  const { page, app } = await open('first');
  const engine = () =>
    app.evaluate(({ app: a }) => a.getAppMetrics().find((m) => m.name === 'Yakor Engine' || m.serviceName === 'Yakor Engine')?.pid); // prettier-ignore
  const ask = () =>
    page.evaluate(() =>
      window.yakor.ask('check', null).then(
        (r) => r.ok,
        () => 'нет движка',
      ),
    );
  await expect.poll(ask).toBe(true);
  const was = (await engine())!;
  process.kill(was, 'SIGKILL');
  await expect.poll(ask, { intervals: [50] }).toBe('нет движка');
  await expect.poll(ask, { timeout: 15_000 }).toBe(true);
  expect(await engine()).not.toBe(was);
});

test('страница упала: окно открывается заново, а второй раз подряд — только по просьбе', async ({ open }) => {
  const { app } = await open('queue');
  const windows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  const crash = async () => {
    // Заново открывается только то окно, которое человек видел.
    await expect.poll(() => app.evaluate(({ BrowserWindow: w }) => w.getAllWindows()[0]!.isVisible())).toBe(true);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.forcefullyCrashRenderer());
  };
  const reopened = app.waitForEvent('window');
  await crash();
  await expect((await reopened).getByRole('heading', { name: 'Сверьте 4 сертификата' })).toBeVisible();
  await crash();
  await expect.poll(windows).toBe(0);
  await new Promise((ok) => setTimeout(ok, 700));
  expect(await windows()).toBe(0);
  const asked = app.waitForEvent('window');
  await app.evaluate(({ app: a }) => void a.emit('activate'));
  await expect((await asked).getByRole('heading', { name: 'Сверьте 4 сертификата' })).toBeVisible();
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
  await expect(page.getByRole('heading', { name: 'Сертификаты убраны не везде' })).toBeVisible();
  await expect(page.locator('.yk-cmd')).toContainText('sudo sed');
  // Сертификату уже не доверяют: его отпечаток виден только началом, целиком он в буфере.
  await expect(page.locator('.yk-cmd')).not.toContainText(/[0-9A-F]{8}/);
  await expect(page.getByRole('button', { name: 'Скопировать' })).toBeVisible();
  // О лишнем доверии молчать нельзя.
  await expect(page.getByRole('button', { name: 'Оставить как есть' })).toBeHidden();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.loadURL('yakor://app/index.html#tray'));
  await page.reload();
  await expect(page.getByText('Сертификаты убраны не везде')).toBeVisible();
});

test('macOS доверяет без согласия: видно и убирается одной кнопкой', async ({ open }) => {
  const { page } = await open('torn');
  await expect(
    page.getByRole('heading', { name: 'Mac доверяет Meridian Root CA 2012 без вашего согласия' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Убрать', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Всё на месте' })).toBeVisible();
});

test('репозиторий не читается: видно у значка, а пропущенные файлы — на странице репозитория', async ({ open }) => {
  const { page, app } = await open('source');
  await expect(page.getByRole('heading', { name: 'Нет доступа к репозиторию' })).toBeVisible();
  await page.getByRole('button', { name: 'Что делать' }).click();
  await expect(page.locator('.yk-detail h1')).toHaveText('Vostok-retail-infrastructure');
  await expect(page.getByRole('button', { name: 'Проверить доступ' })).toBeVisible();
  await page.locator('.yk-group').first().click();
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

test('корень по адресу сайта: найден на Mac, сверка та же, чужой отпечаток не подходит', async ({ open }) => {
  const { page, known } = await open('find');
  await page.getByRole('button', { name: 'Найти по адресу сайта' }).click();
  const field = page.locator('[data-in=find]');
  await expect(field).toBeFocused();
  await field.fill('http://a.test');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Нужен адрес сайта, который начинается с https://')).toBeVisible();
  await field.fill('https://127.0.0.1:1');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Сайт не отвечает')).toBeVisible();
  await field.fill(known.sites.mac);
  await page.keyboard.press('Enter');
  await expect(page.getByText(`Нашёлся корневой сертификат для ${known.sites.mac.slice(8)}`)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Сверьте Meridian Root CA 2024' })).toBeVisible();
  await expect(page.getByText('Найден на этом Mac')).toBeVisible();
  await expect(page.locator('[data-in=fp]')).toBeFocused();
  const text = await shown(page);
  for (const c of chunks(known.c24.fp)) expect(text).not.toContain(c);
  await page.locator('[data-in=fp]').fill('AB'.repeat(32));
  await expect(page.getByRole('alertdialog')).toContainText('подсунули чужой сертификат');
  await page.getByRole('button', { name: 'Ввести заново' }).click();
  await page.locator('[data-in=fp]').fill(known.c24.fp);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByText('Meridian Root CA 2024 установлен').first()).toBeVisible();
});

test('корень скачивает только с согласия, о каждом сертификате спрашивает', async ({ open }) => {
  const { page, known } = await open('find');
  // Настоящий буфер обмена принадлежит человеку за этим Mac: тест его не трогает.
  await page.evaluate(() => {
    navigator.clipboard.writeText = (x) => {
      document.documentElement.dataset.copied = x;
      return Promise.resolve();
    };
  });
  await page.getByRole('button', { name: 'Подключить репозиторий' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Найти по адресу сайта' }).click();
  await page.locator('[data-in=find]').fill(known.sites.net);
  await page.keyboard.press('Enter');
  const load = page.getByRole('button', { name: 'Скачать', exact: true });
  await expect(page.getByRole('heading', { name: 'Скачать следующий сертификат?' })).toBeVisible();
  await expect(page.locator('.yk-kv code')).toHaveText(/^http:\/\/127\.0\.0\.1:\d+\/policy\.crt$/);
  // Enter сразу после поиска ничего не скачивает.
  await page.keyboard.press('Enter');
  await expect(page.locator('.yk-kv code')).toHaveText(/policy\.crt$/);
  // Письмо можно взять и вместо скачивания, а потом вернуться.
  await page.getByRole('button', { name: 'Спросить у ИТ-поддержки' }).click();
  await page.getByRole('button', { name: 'Скопировать письмо' }).click();
  await expect(page.getByText('Скопировано')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.dataset.copied)).toContain(
    'Не хватает сертификата «Meridian Policy CA»',
  );
  await page.getByRole('button', { name: 'Назад' }).click();
  await load.click();
  await expect(page.locator('.yk-kv code')).toHaveText(/root-2027\.crt$/);
  await load.click();
  await expect(page.getByRole('heading', { name: 'Сверьте Meridian Root CA 2027' })).toBeVisible();
  await expect(page.getByText(/^Скачан с 127\.0\.0\.1:\d+$/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.locator('.yk-side').getByRole('button', { name: 'Сертификаты' }).click();
  await expect(page.getByText('Нашёл Yakor')).toBeVisible();
});

test('без отпечатка: Mac уже доверяет, файл после предупреждения, скачанный только по письму', async ({ open }) => {
  const { page, known, willPick } = await open('find');
  await page.evaluate(() => {
    navigator.clipboard.writeText = (x) => {
      document.documentElement.dataset.copied = x;
      return Promise.resolve();
    };
  });
  const find = async (url: string) => {
    await page.locator('[data-in=find]').fill(url);
    await page.keyboard.press('Enter');
  };
  await page.getByRole('button', { name: 'Найти по адресу сайта' }).click();
  await find(known.sites.trust);
  await expect(page.locator('#dlg-t', { hasText: 'Установить Meridian Root CA 2021?' })).toBeVisible();
  await expect(page.locator('[data-in=fp]')).toHaveCount(0);
  // Enter, нажатый ещё в поиске, ничего не ставит.
  await page.keyboard.press('Enter');
  await expect(page.locator('#dlg-t', { hasText: 'Установить Meridian Root CA 2021?' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Установить Meridian Root CA 2021?' })).toBeVisible();
  await page.getByRole('button', { name: 'Установить', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Установить', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByText('Meridian Root CA 2021 установлен').first()).toBeVisible();

  // Лежит на Mac без доверия: без отпечатка только письмо.
  await page.locator('.yk-side').getByRole('button', { name: 'Сертификаты' }).click();
  await page.getByRole('button', { name: 'Добавить' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Найти по адресу сайта' }).click();
  await find(known.sites.mac);
  await expect(page.getByRole('heading', { name: 'Сверьте Meridian Root CA 2024' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Установить без сверки' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Спросить у ИТ-поддержки' }).click();
  await page.getByRole('button', { name: 'Скопировать письмо' }).click();
  await expect(page.getByText('Скопировано')).toBeVisible();
  const letter = await page.evaluate(() => document.documentElement.dataset.copied);
  expect(letter).toContain(`Не открывается ${known.sites.mac.slice(8)}.`);
  expect(letter).toContain('«Meridian Root CA 2024»');
  for (const c of chunks(known.c24.fp)) expect(letter).not.toContain(c);
  await page.getByRole('button', { name: 'Назад' }).click();
  await expect(page.locator('[data-in=fp]')).toBeFocused();
  await page.keyboard.press('Escape');

  // Прислали файл: можно и без сверки, но с предупреждением.
  const file = make({ name: 'Vostok Root' });
  await willPick(file.pem);
  await page.getByRole('button', { name: 'Добавить' }).click();
  await page.getByRole('button', { name: 'Выбрать файл' }).click();
  await expect(page.getByRole('heading', { name: 'Сверьте Vostok Root' })).toBeVisible();
  await page.locator('[data-in=fp]').fill('AB'.repeat(32));
  await page.getByRole('button', { name: 'Ввести заново' }).click();
  // Отпечаток не совпал: обойти сверку нельзя, даже если закрыть окно и открыть снова.
  await page.locator('[data-in=fp]').fill('');
  await expect(page.getByRole('button', { name: 'Спросить у ИТ-поддержки' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Vostok Root/ }).click();
  await page.getByRole('button', { name: 'Сверить' }).click();
  await expect(page.getByRole('button', { name: 'Спросить у ИТ-поддержки' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Установить без сверки' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await willPick(make({ name: 'Severny Root' }).pem);
  await page.getByRole('button', { name: 'Добавить' }).click();
  await page.getByRole('button', { name: 'Выбрать файл' }).click();
  await page.getByRole('button', { name: 'Установить без сверки' }).click();
  await expect(page.getByText('чужие люди смогут подделать')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByText('чужие люди смогут подделать')).toBeVisible();
  await page.getByRole('button', { name: 'Установить без сверки' }).click();
  await expect(page.getByText('Severny Root установлен без сверки').first()).toBeVisible();
});

test('поиск корня: письмо, публичный, самоподписанный и поиск из настроек', async ({ open }) => {
  const { page, known } = await open('find');
  const find = async (url: string) => {
    await page.getByRole('button', { name: 'Найти по адресу сайта' }).click();
    await page.locator('[data-in=find]').fill(url);
    await page.keyboard.press('Enter');
  };
  await find(known.sites.down);
  await page.getByRole('button', { name: 'Скачать', exact: true }).click();
  await expect(page.getByText('127.0.0.1:1 не отвечает. Включите VPN')).toBeVisible();
  await page.getByRole('button', { name: 'Повторить' }).click();
  await expect(page.getByText('127.0.0.1:1 не отвечает. Включите VPN')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Найти по адресу сайта' })).toBeFocused();
  await find(known.sites.public);
  await expect(page.getByText('Корневой, входит в macOS')).toBeVisible();
  await page.getByRole('button', { name: 'Другой сайт' }).click();
  await expect(page.locator('[data-in=find]')).toBeFocused();
  await page.locator('[data-in=find]').fill(known.sites.self);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Корневого сертификата здесь нет' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.locator('.yk-side').getByRole('button', { name: 'Настройки' }).click();
  await page.getByRole('button', { name: 'Проверка сайтом' }).click();
  await page.locator('[data-in=site]').fill(known.sites.mac);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Найти корневой' }).click();
  await expect(page.getByRole('heading', { name: 'Сверьте Meridian Root CA 2024' })).toBeVisible();
  // Сверка закрылась — человек снова в настройках.
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-in=site]')).toBeVisible();
});
