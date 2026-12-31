import { useEffect, useRef, useState } from 'react';
import { cleanFp } from '../core/text.ts';
import type { CertView, Outcome, Preview, Snapshot } from '../shared/model.ts';
import { StatusLine, TextInput } from './kit/Field';
import { Icon } from './kit/Icon';
import { Act, Hex, Kv, Quiet, Rich, Sheet, State, TOOL_ICON, type Ctx } from './parts';
import { certsN, day, left, plural, PROBLEM, when } from './words.ts';

/** Согласие: установить можно, только когда введённый отпечаток совпал. Последнее слово у движка, он сверяет сам. */
export function CertDialog({
  s,
  c,
  x,
  close,
  hold,
}: {
  s: Snapshot;
  c: CertView;
  x: Ctx;
  close: () => void;
  /** Идёт установка: окно остаётся, что бы ни случилось вокруг. */
  hold: (on: boolean) => void;
}) {
  const [typed, setTyped] = useState('');
  const [where, setWhere] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Extract<Outcome, { ok: false }> | null>(null);
  const got = cleanFp(typed);
  const full = got.length === 64;
  const same = got === c.fp;
  const part = !!got && c.fp.startsWith(got) && !full;
  const junk = !!typed.trim() && !got;
  const bad = junk || (!!got && !same && !part);
  const theirs = got.match(/.{1,4}/g) ?? [];
  const into = s.tools.filter(
    (t) =>
      !t.trouble ||
      !['own', 'admin', 'sealed'].includes(t.trouble.kind) ||
      (t.trouble.kind === 'own' && t.trouble.command),
  );
  const n = into.length - 1;

  /** Связка ключей уже поменялась: отменить можно только обычной отменой, после конца. */
  const late = busy && c.decision === 'yes';
  const leave = () => (late ? undefined : busy ? void x.send('cancelInstall', null, true) : close());
  const install = async () => {
    if (!same || busy) return;
    setBusy(true);
    hold(true);
    setError(null);
    const r = await x.send('approve', { fp: c.fp, typed }, true);
    setBusy(false);
    hold(false);
    if (!r.ok) return setError(r);
    x.say({ text: r.text ?? '', ok: true, event: r.event, word: 'Отменить' });
    close();
  };
  const decline = async () => {
    close();
    if (c.decision === 'wait') await x.send('decline', { fp: c.fp });
  };
  const note = error ? (
    <StatusLine tone={error.code === 'cancelled' ? 'attn' : 'error'}>{error.text}</StatusLine>
  ) : same ? (
    <StatusLine tone="ok">Отпечатки совпали. macOS попросит пароль или Touch ID</StatusLine>
  ) : junk ? (
    <StatusLine tone="error">Это не похоже на отпечаток SHA-256</StatusLine>
  ) : bad ? (
    <StatusLine tone="error">
      Отпечатки разные. Не устанавливайте этот сертификат и сообщите команде безопасности
    </StatusLine>
  ) : (
    <p className="hx-field-note">
      {part ? `Введено ${got.length} из 64 знаков` : 'Установить можно только после сверки'}
    </p>
  );
  return (
    <Sheet
      title={`Установить ${c.name}?`}
      lead="Mac будет доверять всем сайтам, которые подтверждены этим сертификатом. Соглашайтесь, только если его выпустила ваша компания."
      note={note}
      onClose={leave}
      onEnter={() => void install()}
      foot={
        <>
          {busy ? (
            <span className="yk-quiet grow">{late ? 'Настраиваю инструменты' : 'Подтвердите в окне macOS'}</span>
          ) : (
            <>
              <span className="yk-pull">
                <Act variant="ghost" big onClick={() => void decline()}>
                  Не доверять
                </Act>
              </span>
              <span className="grow" />
            </>
          )}
          <Act big dis={late} onClick={leave}>
            {busy ? 'Отменить' : 'Позже'}
          </Act>
          <Act variant="primary" big dis={!same} busy={busy} onClick={() => void install()}>
            Установить
          </Act>
        </>
      }
    >
      <Kv
        rows={[
          [
            'Откуда',
            c.goneAt ? <span className="yk-state is-attn">Компания убрала его из репозитория</span> : c.origin,
          ],
          c.commit?.author && ['Автор в коммите', `${c.commit.author}, ${when(c.commit.date)}`],
          ['Действует', `до ${day(c.to)} года${c.soon ? `, осталось ${left(c.daysLeft)}` : ''}`],
          c.limited && ['Ограничение', 'Только адреса, записанные в сертификате. Java это не соблюдает'],
          [
            'Куда встанет',
            <span className="yk-into" key="i">
              <span>{`Связка ключей${n > 0 ? ` и ${n} ${plural(n, 'инструмент', 'инструмента', 'инструментов')}` : ''}`}</span>
              <Act variant="ghost" aria-expanded={where} onClick={() => setWhere(!where)}>
                {where ? 'Скрыть' : 'Показать'}
              </Act>
            </span>,
          ],
        ]}
      />
      {where && (
        <ul className="yk-files">
          {into.map((t) => (
            <li key={t.id}>
              <Icon name={TOOL_ICON[t.kind]} />
              <span>{t.name}</span>
              <span className="yk-quiet">{t.file ? <Rich>{t.file}</Rich> : 'новая запись'}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="yk-fp">
        <h3>Отпечаток SHA-256</h3>
        {full ? (
          <Hex fp={c.fp} mark={(g, i) => (theirs[i] === g ? (same ? 'is-same' : '') : 'is-diff')} />
        ) : (
          <p className="yk-veil">
            Появится после сверки. Возьмите отпечаток с портала безопасности, а не из репозитория.
          </p>
        )}
      </div>
      <label className="hx-field">
        <span className="hx-field-label">Отпечаток с портала безопасности</span>
        <TextInput
          className="yk-mono"
          data-in="fp"
          readOnly={busy}
          maxLength={400}
          value={typed}
          invalid={bad}
          placeholder="Вставьте, чтобы сверить"
          onChange={(e) => {
            setTyped(e.target.value);
            setError(null);
          }}
        />
      </label>
    </Sheet>
  );
}

export function AddDialog({ x, close }: { x: Ctx; close: () => void }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<Preview | 'empty' | 'checking'>('empty');
  const turn = useRef(0);
  const text = url.trim();
  useEffect(() => {
    const mine = ++turn.current;
    if (!text) return setR('empty');
    setR('checking');
    const t = setTimeout(() => {
      window.yakor.ask('preview', { url: text }).then(
        (p) => mine === turn.current && setR(p),
        () => mine === turn.current && setR({ ok: false, problem: 'failed', certs: [], secrets: [], refused: [] }),
      );
    }, 600);
    return () => clearTimeout(t);
  }, [text]);
  const got = typeof r === 'string' ? null : r;
  const good = got?.ok ? got : null;
  const bad = got && !got.ok ? PROBLEM[got.problem ?? 'failed'] : null;
  const connect = async () => {
    if (!good || busy) return;
    setBusy(true);
    const a = await x.send('connect', { url: text });
    setBusy(false);
    if (a.ok || a.code === 'same') close();
  };
  const names = (l: string[]) => (l.length > 3 ? `${l.slice(0, 3).join(', ')} и ещё ${l.length - 3}` : l.join(', '));
  return (
    <Sheet
      title="Подключить репозиторий"
      lead="Yakor прочитает его через ваш Git. Пароли и ключи он не хранит."
      onClose={close}
      onEnter={() => void connect()}
      foot={
        <>
          <span className="yk-quiet grow">{good ? 'Каждый сертификат сверите отдельно' : ''}</span>
          <Act big onClick={close}>
            Отмена
          </Act>
          <Act variant="primary" big dis={!good} busy={busy} onClick={() => void connect()}>
            Подключить
          </Act>
        </>
      }
    >
      <label className="hx-field">
        <span className="hx-field-label">Адрес</span>
        <TextInput
          data-in="addr"
          maxLength={2000}
          value={url}
          invalid={!!bad}
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <div className="yk-under" aria-live="polite">
        {good ? (
          <>
            <span className="yk-state is-ok">
              <Icon name="check" />
              Доступ есть, {plural(good.certs.length, 'найден', 'найдено', 'найдено')} {certsN(good.certs.length)}
            </span>
            <span className="yk-quiet">
              Ветка {good.branch}, {good.folder ? `папка ${good.folder}/` : 'корень'}
            </span>
          </>
        ) : bad ? (
          <State kind={got?.problem === 'host' || got?.problem === 'offline' ? 'attn' : 'bad'}>{bad[0]}</State>
        ) : r === 'checking' ? (
          <State kind="busy">Проверяю доступ</State>
        ) : (
          <Quiet>Вставьте ссылку из браузера или адрес для git clone</Quiet>
        )}
      </div>
      {bad && (
        <p className="yk-help">
          <Rich>{bad[1]}</Rich>
        </p>
      )}
      {got && got.secrets.length > 0 && (
        <StatusLine tone="attn">
          {got.secrets.length > 1
            ? `Пропущены файлы, где может быть закрытый ключ: ${names(got.secrets)}`
            : `Файл ${got.secrets[0]} пропущен: в нём может быть закрытый ключ`}
          . Сообщите владельцу репозитория
        </StatusLine>
      )}
      {good && (
        <div className="yk-found">
          <ul>
            {good.certs.map((c) => (
              <li key={c.fp}>
                <Icon name="shield" />
                <span className="grow yk-name">{c.name}</span>
                <span className="yk-quiet">до {day(c.to)} года</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {got && got.refused.length > 0 && (
        <p className="hx-field-note">Не подошли: {names(got.refused.map((f) => `${f.name} (${f.why})`))}</p>
      )}
    </Sheet>
  );
}
