import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const HOST = 'https://yakor.dev/';
const generator = '../site/build.mjs';
const languages = '../site/lang.mjs';
const parts = '../site/parts.mjs';
type Lang = { id: string; dir: string; tag: string; words?: Record<string, string> };
let langs: Lang[] = [];
let used = new Set<string>();
const out = mkdtempSync(join(tmpdir(), 'yakor-test-'));
const pages = new Map<string, string>();

beforeAll(async () => {
  const { buildSite } = (await import(generator)) as { buildSite: (to: string) => number };
  ({ LANGS: langs, used } = (await import(languages)) as { LANGS: Lang[]; used: Set<string> });
  const count = buildSite(out);
  for (const f of readdirSync(out, { recursive: true, encoding: 'utf8' }))
    if (f.endsWith('index.html'))
      pages.set(f.replaceAll('\\', '/').replace(/index\.html$/, ''), readFileSync(join(out, f), 'utf8'));
  expect(pages.size).toBe(count);
});
afterAll(() => rmSync(out, { recursive: true, force: true }));

const all = (html: string, re: RegExp) => [...html.matchAll(re)].map((m) => m[1]!);
const one = (html: string, re: RegExp) => {
  const found = all(html, re);
  expect(found).toHaveLength(1);
  return found[0]!;
};
const missing = (from: string, html: string) =>
  all(html, /(?:href|src|srcset)="([^"]+)"/g)
    .filter((u) => !/^https?:/.test(u))
    .map((u) => posix.join('/', from, u.split(/[?#]/)[0]!))
    .filter((p) => !existsSync(join(out, p.endsWith('/') ? `${p}index.html` : p)));

describe('сайт', () => {
  it('внутренние ссылки ведут на существующие файлы', () => {
    for (const [at, html] of pages) expect(missing(at, html), at).toEqual([]);
    expect(missing('', '<a href="./nowhere/">')).toEqual(['/nowhere/']);
  });
  it('каждая страница есть на всех языках, и все ссылаются друг на друга', () => {
    expect(langs.map((l) => l.id).sort()).toEqual(['de', 'en', 'es', 'fr', 'pt', 'ru', 'zh']);
    const dirs = langs.map((l) => l.dir).filter(Boolean);
    for (const [at, html] of pages) {
      const dir = dirs.find((d) => at.startsWith(d)) ?? '';
      const path = at.slice(dir.length);
      const alt: Record<string, string> = Object.fromEntries(
        [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1]!, m[2]!]),
      );
      expect(alt).toEqual({
        ...Object.fromEntries(langs.map((l) => [l.tag, HOST + l.dir + path])),
        'x-default': HOST + path,
      });
      for (const l of langs) expect(pages.has(l.dir + path), l.dir + path).toBe(true);
      expect(one(html, /<link rel="canonical" href="([^"]+)"/g)).toBe(HOST + at);
      expect(one(html, /<html lang="([^"]+)"/g)).toBe(langs.find((l) => l.dir === dir)!.tag);
      expect(all(html, /<a href="[^"]+" lang="[^"]+" hreflang="([^"]+)"/g)).toEqual(langs.map((l) => l.tag));
    }
  });
  it('в переводах та же разметка, что в образце, и нет лишних фраз', () => {
    const marks = (x: string) => (x.match(/<code>.*?<\/code>|<wbr>|<\/?strong>|\{\w+\}/g) ?? []).sort();
    for (const l of langs)
      for (const [en, text] of Object.entries(l.words ?? {})) {
        expect(marks(text), `${l.id}: ${en}`).toEqual(marks(en));
        expect(used.has(en), `${l.id}, этой фразы на сайте нет: ${en}`).toBe(true);
      }
  });
  it('заголовок и описание помещаются в выдачу и нигде не повторяются', () => {
    const seen = new Set<string>();
    for (const html of pages.values()) {
      const title = one(html, /<title>([^<]+)</g);
      const about = one(html, /<meta name="description" content="([^"]+)"/g);
      expect(title.length, title).toBeLessThanOrEqual(60);
      expect(about.length, about).toBeLessThanOrEqual(160);
      expect(all(html, /<(h1)[ >]/g)).toHaveLength(1);
      seen.add(title).add(about);
    }
    expect(seen.size).toBe(pages.size * 2);
  });
  it('до первого выпуска не предлагает скачать и не обещает подпись, после — предлагает', async () => {
    const { RELEASED, DOWNLOAD } = (await import(parts)) as {
      RELEASED: boolean;
      DOWNLOAD: string;
    };
    for (const l of langs) {
      const html = pages.get(l.dir)!;
      expect(html.includes(DOWNLOAD), l.id).toBe(RELEASED);
      expect(html.includes('spctl'), l.id).toBe(RELEASED);
    }
    if (!RELEASED) for (const [at, html] of pages) expect(html, at).not.toContain('/releases/');
  });
  it('страница 404 работает на любой глубине', () => {
    const html = readFileSync(join(out, '404.html'), 'utf8');
    for (const url of all(html, /(?:href|src)="([^"]+)"/g)) expect(url).toMatch(/^(?:#|\/(?!\/)|https:)/);
    expect(missing('', html)).toEqual([]);
  });
  it('ничего не грузит со стороны', () => {
    for (const [at, html] of [...pages, ['404', readFileSync(join(out, '404.html'), 'utf8')] as const]) {
      expect(all(html, /(?:src|srcset)="(https?:[^"]*)"/g), at).toEqual([]);
      expect(all(html, /<link rel="(?:stylesheet|icon|preload)"[^>]*href="(https?:[^"]*)"/g), at).toEqual([]);
      expect(html, at).toContain("default-src 'none'");
      expect(html, at).not.toMatch(/<style|<script>| style="| on[a-z]+="|undefined|\$\{/);
    }
    expect(readFileSync(join(out, 'site.css'), 'utf8')).not.toMatch(/url\((?!fonts\/)|@import/);
  });
  it('карта сайта совпадает со страницами', () => {
    const map = all(readFileSync(join(out, 'sitemap.xml'), 'utf8'), /<loc>([^<]+)</g);
    expect(map.sort()).toEqual([...pages.keys()].map((p) => HOST + p).sort());
    expect(readFileSync(join(out, 'robots.txt'), 'utf8')).toContain(`Sitemap: ${HOST}sitemap.xml\n`);
  });
  it('документы, на которые ведёт сайт, лежат в репозитории', () => {
    for (const html of pages.values())
      for (const [, file, hash] of html.matchAll(/yakor\/blob\/main\/([^"#]+)(?:#([^"]+))?"/g)) {
        expect(existsSync(file!), file).toBe(true);
        const heads = all(readFileSync(file!, 'utf8'), /^#+ (.+)$/gm).map((h) => h.toLowerCase().replaceAll(' ', '-'));
        if (hash) expect(heads).toContain(hash);
      }
  });
});
