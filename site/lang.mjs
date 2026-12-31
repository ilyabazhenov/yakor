// Языки сайта, те же, что в приложении. Русский и английский тексты стоят парами в коде страниц,
// остальные лежат в lang/<язык>.mjs: ключ — английская фраза. Поменялась фраза — сборка остановится и назовёт её.
import de from './lang/de.mjs';
import es from './lang/es.mjs';
import fr from './lang/fr.mjs';
import pt from './lang/pt.mjs';
import zh from './lang/zh.mjs';

/** Порядок как в меню выбора. `dir` — папка на сайте, `tag` — язык для браузера и поиска. */
export const LANGS = [
  { id: 'de', dir: 'de/', tag: 'de', og: 'de_DE', name: 'Deutsch', words: de },
  { id: 'en', dir: '', tag: 'en', og: 'en_US', name: 'English' },
  { id: 'es', dir: 'es/', tag: 'es', og: 'es_ES', name: 'Español', words: es },
  { id: 'fr', dir: 'fr/', tag: 'fr', og: 'fr_FR', name: 'Français', words: fr },
  {
    id: 'pt',
    dir: 'pt/',
    tag: 'pt-BR',
    og: 'pt_BR',
    name: 'Português (Brasil)',
    words: pt,
  },
  { id: 'ru', dir: 'ru/', tag: 'ru', og: 'ru_RU', name: 'Русский' },
  {
    id: 'zh',
    dir: 'zh/',
    tag: 'zh-Hans',
    og: 'zh_CN',
    name: '简体中文',
    words: zh,
  },
];
export const ENGLISH = LANGS.find((l) => l.id === 'en');

/** Какие английские фразы встретились: по ним тест находит лишние переводы. */
export const used = new Set();

/** Переводчик для страницы: `t(русский, английский)`. */
export const speak = (lang) => (ru, en) => {
  used.add(en);
  if (lang.id === 'ru') return ru;
  if (lang.id === 'en') return en;
  const text = lang.words[en];
  if (!text) throw new Error(`Нет перевода, site/lang/${lang.id}.mjs: ${en}`);
  return text;
};
