import type { KeyboardEvent } from 'react';
import type { CertView, Pair, Snapshot, ToolView } from '../../shared/model.ts';
import { Icon } from '../kit/Icon';
import { Act, Empty, Hex, Kv, Ok, Quiet, State, TOOL_ICON, type Ctx } from '../parts';
import { useCopy } from '../store.ts';
import { day, left, plural, replacement } from '../words.ts';

const isGone = (c: CertView) => c.decision === 'yes' && !!c.goneAt && !c.kept;
function hint(c: CertView): string {
  if (c.decision === 'no') return 'Не установлен';
  if (c.decision === 'wait') return 'Ждёт решения';
  if (isGone(c)) return 'Убран из источника';
  if (c.daysLeft < 0) return `Истёк ${day(c.to)}`;
  if (c.soon)
    return `Истекает ${c.daysLeft ? `через ${c.daysLeft} ${plural(c.daysLeft, 'день', 'дня', 'дней')}` : 'сегодня'}`;
  return `До ${day(c.to)}`;
}
const attn = (c: CertView) => c.decision === 'wait' || (c.decision === 'yes' && (isGone(c) || c.soon));

function Trust({ t, pair, busy }: { t: ToolView; pair: Pair; busy: boolean }) {
  if (pair === 'ok') return <Ok text="Установлен" />;
  if (pair === 'lost') return busy ? <State kind="busy">Ставлю</State> : <State kind="bad">Нет</State>;
  if (pair === 'own' || pair === 'admin' || pair === 'sealed' || pair === 'unsure')
    return <State kind="attn">{t.trouble?.title ?? 'Не настроен'}</State>;
  return <Quiet>Не установлен</Quiet>;
}

function Detail({ s, c, x }: { s: Snapshot; c: CertView; x: Ctx }) {
  const [done, copy] = useCopy();
  const lost = s.tools.filter((t) => t.pairs[c.fp] === 'lost');
  const mine = c.decision === 'yes';
  const old = isGone(c);
  return (
    <div className="yk-detail">
      <header className="yk-dhead">
        <h1 tabIndex={-1}>{c.name}</h1>
        {mine && !old && (
          <Act variant="danger" dis={!!s.busy} onClick={() => void x.send('remove', { fp: c.fp })}>
            Убрать отовсюду
          </Act>
        )}
        <p className="yk-sub">
          Корневой сертификат,{' '}
          {c.group === 'Из файла'
            ? 'добавлен из файла'
            : c.group === 'На этом Mac'
              ? 'найден на этом Mac'
              : `из репозитория «${c.group}»`}
        </p>
      </header>
      {c.decision === 'wait' && (
        <div className="yk-note is-attn">
          <span className="grow">Не установлен: ждёт вашего решения</span>
          <Act variant="primary" onClick={() => x.go(`ask:${c.fp}`)}>
            Посмотреть
          </Act>
        </div>
      )}
      {c.decision === 'no' && (
        <div className="yk-note">
          <span className="grow">Не установлен по вашему решению</span>
          <Act onClick={() => x.go(`ask:${c.fp}`)}>Пересмотреть</Act>
        </div>
      )}
      {old && (
        <div className="yk-note is-attn">
          <span className="grow">Компания убрала его из репозитория. Доверять ему больше не стоит</span>
          <Act variant="ghost" onClick={() => void x.send('keep', { fp: c.fp })}>
            Оставить
          </Act>
          <Act variant="primary" dis={!!s.busy} onClick={() => void x.send('remove', { fp: c.fp })}>
            Убрать отовсюду
          </Act>
        </div>
      )}
      <section className="yk-life">
        <div className="yk-life-top">
          <h3>Срок действия</h3>
          <span className={c.soon ? 'is-attn' : ''}>
            {c.daysLeft < 0 ? 'Срок закончился' : `${c.soon ? 'Остаётся' : 'Ещё'} ${left(c.daysLeft)}`}
          </span>
        </div>
        <div className={`yk-track${c.soon ? ' is-attn' : ''}`}>
          <i style={{ width: `${c.past}%` }} />
        </div>
        <div className="yk-life-ends">
          <span>{day(c.from)}</span>
          <span>{day(c.to)}</span>
        </div>
        {c.soon && mine && !old && <p className="yk-advice">{replacement(s, c)}</p>}
      </section>
      {mine && (
        <section>
          <h3>Где установлен</h3>
          <ul className="yk-where">
            {s.tools.map((t) => (
              <li key={t.id}>
                <Icon name={TOOL_ICON[t.kind]} />
                <span className="grow">{t.name}</span>
                <Trust t={t} pair={t.pairs[c.fp] ?? 'none'} busy={s.busy?.what === 'fix'} />
              </li>
            ))}
          </ul>
          {lost.length > 0 && (
            <div className="yk-note">
              <span className="grow">{lost.map((t) => t.name).join(', ')}: сертификат пропал</span>
              <Act dis={!!s.busy} onClick={() => void x.send('fix', null)}>
                Исправить
              </Act>
            </div>
          )}
        </section>
      )}
      {mine && (
        <section>
          <div className="yk-life-top">
            <h3>Отпечаток SHA-256</h3>
            <Act variant="ghost" icon={done ? 'check' : 'copy'} onClick={() => copy(c.fp, c.fp)}>
              {done ? 'Скопировано' : 'Скопировать'}
            </Act>
          </div>
          <Hex fp={c.fp} />
        </section>
      )}
      <section>
        <Kv
          rows={[
            ['Откуда', c.origin],
            c.installedAt && mine && ['Установлен', day(c.installedAt)],
            c.limited && ['Ограничение', 'Только адреса, записанные в сертификате. Java это не соблюдает'],
          ]}
        />
      </section>
    </div>
  );
}

