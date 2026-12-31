import { useState, type ReactNode } from 'react';
import type { Snapshot, ToolView } from '../../shared/model.ts';
import { Icon, type IconName } from '../kit/Icon';
import { Spinner } from '../kit/Spinner';
import { Act, Bar100, Kv, Ok, Page, Quiet, Rich, State, Tile, TOOL_ICON, type Ctx } from '../parts';
import { useCopy } from '../store.ts';
import { ago, certsN, count, day, gone, plural, replacement, waits, when, yes } from '../words.ts';

const HERO: Record<string, IconName> = { ok: 'check', bad: 'alert', attn: 'alert', off: 'undo' };
function Hero({
  kind,
  eyebrow,
  title,
  text,
  children,
}: {
  kind: 'ok' | 'bad' | 'attn' | 'off' | 'busy';
  eyebrow: string;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <section className={`yk-hero is-${kind}-h`} aria-live="polite">
      <div className={`yk-eyebrow is-${kind}`}>
        {kind === 'busy' ? <Spinner /> : <Icon name={HERO[kind]!} />}
        {eyebrow}
      </div>
      <h1 tabIndex={-1}>{title}</h1>
      <p>{text}</p>
      {children}
    </section>
  );
}
const Acts = ({ children }: { children: ReactNode }) => <div className="yk-acts">{children}</div>;

const ASK = ['', 'Один вопрос', 'Два вопроса', 'Три вопроса', 'Четыре вопроса'];
/** Что Yakor не решит сам. Закрытую Java внутри чужой программы человек тоже не исправит, о ней не зовём. */
const stuck = (s: Snapshot) =>
  s.tools.filter(
    ({ trouble: t }) => t && (t.kind === 'left' || (yes(s).length > 0 && ['own', 'admin', 'site'].includes(t.kind))),
  );

