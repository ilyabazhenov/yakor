import { useEffect, useRef, type ReactNode } from 'react';
import { Icon, type IconName } from './kit/Icon';
import { Act } from './parts';
import { useActions, useSnapshot, useTick } from './store.ts';
import { ago, count, gone, plural, waits, when, yes } from './words.ts';

const Item = ({
  kind,
  icon,
  title,
  text,
  children,
}: {
  kind: string;
  icon: IconName;
  title: string;
  text: string;
  children?: ReactNode;
}) => (
  <div className="yk-pop-item">
    <span className={`yk-pop-ic is-${kind}`}>
      <Icon name={icon} />
    </span>
    <div className="yk-cell">
      <div className="yk-name">{title}</div>
      <div className="yk-meta">{text}</div>
      {children}
    </div>
  </div>
);

/** Окошко у значка в строке меню: что случилось и одно действие. */
export function Tray() {
  useTick();
  const s = useSnapshot();
  const { send } = useActions();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current!;
    const o = new ResizeObserver(() => window.yakor.resizeTray(el.offsetHeight));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const lost = s?.tools.filter((t) => count(t, 'lost')) ?? [];
  const wait = s ? waits(s) : [];
  const n = s ? yes(s).length : 0;
  const old = s ? gone(s) : undefined;
  const left = s?.tools.find((t) => t.trouble?.kind === 'left');
  const deaf = s?.sources.find((r) => r.problem?.told);
  const fixing = s?.busy?.what === 'fix';
  return (
    <div className="yk-win yk-tray">
      <div className="yk-pop" ref={box}>
        {!s?.ready && <Item kind="off" icon="clock" title="Осматриваю этот Mac" text="Это займёт несколько секунд" />}
        {s?.damaged && (
          <Item
            kind="bad"
            icon="alert"
            title="Данные Yakor не прочитались"
            text="Откройте Yakor и решите, что с ними делать"
          />
        )}
        {s?.ready && lost.length > 0 && (
          <Item
            kind="bad"
            icon="alert"
            title={
              lost.length === 1
                ? `${lost[0]!.name} не доверяет сертификатам`
                : `${lost.length} ${plural(lost.length, 'инструмент', 'инструмента', 'инструментов')} не ${lost.length === 1 ? 'доверяет' : 'доверяют'} сертификатам`
            }
            text={s.failed ? s.failed.text : s.broken ? `Замечено ${when(s.broken.at)}` : 'Нужно исправить'}
          >
            <Act variant="primary" busy={fixing} dis={!!s.busy || s.damaged} onClick={() => void send('fix', null)}>
              {fixing ? 'Исправляю' : 'Исправить'}
            </Act>
          </Item>
        )}
        {s?.ready && old && (
          <Item
            kind="attn"
            icon="shield"
            title="Сертификат убран из источника"
            text={`Компании больше не нужен ${old.name}`}
          >
            <Act onClick={() => window.yakor.open('home')}>Посмотреть</Act>
          </Item>
        )}
        {s?.ready && wait.length > 0 && (
          <Item
            kind="attn"
            icon="shield"
            title={wait.length > 1 ? `Новые сертификаты: ${wait.length}` : 'Новый сертификат'}
            text={wait.length > 1 ? 'Ждут вашего решения' : `${wait[0]!.name} ждёт решения`}
          >
            <Act onClick={() => window.yakor.open(`ask:${wait[0]!.fp}`)}>Посмотреть</Act>
          </Item>
        )}
        {s?.ready && !s.damaged && left && (
          <Item kind="attn" icon="alert" title="Сертификат остался" text={`${left.name}: убрать его Yakor не смог`}>
            <Act onClick={() => window.yakor.open('home')}>Что делать</Act>
          </Item>
        )}
        {s?.ready && deaf && (
          <Item
            kind="attn"
            icon="branch"
            title="Репозиторий не читается"
            text={`Новых сертификатов из «${deaf.name}» Yakor не увидит`}
          >
            <Act onClick={() => window.yakor.open('sources')}>Что делать</Act>
          </Item>
        )}
        {s?.ready &&
          !s.damaged &&
          !deaf &&
          !left &&
          !lost.length &&
          !wait.length &&
          !old &&
          (n ? (
            <Item
              kind="ok"
              icon="check"
              title="Всё на месте"
              text={`Инструменты доверяют ${n} ${plural(n, 'сертификату', 'сертификатам', 'сертификатам')}`}
            />
          ) : (
            <Item kind="off" icon="anchor" title="Сертификатов компании нет" text="Подключите репозиторий в Yakor" />
          ))}
        <footer>
          <span className="yk-quiet grow">{s?.checkedAt ? `Проверено ${ago(s.checkedAt)}` : ''}</span>
          <Act variant="ghost" onClick={() => window.yakor.open('home')}>
            Открыть Yakor
          </Act>
        </footer>
      </div>
    </div>
  );
}
