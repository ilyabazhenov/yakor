import type { X509Certificate } from 'node:crypto';
import type { Root } from '../core/cert.ts';
import type { Label, Say } from '../i18n/say.ts';
import type { ToolKind } from '../shared/model.ts';

/** Связка ключей среди инструментов особая: она первая, и её меняют с паролем. */
export const KEYCHAIN = 'keychain';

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
  /** Для показа. Сравниваем установки только по `id`: имя бывает фразой. */
  name: Label;
  detail: Label;
  who: Label;
  /** Папка или файл, который меняем. */
  path: string;
  where?: string | undefined;
  versions?: string | undefined;
  /** Только у Java: старшая версия и программа, внутри которой она лежит. Такую Java не меняем. */
  major?: number | undefined;
  inside?: string | undefined;
}
export interface Trouble {
  /** `unsure` — посмотреть не удалось. Это не значит, что сертификат пропал. */
  kind: 'own' | 'admin' | 'sealed' | 'unsure';
  title: Label;
  text: Label;
  command?: string | undefined;
  /** Это не команда, а строка для файла настроек. */
  line?: boolean | undefined;
  /** Сделанное человеком Yakor не увидит. */
  unseen?: boolean | undefined;
}
export interface Look {
  /** Каким из искомых сертификатов доверяет. */
  has: string[];
  /** Почему Yakor не может менять это сам. Не зависит от того, есть ли уже нужные сертификаты. */
  trouble?: Trouble | undefined;
}
export interface EnvNeed {
  name: string;
  value: string;
  /** Без этого файла переменную не ставим: программа упадёт. */
  file?: string | undefined;
}
export interface Words {
  now: Label;
  then: Label;
  file?: Label | undefined;
}
export interface Change {
  add: Cert[];
  remove: Cert[];
  /** Всё своё, что должно быть здесь после изменения. Свои файлы собираем только отсюда, а не из прежнего содержимого. */
  keep: Cert[];
}
/** Куда ставим доверие. Одинаково для связки ключей и всех инструментов. */
export interface Target {
  /** Включается целиком, а не по сертификату. */
  readonly whole?: boolean;
  detect(): Promise<Installation[]>;
  inspect(i: Installation, want: Cert[]): Promise<Look>;
  /** Меняет ровно это. Файл изменился во время работы — ошибка, и всё остаётся как было. */
  apply(i: Installation, change: Change, step?: (n: number) => void): Promise<void>;
  /** Собрать свой файл заново: корни системы могли измениться. */
  refresh?(keep: Cert[]): Promise<void>;
  /** Убрать временные файлы после обрыва. */
  sweep?(i: Installation): void;
  /**
   * Что здесь лежит от Yakor. Это не то же, что «доверяет»: истёкший лежит, но ему не верят. Свои записи узнаём по
   * пометке, а где пометки нет — выбираем из `known`. `null` — посмотреть не удалось.
   */
  mine(i: Installation, known: Root[]): Promise<Root[] | null>;
  /** Команда, которой человек уберёт своё сам, если у Yakor нет прав. */
  removal?(i: Installation, fps: string[]): string;
  /** Какие переменные нужны, пока здесь есть сертификаты Yakor. */
  needs?(i: Installation): EnvNeed[];
  words(i: Installation): Words;
  /** За какими файлами следить. */
  watch?(i: Installation): string[];
}

/** Связка ключей: окно с паролем можно снять. */
export interface Keys extends Target {
  cancel(): void;
  /** Все сертификаты Mac. `system` — корни самой системы. Только читает. */
  all(): Promise<{ x: X509Certificate; system: boolean }[]>;
}
/** Переменные окружения человека. */
export interface Env {
  forget(): void;
  value(name: string): Promise<string>;
  proxy(): Promise<Record<string, string>>;
  /** Возвращает переменные, которых терминал до этого не видел: открытые терминалы о них не узнают. */
  sync(needs: EnvNeed[]): Promise<string[]>;
  /** Что сделать человеку, когда переменных Yakor больше нет. */
  goodbye(): Label;
}

/** Сбой, о котором есть что сказать человеку. Слова любой другой ошибки не показываем: в них бывают пути и имена. */
export class Failure extends Error {
  readonly say: Say;
  constructor(say: Say) {
    super(say.k);
    this.say = say;
  }
}
/** Человек закрыл окно macOS. Это отмена, а не ошибка. */
export class Cancelled extends Error {}
/** Файл поменялся, пока мы работали. */
export class Changed extends Error {}
