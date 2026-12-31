import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import type { Deps } from '../src/engine/engine.ts';
import { serve, type FromEngine } from '../src/engine/serve.ts';
import { Store } from '../src/engine/store.ts';
import { DICTS, tellIn, type Phrase } from '../src/i18n/index.ts';
import { ru } from '../src/i18n/ru.ts';
import { lines, say, type Key, type Label } from '../src/i18n/say.ts';
import { LANGS, pickLang, type Lang } from '../src/shared/langs.ts';
import { valid } from '../src/shared/requests.ts';
import { make, tmp } from './support/certs.ts';
import { Mac } from './support/mac.ts';

const langs = Object.keys(LANGS) as Lang[];
const forms = (p: Phrase): string[] => (typeof p === 'string' ? [p] : Object.values(p));
const places = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

describe('выбор языка', () => {
  it.each([
    [['ru-RU', 'en-RU'], 'ru'],
    [['ja-JP', 'de-DE', 'en-US'], 'de'],
    [['es-419'], 'es'],
    [['pt-PT'], 'pt'],
    [['zh-Hans-CN'], 'zh'],
    [['zh-CN'], 'zh'],
    [['zh-Hant-TW', 'fr-FR'], 'fr'],
    [['zh-HK'], 'en'],
    [['ja-JP'], 'en'],
    [[], 'en'],
  ])('%j → %s', (system, lang) => expect(pickLang(system)).toBe(lang));
  it('окно может выбрать только язык из списка', () => {
    for (const lang of ['auto', ...langs]) expect(valid('settings', { lang })).toBe(true);
    for (const lang of ['', 'xx', 'toString', '__proto__', 7, null]) expect(valid('settings', { lang })).toBe(false);
  });
});

describe('фразы', () => {
  it('подставляет в один проход и ничего не раскрывает в чужих именах', () => {
    const cert = "{tools} $& $' {n}";
    expect(tellIn('ru', say('done.installedPart', { cert, tools: ['uv', say('tool.keychain')] }))).toBe(
      `${cert} установлен, но не везде. Не установлен в: uv, Связка ключей`,
    );
  });
  it('склоняет', () =>
    expect([1, 2, 5, 11, 21, 112].map((n) => tellIn('ru', say('tool.versions', { n })))).toEqual([
      '1 версия',
      '2 версии',
      '5 версий',
      '11 версий',
      '21 версия',
      '112 версий',
    ]));
  it('складывает предложения', () =>
    expect(tellIn('ru', lines(['А', say('bye.shell')]))).toBe('А. Уже открытые терминалы откройте заново'));
  it('запись другой версии и испорченная запись окно не роняют', () => {
    const other = ru.unknown;
    for (const x of [{ k: 'log.future' }, { k: 'toString' }, {}, { k: 7 }, []] as unknown as Label[])
      expect(tellIn('ru', x)).toBe(other);
    expect(tellIn('ru', undefined)).toBe('');
    expect(tellIn('ru', { k: 'log.installed' })).toBe(' установлен');
    expect(tellIn('ru', { k: '$stop', v: 'x' } as unknown as Label)).toBe('');
  });
});

describe.each(langs)('словарь %s', (lang) => {
  const words = DICTS[lang];
  const needs = new Intl.PluralRules(lang === 'pt' ? 'pt-BR' : lang).resolvedOptions().pluralCategories;
  it('те же ключи и те же места, что в русском', () => {
    expect(Object.keys(words).sort()).toEqual(Object.keys(ru).sort());
    for (const k of Object.keys(ru) as Key[]) {
      const want = [...new Set(forms(ru[k]).flatMap(places))].sort();
      for (const f of forms(words[k])) {
        expect(f.trim().length || k.startsWith('$'), k).toBeTruthy();
        const got = places(f);
        // Число в форме можно назвать словом («один»), а потерять остальное нельзя.
        expect([...new Set([...got, 'n'])].sort(), `${k}: ${f}`).toEqual([...new Set([...want, 'n'])].sort());
      }
      expect(typeof words[k] === 'string' || typeof ru[k] !== 'string', k).toBe(true);
    }
  });
  it('у числа есть все формы этого языка', () => {
    for (const [k, p] of Object.entries(words))
      if (typeof p !== 'string')
        // «Миллионы» в романских языках и дроби в русском до нас не доходят: хватает общей формы.
        for (const c of needs)
          expect(p[c] ?? p.other ?? (c === 'other' ? p.many : undefined), `${k} ${c}`).toBeTruthy();
  });
  it('пути, команды и имена программ на месте', () => {
    const keep =
      /~\/[\w./]+|\bcacerts\b|git clone|xcode-select --install|ssh-add --apple-use-keychain|https:\/\/|git@\S+\.git|\b(?:Yakor|macOS|Java|Maven|Gradle|GitHub|Homebrew|Docker Desktop|Touch ID|SHA-256|keytool|VPN|IDE|Dock|SSH|bash|zsh|fish|uv)\b/g;
    const names = (p: Phrase) => [...new Set(forms(p)[0]!.match(keep) ?? [])].sort();
    for (const k of Object.keys(ru) as Key[]) expect(names(words[k]), k).toEqual(expect.arrayContaining(names(ru[k])));
  });
  it('нет чужих букв', () => {
    const alien = lang === 'ru' ? /[\u4e00-\u9fff]/ : lang === 'zh' ? /[а-яё]/i : /[а-яё\u4e00-\u9fff]/i;
    for (const [k, p] of Object.entries(words)) for (const f of forms(p)) expect(f, k).not.toMatch(alien);
  });
});

