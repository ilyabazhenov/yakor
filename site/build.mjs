// Сайт: готовый HTML в dist-site, выкладывает его site/publish.mjs.  npm run site
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { FIXES, fix } from './fix.mjs';
import { HOME, home } from './home.mjs';
import { ENGLISH, LANGS, speak } from './lang.mjs';
import { HOST, picture, root, shell, SITE } from './parts.mjs';

const here = import.meta.dirname;
const CYRILLIC = 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116';
const LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212';
const FONTS = [
  ['Golos Text Variable', 'golos-text', '400 900'],
  ['JetBrains Mono Variable', 'jetbrains-mono', '100 800'],
].flatMap(([family, name, weight]) =>
  [
    ['cyrillic', CYRILLIC],
    ['latin', LATIN],
  ].map(([set, range]) => ({
    family,
    weight,
    range,
    name,
    set,
    file: `${name}-${set}.woff2`,
  })),
);

/** Стили и шрифты берём из приложения: поменяются там — поменяются и здесь. */
export const css = (fonts = 'fonts/') =>
  [
    ...FONTS.map(
      (f) =>
        `@font-face{font-family:'${f.family}';font-weight:${f.weight};font-display:swap;src:url(${fonts}${f.file}) format('woff2');unicode-range:${f.range}}`,
    ),
    readFileSync(join(root, 'src/renderer/kit/tokens.css'), 'utf8'),
    readFileSync(join(here, 'site.css'), 'utf8'),
  ].join('\n');

export function buildSite(out) {
  rmSync(out, { recursive: true, force: true });
  const put = (file, body) => {
    mkdirSync(dirname(join(out, file)), { recursive: true });
    writeFileSync(join(out, file), body);
  };
  const style = css();
  const script = readFileSync(join(here, 'site.js'), 'utf8');
  // Метка меняется вместе с файлом: иначе вернувшийся человек увидит новую страницу со старыми стилями.
  const ver = createHash('sha256')
    .update(style + script)
    .digest('hex')
    .slice(0, 8);
  put('site.css', style);
  put('site.js', script);
  put('icon.svg', picture('icon-small'));
  for (const f of FONTS)
    put(
      `fonts/${f.file}`,
      readFileSync(
        join(root, `node_modules/@fontsource-variable/${f.name}/files/${f.name}-${f.set}-wght-normal.woff2`),
      ),
    );
  for (const dir of ['shots', 'og'])
    for (const f of readdirSync(join(here, dir), { recursive: true }))
      if (/\.(webp|png)$/.test(f)) put(join(dir, f), readFileSync(join(here, dir, f)));

  const pages = [{ path: '', ...HOME, make: (lang, up) => home(lang, up, FIXES) }];
  for (const f of FIXES)
    pages.push({
      path: f.path,
      ru: f.ru,
      en: f.en,
      make: (lang, up) => fix(f, lang, up),
    });
  for (const p of pages)
    for (const lang of LANGS) {
      const at = lang.dir + p.path;
      const up = '../'.repeat(at.split('/').length - 1);
      const [title, about] = p.en.map((en, i) => speak(lang)(p.ru[i], en));
      put(
        `${at}index.html`,
        shell({
          lang,
          path: p.path,
          title,
          about,
          up,
          ver,
          body: p.make(lang, up),
        }),
      );
    }

  // Эту страницу GitHub отдаёт на любой глубине, поэтому адреса в ней от корня.
  const base = SITE.slice(HOST.length);
  put(
    '404.html',
    shell({
      lang: ENGLISH,
      path: '',
      title: 'Page not found | Yakor',
      about: 'This page does not exist.',
      up: base,
      ver,
      search: false,
      body: `<section class="lost"><h1>Page not found</h1><p class="lead">The address may have a typo, or the page has moved.</p><div class="cta"><a class="btn" href="${base}">Go to the home page</a></div></section>`,
    }),
  );

  const alt = (path) =>
    [...LANGS.map((l) => [l.tag, l]), ['x-default', ENGLISH]]
      .map(([tag, l]) => `<xhtml:link rel="alternate" hreflang="${tag}" href="${SITE}${l.dir}${path}"/>`)
      .join('');
  put(
    'sitemap.xml',
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${pages
      .flatMap((p) => LANGS.map((l) => `<url><loc>${SITE}${l.dir}${p.path}</loc>${alt(p.path)}</url>`))
      .join('\n')}\n</urlset>\n`,
  );
  put('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`);
  return pages.length * LANGS.length;
}

if (process.argv[1] === import.meta.filename)
  console.log(`Готово: dist-site, страниц ${buildSite(join(root, 'dist-site'))}`);