function Main({ s, x }: { s: Snapshot; x: Ctx }) {
  const have = yes(s);
  const n = have.length;
  const wait = waits(s);
  const lost = s.tools.filter((t) => count(t, 'lost'));
  const off = s.tools.filter((t) => count(t, 'off'));
  const old = gone(s);
  const src = s.sources.find((r) => r.problem);
  const help = stuck(s);
  const other = s.tools.filter((t) => count(t, 'sealed') || count(t, 'unsure'));
  const checked = s.checkedAt ? `Проверено ${ago(s.checkedAt)}` : 'Смотрю, что на этом Mac';

  if (s.damaged)
    return (
      <Hero
        kind="bad"
        eyebrow="Нужно ваше решение"
        title="Данные Yakor не прочитались"
        text="Yakor ничего не меняет, установленные сертификаты работают. Если начать заново, Yakor найдёт то, что ставил сам, по своим пометкам в инструментах. Источники нужно будет подключить снова, история не вернётся."
      >
        <Acts>
          <Act variant="primary" big onClick={() => void x.send('reset', null)}>
            Начать заново
          </Act>
        </Acts>
      </Hero>
    );
  if (s.busy?.what === 'fix') {
    const { tool = 'инструменты', step = 1, of = 1, human } = s.busy;
    return (
      <Hero
        kind="busy"
        eyebrow={human ? 'Подтвердите в окне macOS' : `Добавляю сертификат ${step} из ${of}`}
        title={`Исправляю ${tool}`}
        text={
          human
            ? 'macOS спрашивает пароль или Touch ID при каждом изменении связки ключей.'
            : 'Если что-то пойдёт не так, прежний файл останется на месте.'
        }
      >
        <Bar100 value={((step - 0.5) / of) * 100} label={`Исправляю ${tool}`} />
      </Hero>
    );
  }
  if (s.busy?.what === 'remove' || (s.busy?.what === 'install' && n))
    return (
      <Hero
        kind="busy"
        eyebrow={s.busy.human ? 'Подтвердите в окне macOS' : 'Это займёт несколько секунд'}
        title={s.busy.what === 'remove' ? 'Убираю сертификаты' : 'Устанавливаю сертификат'}
        text={
          s.busy.human
            ? 'macOS спрашивает пароль или Touch ID при каждом изменении связки ключей.'
            : `Меняю настройки${s.busy.tool ? `: ${s.busy.tool}` : ' инструментов'}.`
        }
      />
    );
  if (old)
    return (
      <Hero
        kind="attn"
        eyebrow={`Убран из источника ${when(old.goneAt!)}`}
        title={`«${old.name}» больше не нужен`}
        text="Компания убрала этот сертификат из репозитория. Обычно это значит, что доверять ему больше не стоит."
      >
        <Acts>
          <Act variant="primary" big onClick={() => void x.send('remove', { fp: old.fp })}>
            Убрать отовсюду
          </Act>
          <Act variant="ghost" big onClick={() => void x.send('keep', { fp: old.fp })}>
            Оставить
          </Act>
        </Acts>
      </Hero>
    );
  if (lost.length) {
    const [t] = lost;
    const m = lost.reduce((a, l) => a + count(l, 'lost'), 0);
    const title =
      lost.length === 1
        ? `${t!.name} не доверяет сертификатам компании`
        : `${lost.length} ${plural(lost.length, 'инструмент', 'инструмента', 'инструментов')} не ${plural(lost.length, 'доверяет', 'доверяют', 'доверяют')} сертификатам компании`;
    if (s.failed)
      return (
        <Hero
          kind="bad"
          eyebrow="Не удалось исправить"
          title={lost.length === 1 ? `${t!.name} всё ещё не доверяет сертификатам` : title}
          text={s.failed.text}
        >
          <Acts>
            <Act variant="primary" big onClick={() => void x.send('fix', null)}>
              Повторить
            </Act>
          </Acts>
        </Hero>
      );
    const why =
      lost.length > 1
        ? `Их настройка изменилась не в Yakor: ${lost.map((l) => l.name).join(', ')}.`
        : t!.kind === 'java'
          ? 'Список сертификатов этой Java сбросился: так бывает после обновления. Maven и Gradle не откроют внутренние сайты.'
          : `Настройка изменилась не в Yakor. Внутренние сайты не откроют: ${t!.who}.`;
    return (
      <Hero
        kind="bad"
        eyebrow={s.broken ? `Замечено ${when(s.broken.at)}` : 'Нужно исправить'}
        title={title}
        text={why}
      >
        <Acts>
          <Act variant="primary" big onClick={() => void x.send('fix', null)}>
            Исправить
          </Act>
          <Quiet>Добавит {certsN(lost.length === 1 ? m : n)}. Действие можно отменить</Quiet>
        </Acts>
      </Hero>
    );
  }
  if (!n && wait.length)
    return (
      <Hero
        kind="attn"
        eyebrow="Нужно ваше решение"
        title={`Подтвердите ${certsN(wait.length)}`}
        text="Пока вы не согласитесь, Yakor ничего не установит."
      >
        <Acts>
          <Act variant="primary" big onClick={() => x.go(`ask:${wait[0]!.fp}`)}>
            {wait.length > 1 ? 'Посмотреть первый' : 'Посмотреть'}
          </Act>
        </Acts>
      </Hero>
    );
  if (!n && !help.length)
    return (
      <Hero
        kind="attn"
        eyebrow={checked}
        title="Сертификатов компании нет"
        text={
          s.sources.length
            ? 'Репозиторий подключён, но ни один сертификат не установлен.'
            : 'Подключите репозиторий, где компания хранит сертификаты.'
        }
      >
        <Acts>
          {s.sources.length ? (
            <Act big onClick={() => x.go('certs')}>
              Открыть сертификаты
            </Act>
          ) : (
            <Act variant="primary" big onClick={x.addRepo}>
              Подключить репозиторий
            </Act>
          )}
        </Acts>
      </Hero>
    );
  if (n && wait.length) {
    const m = wait.length;
    return (
      <Hero
        kind="attn"
        eyebrow="Нужно ваше решение"
        title={
          m > 1 ? `Ещё ${certsN(m)} ${plural(m, 'ждёт', 'ждут', 'ждут')} подтверждения` : `Подтвердите ${wait[0]!.name}`
        }
        text={`Пока вы не согласитесь, Yakor ${m > 1 ? 'их' : 'его'} не установит. ${n === 1 ? 'Ещё 1 сертификат' : `Остальные ${certsN(n)}`} на месте.`}
      >
        <Acts>
          <Act variant="primary" big onClick={() => x.go(`ask:${wait[0]!.fp}`)}>
            Посмотреть
          </Act>
        </Acts>
      </Hero>
    );
  }
  if (help.length)
    return (
      <Hero
        kind="attn"
        eyebrow="Нужно ваше участие"
        title={`${ASK[help.length] ?? `${help.length} вопросов`} Yakor не решит сам`}
        text={`Откройте строку «${help[0]!.name}»${help.length > 1 ? ' и другие отмеченные' : ''}: в ней написано, что случилось и что сделать.`}
      />
    );
  if (src)
    return (
      <Hero
        kind="bad"
        eyebrow={`Замечено ${when(src.problem!.since)}`}
        title={
          src.problem!.code === 'denied'
            ? `Нет доступа к репозиторию «${src.name}»`
            : `Репозиторий «${src.name}» не читается`
        }
        text="Установленные сертификаты работают, но новые из этого репозитория Yakor не увидит."
      >
        <Acts>
          <Act variant="primary" big onClick={() => x.go('sources', src.id)}>
            Что делать
          </Act>
        </Acts>
      </Hero>
    );
  if (off.length) {
    const [t] = off;
    const m = count(t!, 'off');
    const one = off.length === 1;
    return (
      <Hero
        kind="off"
        eyebrow="Вы отменили настройку"
        title={
          one
            ? `${t!.name} работает без ${m === n ? 'сертификатов компании' : `${m} ${plural(m, 'сертификата', 'сертификатов', 'сертификатов')} компании`}`
            : `Не настроены полностью: ${off.map((o) => o.name).join(', ')}`
        }
        text="Остальные инструменты доверяют компании. Yakor ничего не вернёт без вас."
      >
        <Acts>
          <Act big onClick={() => void x.send('redo', { tool: one ? t!.id : '*' })}>
            Настроить снова
          </Act>
        </Acts>
      </Hero>
    );
  }
  return (
    <Hero
      kind="ok"
      eyebrow={checked}
      title="Всё на месте"
      text={`${other.length ? 'Инструменты' : 'Все инструменты'} доверяют ${n} ${plural(n, 'сертификату', 'сертификатам', 'сертификатам')} компании.${other.length ? ` Кроме: ${other.map((t) => t.name).join(', ')}.` : ''}`}
    />
  );
}