it('слова живут только в словаре', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
    );
  const found: string[] = [];
  // `release.ts` проверяет выпуск: его слова видит только тот, кто выпускает.
  for (const file of files('src').filter((f) => !/^src\/(i18n\/|core\/release\.ts)/.test(f))) {
    const src = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const walk = (n: ts.Node): void => {
      // Внутренние ошибки человек не видит: их слова не доходят до окна.
      if (ts.isNewExpression(n) && n.expression.getText() === 'Error') return;
      const text =
        ts.isStringLiteralLike(n) || ts.isJsxText(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n)
          ? n.text
          : '';
      if (/[а-яё]/i.test(text)) found.push(`${file}: ${text.trim()}`);
      n.forEachChild(walk);
    };
    walk(src);
  }
  expect(found).toEqual([
    // Прежние записи: откуда сертификат, его пустое имя и метка в общем файле Python.
    'src/engine/store.ts: На этом Mac',
    'src/engine/store.ts: в',
    'src/engine/store.ts: Сертификат без имени',
    'src/shared/langs.ts: Русский',
    'src/tools/python.ts: # Yakor: сертификаты компании',
  ]);
});

it('ключи, которые лежат в истории у людей, не пропадают', () => {
  // Ключ отсюда не убираем и не переименовываем: старая запись потеряла бы слова. Новые дописываем.
  const stored = readFileSync('tests/support/history-keys.txt', 'utf8').trim().split('\n');
  const now = Object.keys(ru).filter((k) => /^(\$stop$|log\.|tool\.|why\.|bye\.)/.test(k));
  expect(now.sort()).toEqual(stored);
});

it('данные, записанные до языков, открываются', () => {
  const dir = join(tmp(), 'data');
  mkdirSync(dir);
  const c = make({ name: 'Root' });
  const old = (x: object) => ({
    der: c.der.toString('base64'),
    name: 'Root',
    from: '',
    to: '',
    limited: false,
    decision: 'yes',
    sources: [],
    addedAt: '',
    ...x,
  });
  const state = {
    format: 1,
    sources: [],
    certs: {
      ['A'.repeat(64)]: old({ group: 'Company', origin: 'company/certs в GitHub' }),
      ['B'.repeat(64)]: old({ group: 'Из файла', origin: 'Файл ca.pem на этом Mac', file: 'ca.pem' }),
      ['C'.repeat(64)]: old({
        group: 'На этом Mac',
        origin: 'Найден на этом Mac',
        file: 'На этом Mac',
        name: 'Сертификат без имени',
      }),
    },
    off: {},
    owned: {},
    broken: {},
    events: [{ id: 'x', at: '', icon: 'x', title: 'Старая запись', text: '' }],
    sites: [],
    settings: { login: false, lang: 'xx' },
  };
  writeFileSync(join(dir, 'state.json'), JSON.stringify(state));
  const store = new Store(dir);
  expect(store.damaged).toBe(false);
  expect(Object.values(store.state.certs).map((x) => x.via)).toEqual([
    { how: 'repo', name: 'Company', repo: 'company/certs', host: 'GitHub' },
    { how: 'file', name: 'ca.pem' },
    { how: 'found' },
  ]);
  expect(Object.values(store.state.certs).map((x) => x.name)).toEqual(['Root', 'Root', '']);
  expect(store.state.settings).toMatchObject({ login: false, lang: 'auto', notify: true });
  expect(tellIn('en', store.state.events[0]!.title)).toBe('Старая запись');
});

it('даты на каждом языке', async () => {
  const { setLang } = await import('../src/i18n/index.ts');
  const { clock, day } = await import('../src/renderer/words.ts');
  const at = new Date(2046, 11, 1, 0, 5).toISOString();
  const got = langs.map((l) => (setLang(l), `${day(at)} ${clock(at)}`));
  expect(got).toEqual([
    '1. Dezember 2046 00:05',
    'December 1, 2046 00:05',
    '1 de diciembre de 2046 00:05',
    '1er décembre 2046 00:05',
    '1º de dezembro de 2046 00:05',
    '1 декабря 2046 00:05',
    '2046年12月1日 00:05',
  ]);
});

it('уведомление несёт выбранный язык и не ждёт первого снимка', async () => {
  const mac = new Mac();
  const e = mac.raw({ lang: 'ru' });
  e.store_.state.settings.lang = 'de';
  const sent: FromEngine[] = [];
  const deps = (e as unknown as { d: Deps }).d;
  e.start = () => {
    deps.notify!({ title: say('note.fresh'), text: '' });
    return Promise.resolve();
  };
  e.check = () => Promise.resolve({ ok: true });
  serve(e, deps, { on: () => {}, postMessage: (m) => void sent.push(m) });
  await Promise.resolve();
  expect(sent).toEqual([{ tell: 'notify', value: { title: { k: 'note.fresh' }, text: '' }, lang: 'de' }]);
});
