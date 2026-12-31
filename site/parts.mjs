// Общие куски страниц: значки, шапка, подвал, теги для поиска, кнопки.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ICON_PATHS } from '../src/renderer/kit/icon-paths.ts';
import { ENGLISH, LANGS, speak } from './lang.mjs';

export const root = join(import.meta.dirname, '..');
export const HOST = 'https://yakor.dev';
export const SITE = `${HOST}/`;
export const REPO = 'https://github.com/ilyabazhenov/yakor';
/** Имя без версии: `scripts/release.mjs` кладёт в каждый выпуск такую копию. */
export const DOWNLOAD = `${REPO}/releases/latest/download/Yakor.dmg`;
/** Вышел ли первый выпуск. Пока нет, сайт не предлагает скачать и не обещает подпись Apple. После выпуска поставить `true`. */
export const RELEASED = false;
/** Обе версии текста собираются всегда: так перевод не потеряется до переключения. */
export const released = (after, before) => (RELEASED ? after : before);

export const ic = (n) => `<svg class="ic" viewBox="0 0 16 16" aria-hidden="true"><path d="${ICON_PATHS[n]}"/></svg>`;
export const picture = (name) => readFileSync(join(root, `build/${name}.svg`), 'utf8').trim();
const asMark = (name) => picture(name).replace(/ width="\d+" height="\d+"/, ' class="mark" aria-hidden="true"');
/** Крупный знак с тенями, мелкий упрощён: так же делает само приложение. */
export const mark = asMark('icon');
export const markSmall = asMark('icon-small');

/** Документы в репозитории есть на двух языках: русский с приставкой `.ru`, для остальных английский. */
export const doc = (lang, name, hash = '') =>
  `${REPO}/blob/main/${lang.id !== 'ru' ? name : name.replace(/\.md$/, '.ru.md')}${hash}`;

export function cta(t, { code = true } = {}) {
  const get = `<div class="cta"><a class="btn not-phone" href="${DOWNLOAD}">${ic('download')}${t('Скачать для Mac', 'Download for Mac')}</a><button class="btn only-phone" type="button" data-share data-done="${t('Ссылка скопирована', 'Link copied')}">${ic('share')}<span>${t('Отправить себе на Mac', 'Send to my Mac')}</span></button>${code ? `<a class="btn is-quiet" href="${REPO}">${t('Код на GitHub', 'Code on GitHub')}</a>` : ''}</div>`;
  const wait = `<div class="cta"><a class="btn" href="${REPO}">${t('Скоро. Следить на GitHub', 'Coming soon. Follow on GitHub')}</a></div>`;
  const signed = `<li>${ic('shield')}${t('Подписано Developer ID, проверено Apple', 'Signed with Developer ID, notarized by Apple')}</li>`;
  const soon = `<li>${ic('download')}${t('Первый выпуск готовится', 'The first release is on its way')}</li>`;
  return `${released(get, wait)}
<ul class="fine">${released(signed, soon)}<li>${ic('code')}${t('Бесплатно, с открытым кодом. Для\u00a0Mac с\u00a0Apple\u00a0silicon или\u00a0Intel', 'Free and open source. For\u00a0Macs with\u00a0Apple\u00a0silicon or\u00a0Intel')}</li></ul>`;
}

/** Только свои файлы: ни чужих скриптов, ни счётчиков. Заголовком на GitHub Pages это не задать. */
const CSP =
  "default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'";

/**
 * Страница целиком. `path` — адрес без языка: '' для главной, 'npm-…/' для остальных.
 * `up` ведёт к корню сайта. Адреса относительные, поэтому сайт открывается с любого сервера.
 */
export function shell({ lang, path, title, about, body, up, ver, search = true }) {
  const t = speak(lang);
  const at = (l) => SITE + l.dir + path;
  const to = (l, p = path) => up + l.dir + p || './';
  const seo = search
    ? `<link rel="canonical" href="${at(lang)}">
${LANGS.map((l) => `<link rel="alternate" hreflang="${l.tag}" href="${at(l)}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${at(ENGLISH)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Yakor">
<meta property="og:url" content="${at(lang)}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${about}">
<meta property="og:image" content="${SITE}og/${lang.id}.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="${lang.og}">
<meta name="twitter:card" content="summary_large_image">`
    : '<meta name="robots" content="noindex">';
  const menu = LANGS.map(
    (l) =>
      `<li><a href="${to(l)}" lang="${l.tag}" hreflang="${l.tag}"${l === lang ? ' aria-current="true"' : ''}>${l.name}${ic('check')}</a></li>`,
  ).join('');
  return `<!doctype html>
<html lang="${lang.tag}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${about}">
${seo}
<meta name="color-scheme" content="light dark">
<link rel="icon" type="image/svg+xml" href="${up}icon.svg?${ver}">
<link rel="preload" as="font" type="font/woff2" href="${up}fonts/golos-text-${lang.id === 'ru' ? 'cyrillic' : 'latin'}.woff2" crossorigin>
<link rel="stylesheet" href="${up}site.css?${ver}">
<script src="${up}site.js?${ver}" defer></script>
</head>
<body>
<header class="top wide"><a class="brand" href="${to(lang, '')}">${markSmall}Yakor</a><nav><a href="${REPO}">GitHub</a><details class="lang" data-menu><summary aria-label="${t('Язык', 'Language')}: ${lang.name}">${ic('globe')}<span>${lang.name}</span>${ic('chevronDown')}</summary><ul>${menu}</ul></details></nav></header>
<main class="wide">
${body}
</main>
<footer class="bottom wide"><a href="${doc(lang, 'docs/repository.md')}">${t('Для владельца репозитория', 'For repository owners')}</a><a href="${REPO}/blob/main/LICENSE">${t('Лицензия Apache 2.0', 'Apache 2.0 license')}</a><a href="${doc(lang, 'SECURITY.md')}">${t('Безопасность', 'Security')}</a><a href="${REPO}/issues">${t('Сообщить о проблеме', 'Report a problem')}</a><a href="${doc(lang, 'README.md', lang.id === 'ru' ? '#как-удалить' : '#uninstall')}">${t('Как удалить', 'How to uninstall')}</a></footer>
</body>
</html>
`;
}
