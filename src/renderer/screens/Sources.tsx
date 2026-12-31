import { useState } from 'react';
import type { Snapshot, SourceView } from '../../shared/model.ts';
import { t } from '../../i18n/index.ts';
import { Icon } from '../kit/Icon';
import { Act, Empty, Kv, Ok, Page, Quiet, Rich, State, Tile, type Ctx } from '../parts';
import { ago, problem, unfit, when } from '../words.ts';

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
  const [short, help] = bad ? problem(bad.code) : ['', ''];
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
          <span className="yk-meta">{t('src.count', { host: r.host, n: r.certs })}</span>
        </span>
        {bad ? (
          <State kind="bad">{bad.code === 'denied' ? t('src.denied') : t('src.unread')}</State>
        ) : (
          <>
            <Quiet>{ago(r.checkedAt)}</Quiet>
            <Ok text={t('src.works')} />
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
              <p>{t('src.since', { what: short, when: when(bad.since) })}</p>
              <p>
                <Rich>{help}</Rich>
              </p>
            </>
          )}
          <Kv
            rows={[
              [t('src.repo'), <code key="r">{r.repo}</code>],
              [t('src.place'), t('ui.pair', { a: r.branch, b: r.folder ? `${r.folder}/` : t('ui.root') })],
              r.commit?.date && [
                t('src.commit'),
                r.commit.author ? t('ui.pair', { a: when(r.commit.date), b: r.commit.author }) : when(r.commit.date),
              ],
              r.skippedAll > 0 && [t('src.unfit'), unfit(r.skipped, r.skippedAll - r.skipped.length)],
            ]}
          />
          <div className="yk-acts">
            {bad && (
              <Act icon="refresh" busy={asking} dis={busy} onClick={() => void retry()}>
                {asking ? t('ui.checking') : t('src.checkAccess')}
              </Act>
            )}
            <Act variant="ghost" dis={busy} onClick={() => void x.send('disconnect', { id: r.id })}>
              {t('src.disconnect')}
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
      title={t('nav.sources')}
      tools={
        <Act icon="plus" onClick={x.addRepo}>
          {t('ui.connectShort')}
        </Act>
      }
    >
      <p className="yk-intro">{t(s.settings.hourly ? 'src.hourly' : 'src.notHourly')}</p>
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
        <Empty title={t('src.none')} text={t('src.noneText')} />
      )}
    </Page>
  );
}
