/** Языки Yakor в порядке списка в настройках, каждый назван на себе самом. */
export const LANGS = {
  de: 'Deutsch',
  en: 'English',
  es: 'Español',
  fr: 'Français',
  pt: 'Português (Brasil)',
  ru: 'Русский',
  zh: '简体中文',
} as const;
export type Lang = keyof typeof LANGS;
/** `auto` — как в macOS. */
export type LangChoice = Lang | 'auto';

export const isLang = (v: unknown): v is Lang => typeof v === 'string' && Object.hasOwn(LANGS, v);
export const isChoice = (v: unknown): v is LangChoice => v === 'auto' || isLang(v);

/** Первый из языков macOS, который у нас есть. `system` — список вида `['zh-Hant-TW', 'en-RU']`. */
export function pickLang(system: readonly string[]): Lang {
  for (const tag of system) {
    const [lang = '', ...rest] = tag.toLowerCase().split(/[-_]/);
    // Упрощённое письмо вместо традиционного не предлагаем: лучше следующий язык человека.
    const other = rest.includes('hant') || (!rest.includes('hans') && rest.some((r) => ['tw', 'hk', 'mo'].includes(r)));
    if (isLang(lang) && !(lang === 'zh' && other)) return lang;
  }
  return 'en';
}
