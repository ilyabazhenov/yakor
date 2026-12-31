import type { ToolKind } from '../shared/model.ts';

export interface Ran {
  code: number;
  out: string;
  err: string;
}
export interface RunOptions {
  /** Добавка к окружению. Остальное окружение движка программе не передаём. */
  env?: Record<string, string>;
  /** Предел, мс. `0` — ждать сколько угодно: перед человеком окно с паролем. */
  timeout?: number;
  cwd?: string;
  signal?: AbortSignal | undefined;
  /** Предел вывода, байт. */
  max?: number;
  /** Вывод побайтно (latin1), а не текстом. */
  binary?: boolean;
}
/** Запуск программы: только массив аргументов, никогда не строка для оболочки. */
export type Run = (bin: string, args: string[], o?: RunOptions) => Promise<Ran>;

export interface Cert {
  fp: string;
  name: string;
  der: Buffer;
}
export interface Installation {
  /** Без номера версии: после обновления это та же установка. */
  id: string;
  kind: ToolKind;
  name: string;
  detail: string;
  who: string;
  /** Папка или файл, который меняем. */
  path: string;
  where?: string | undefined;
  versions?: string | undefined;
}
export interface Trouble {
  kind: 'own' | 'admin' | 'sealed';
  title: string;
  text: string;
  command?: string | undefined;
}
export interface Look {
  /** Каким из искомых сертификатов доверяет. */
  has: string[];
  trouble?: Trouble | undefined;
}
export interface EnvNeed {
  name: string;
  value: string;
  /** Без этого файла переменную не ставим: программа упадёт. */
  file?: string | undefined;
}
export interface Words {
  now: string;
  then: string;
  file?: string | undefined;
}
/** Куда ставим доверие. Одинаково для связки ключей и всех инструментов. */
export interface Target {
  detect(): Promise<Installation[]>;
  inspect(i: Installation, want: Cert[]): Promise<Look>;
  /** Меняет ровно это. Файл изменился во время работы — ошибка, и всё остаётся как было. */
  apply(i: Installation, add: Cert[], remove: Cert[], step?: (n: number) => void): Promise<void>;
  /** Какие переменные нужны, пока здесь есть сертификаты Yakor. */
  needs?(i: Installation): EnvNeed[];
  words(i: Installation): Words;
  /** За какими файлами следить. */
  watch?(i: Installation): string[];
}

/** Человек закрыл окно macOS. Это отмена, а не ошибка. */
export class Cancelled extends Error {}
/** Файл поменялся, пока мы работали. */
export class Changed extends Error {}
