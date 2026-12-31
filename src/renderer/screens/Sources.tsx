import { useState } from 'react';
import type { Snapshot, SourceView } from '../../shared/model.ts';
import { Icon } from '../kit/Icon';
import { Act, Empty, Kv, Ok, Page, Quiet, Rich, State, Tile, type Ctx } from '../parts';
import { ago, certsN, PROBLEM, when } from '../words.ts';

function Source({
  r,
  x,
  busy,
  open,
  toggle,
}: {
  r: SourceView;
  x: Ctx;
  busy: boolean;
  open: boolean;
  toggle: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const bad = r.problem;
  const [short, help] = bad ? PROBLEM[bad.code] : ['', ''];
  const retry = async () => {
    setAsking(true);
    await x.send('retrySource', { id: r.id });
    setAsking(false);
  };
  return (
    <div className="yk-tool">
      <button className="yk-tool-head is-src" aria-expanded={open} onClick={toggle}>
        <Tile icon="branch" />
        <span className="yk-cell">
          <span className="yk-name">{r.name}</span>
          <span className="yk-meta">
            {r.host}, {certsN(r.certs)}
          </span>
        </span>
        {bad ? (
          <State kind="bad">{bad.code === 'denied' ? 'Нет доступа' : 'Не читается'}</State>
        ) : (
          <>
            <Quiet>{ago(r.checkedAt)}</Quiet>
            <Ok text="Работает" />
          </>
        )}
        <span className="yk-chev">
          <Icon name="chevronDown" />
        </span>
      </button>
      {open && (
        <div className="yk-more">
          {bad && (
            <>
              <p>
                {short}. Замечено {when(bad.since)}. Установленные сертификаты продолжают работать, но новые Yakor не
                увидит.
              </p>
              <p>
                <Rich>{help}</Rich>
              </p>
            </>
          )}
          <Kv
            rows={[
              ['Репозиторий', <code key="r">{r.repo}</code>],
              ['Ветка и папка', `${r.branch}, ${r.folder ? `${r.folder}/` : 'корень'}`],
              r.commit?.date && [
                'Последний коммит',
                `${when(r.commit.date)}${r.commit.author ? `, ${r.commit.author}` : ''}`,
              ],
              r.skippedAll > 0 && [
                'Не подошли',
                r.skipped.map((f) => `${f.name} (${f.why})`).join(', ') +
                  (r.skippedAll > r.skipped.length ? ` и ещё ${r.skippedAll - r.skipped.length}` : ''),
              ],
            ]}
          />
          <div className="yk-acts">
            {bad && (
              <Act icon="refresh" busy={asking} dis={busy} onClick={() => void retry()}>
                {asking ? 'Проверяю' : 'Проверить доступ'}
              </Act>
            )}
            <Act variant="ghost" dis={busy} onClick={() => void x.send('disconnect', { id: r.id })}>
              Отключить
            </Act>
          </div>
        </div>
      )}
    </div>
  );
}

export function Sources({ s, x, at }: { s: Snapshot; x: Ctx; at: string }) {
  const [open, setOpen] = useState(at || (s.sources.length === 1 ? s.sources[0]!.id : ''));
  return (
    <Page
      title="Источники"
      tools={
        <Act icon="plus" onClick={x.addRepo}>
          Подключить
        </Act>
      }
    >
      <p className="yk-intro">
        {s.settings.hourly ? 'Yakor проверяет репозитории раз в час.' : 'Проверка раз в час выключена в настройках.'}{' '}
        Новые сертификаты ставит только с вашего согласия.
      </p>
      {s.sources.length ? (
        <div className="yk-list">
          {s.sources.map((r) => (
            <Source
              key={r.id}
              r={r}
              x={x}
              busy={!!s.busy}
              open={open === r.id}
              toggle={() => setOpen(open === r.id ? '' : r.id)}
            />
          ))}
        </div>
      ) : (
        <Empty title="Источников нет" text="Подключите репозиторий компании, чтобы получать её сертификаты." />
      )}
    </Page>
  );
}