export function Certs({ s, x, at, setAt }: { s: Snapshot; x: Ctx; at: string; setAt: (fp: string) => void }) {
  const cur = s.certs.find((c) => c.fp === at) ?? s.certs[0];
  const groups = [...new Set(s.certs.map((c) => c.group))];
  const keys = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    const from = (e.target as HTMLElement).closest('.yk-cert');
    if (!step || !from) return;
    e.preventDefault();
    const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('.yk-cert')];
    const next = all[all.indexOf(from as HTMLButtonElement) + step];
    next?.focus();
    next?.click();
  };
  return (
    <main className="yk-main is-split">
      <div className="yk-master">
        <header className="yk-bar">
          <h2>Сертификаты</h2>
          <span className="grow" />
          <Act variant="ghost" icon="plus" label="Добавить из файла" tipAlign="end" onClick={x.addFile} />
        </header>
        <div className="yk-master-list" onKeyDown={keys}>
          {groups.map((g) => (
            <div key={g} role="group" aria-label={g}>
              <div className="hx-nav-label">{g}</div>
              {s.certs
                .filter((c) => c.group === g)
                .map((c) => (
                  <button
                    key={c.fp}
                    className={`yk-cert${c === cur ? ' is-on' : ''}`}
                    aria-current={c === cur || undefined}
                    onClick={() => setAt(c.fp)}
                  >
                    <span className="yk-name">{c.name}</span>
                    <span className={`yk-meta${attn(c) ? ' is-attn' : ''}`}>{hint(c)}</span>
                  </button>
                ))}
            </div>
          ))}
          {!cur && <p className="yk-quiet yk-none">Пока пусто</p>}
        </div>
      </div>
      {cur ? (
        <Detail key={cur.fp} s={s} c={cur} x={x} />
      ) : (
        <div className="yk-detail">
          <Empty title="Сертификатов нет" text="Подключите репозиторий компании или добавьте файл.">
            <Act onClick={x.addRepo}>Подключить репозиторий</Act>
          </Empty>
        </div>
      )}
    </main>
  );
}