function ToolState({ s, t }: { s: Snapshot; t: ToolView }) {
  const n = yes(s).length;
  const lost = count(t, 'lost');
  const off = count(t, 'off');
  if (s.busy?.what === 'fix' && s.busy.tool === t.name) return <State kind="busy">Исправляю</State>;
  if (lost) return <State kind="bad">{n === lost ? 'Не доверяет' : `Не хватает ${lost}`}</State>;
  if (t.trouble && (n || t.trouble.kind === 'left')) return <State kind="attn">{t.trouble.title}</State>;
  if (!n || off === n) return <Quiet>Не настроен</Quiet>;
  if (off) return <Quiet>{`Без ${off} ${plural(off, 'сертификата', 'сертификатов', 'сертификатов')}`}</Quiet>;
  return <Ok />;
}
function Tool({ s, t, x, open, toggle }: { s: Snapshot; t: ToolView; x: Ctx; open: boolean; toggle: () => void }) {
  const [done, copy] = useCopy();
  const n = yes(s).length;
  const off = count(t, 'off');
  return (
    <div className="yk-tool">
      <button className="yk-tool-head" aria-expanded={open} onClick={toggle}>
        <Tile icon={TOOL_ICON[t.kind]} />
        <span className="yk-tool-name" title={`${t.name} ${t.detail}`}>
          {t.name}
          <small>{t.detail}</small>
        </span>
        <span className="yk-tool-who">{t.who}</span>
        <ToolState s={s} t={t} />
        <span className="yk-chev">
          <Icon name="chevronDown" />
        </span>
      </button>
      {open && (
        <div className="yk-more">
          {t.trouble && (
            <p>
              <Rich>{t.trouble.text}</Rich>
            </p>
          )}
          {off > 0 && <p>Вы отменили настройку, поэтому Yakor не считает это поломкой.</p>}
          <Kv
            rows={[
              t.versions && ['Версии', t.versions],
              t.where && ['Где стоит', <code key="w">{t.where}</code>],
              !t.trouble &&
                (!n || off === n
                  ? ['Что изменится', <Rich key="t">{t.then}</Rich>]
                  : ['Как настроено', <Rich key="n">{t.now}</Rich>]),
              !t.trouble && n > off && t.file && ['Что изменено', <Rich key="f">{t.file}</Rich>],
            ]}
          />
          {off > 0 && <Act onClick={() => void x.send('redo', { tool: t.id })}>Настроить снова</Act>}
          {t.trouble?.fp && (
            <Act dis={!!s.busy} onClick={() => void x.send('remove', { fp: t.trouble!.fp! })}>
              Убрать
            </Act>
          )}
          {t.trouble?.command && (n > 0 || t.trouble.kind === 'left') && (
            <>
              <code className="yk-cmd">{t.trouble.command}</code>
              <Act icon={done ? 'check' : 'copy'} onClick={() => copy('cmd', t.trouble!.command!)}>
                {done ? 'Скопировано' : 'Скопировать команду'}
              </Act>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function First({ s, x }: { s: Snapshot; x: Ctx }) {
  const kinds = [...new Map(s.tools.map((t) => [t.kind, t])).values()];
  return (
    <main className="yk-main">
      <header className="yk-bar" />
      <div className="yk-body">
        <div className="yk-first">
          <span className="hx-mark" style={{ ['--mark' as string]: '72px' }}>
            <img src="./icon.svg" alt="" />
          </span>
          <h1 tabIndex={-1}>Сертификаты компании во всех инструментах</h1>
          <p>
            Подключите репозиторий, где компания хранит сертификаты. Yakor поставит их после вашего согласия и починит,
            если что-то сломается.
          </p>
          <Acts>
            <Act variant="primary" big onClick={x.addRepo}>
              Подключить репозиторий
            </Act>
            <Act big onClick={x.addFile}>
              Выбрать файл
            </Act>
          </Acts>
          {kinds.length > 0 && (
            <div className="yk-seen">
              <h3>Уже нашёл на этом Mac</h3>
              <ul>
                {kinds.map((t) => (
                  <li key={t.kind}>
                    <Icon name={TOOL_ICON[t.kind]} />
                    {t.kind === 'java' ? 'Java' : t.name}
                  </li>
                ))}
              </ul>
              <p className="yk-quiet">Пока ничего не менял</p>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

export function Home({ s, x }: { s: Snapshot; x: Ctx }) {
  const [open, setOpen] = useState('');
  if (s.first && !s.damaged) return <First s={s} x={x} />;
  const wait = waits(s);
  const have = yes(s);
  const urgent = !!gone(s) || s.tools.some((t) => count(t, 'lost'));
  const calm = !s.damaged && !urgent && !wait.length && !s.busy;
  const soon = calm ? have.find((c) => c.soon) : undefined;
  const checking = s.busy?.what === 'check';
  return (
    <Page
      title="Обзор"
      tools={
        <>
          {!checking && s.checkedAt && !(calm && !stuck(s).length) && (
            <span className="yk-quiet yk-when">Проверено {ago(s.checkedAt)}</span>
          )}
          <Act variant="ghost" icon="refresh" busy={checking} dis={!!s.busy} onClick={() => void x.send('check', null)}>
            {checking ? 'Проверяю' : 'Проверить'}
          </Act>
        </>
      }
    >
      <Main s={s} x={x} />
      {wait.length > 0 && have.length > 0 && urgent && !s.busy && !s.damaged && (
        <section className="yk-card">
          <Tile icon="shield" />
          <div className="yk-cell">
            <div className="yk-name">
              {wait.length > 1
                ? `${certsN(wait.length)} ${plural(wait.length, 'ждёт', 'ждут', 'ждут')} вашего решения`
                : 'Новый сертификат ждёт вашего решения'}
            </div>
            <div className="yk-meta">{wait.map((c) => c.name).join(', ')}</div>
          </div>
          <Act onClick={() => x.go(`ask:${wait[0]!.fp}`)}>Посмотреть</Act>
        </section>
      )}
      {soon && (
        <section className="yk-card">
          <Tile icon="clock" attn />
          <div className="yk-cell">
            <div className="yk-name">
              {soon.daysLeft < 0
                ? `${soon.name} истёк ${day(soon.to)}`
                : `${soon.name} истекает ${soon.daysLeft ? `через ${soon.daysLeft} ${plural(soon.daysLeft, 'день', 'дня', 'дней')}` : 'сегодня'}`}
            </div>
            <div className="yk-meta">{replacement(s, soon)}</div>
          </div>
          <Act onClick={() => x.go('certs', soon.fp)}>Открыть</Act>
        </section>
      )}
      <section>
        <h3>Инструменты на этом Mac</h3>
        <div className="yk-list">
          {s.tools.map((t) => (
            <Tool key={t.id} s={s} t={t} x={x} open={open === t.id} toggle={() => setOpen(open === t.id ? '' : t.id)} />
          ))}
        </div>
      </section>
    </Page>
  );
}
