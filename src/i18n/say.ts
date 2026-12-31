/**
 * Фраза как данные: ключ и значения. Словами её делает тот, кто показывает, — окно или main, на языке человека.
 * Движок и инструменты берут из `i18n` только этот файл, словарей они не знают.
 */
import type { ru } from './ru.ts';

type Words = typeof ru;
export type Key = keyof Words;
export type Value = string | number | Say | readonly Label[];
export interface Say {
  k: Key;
  v?: Record<string, Value> | undefined;
}
/** Имя или уже готовый текст приходит строкой, наши слова — ключом. */
export type Label = string | Say;

type Places<S> = S extends `${string}{${infer N}}${infer R}` ? N | Places<R> : never;
type PlacesOf<P> = P extends string ? Places<P> : 'n' | Places<P[keyof P]>;
/** Значения, без которых фраза не соберётся. Забытое место не даёт собрать приложение. */
export type Values<K extends Key> = [PlacesOf<Words[K]>] extends [never]
  ? []
  : [v: { [N in PlacesOf<Words[K]>]: N extends 'n' ? number : Value }];

export const say = <K extends Key>(k: K, ...[v]: Values<K>): Say => (v ? { k, v } : { k });
/** Несколько законченных предложений подряд. Точку между ними ставит словарь. */
export const lines = (all: readonly Label[]): Label => (all.length === 1 ? all[0]! : { k: '$stop', v: { all } });
