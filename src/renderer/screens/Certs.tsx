import { useState, type KeyboardEvent, type ReactNode } from 'react';
import type { CertView, Pair, Snapshot, SourceView, ToolView } from '../../shared/model.ts';
import { t, tell } from '../../i18n/index.ts';
import { Icon } from '../kit/Icon';
import { Act, Bar, Empty, Hex, Kv, Ok, Quiet, Rich, SIGN, State, TOOL_ICON, type Ctx } from '../parts';
import { useCopy } from '../store.ts';
import { about, day, groupName, left, next, origin, problem, unfit, when } from '../words.ts';

const isGone = (c: CertView) => c.decision === 'yes' && !!c.goneAt && !c.kept;
function hint(c: CertView): string {
  if (c.decision === 'no') return t('certs.no');
  if (c.decision === 'wait') return t(c.proof === 'mac' ? 'certs.ready' : 'certs.wait');
  if (isGone(c)) return t('certs.gone');
  if (c.daysLeft < 0) return t('certs.expired', { date: day(c.to) });
  if (c.soon) return c.daysLeft ? t('certs.expires', { n: c.daysLeft }) : t('certs.expiresToday');
  return t('certs.till', { date: day(c.to) });
}
const attn = (c: CertView) => c.decision === 'wait' || (c.decision === 'yes' && (isGone(c) || c.soon));

function Trust({ i, pair, busy }: { i: ToolView; pair: Pair; busy: boolean }) {
  if (pair === 'ok') return <Ok text={t('certs.installed')} />;
  if (pair === 'lost')
    return busy ? <State kind="busy">{t('certs.adding')}</State> : <State kind="bad">{t('certs.missing')}</State>;
  // Закрытую Java внутри чужой программы человек не исправит, а оставленное как есть решил сам.
  if (i.trouble && (pair === 'sealed' || i.accepted)) return <Quiet>{tell(i.trouble.title)}</Quiet>;
  if (pair === 'own' || pair === 'admin' || pair === 'sealed' || pair === 'unsure')
    return <State kind="attn">{i.trouble ? tell(i.trouble.title) : t('certs.off')}</State>;
  return <Quiet>{t('certs.no')}</Quiet>;
}

function Detail({ s, c, x }: { s: Snapshot; c: CertView; x: Ctx }) {
  const [done, copy] = useCopy();
  const lost = s.tools.filter((i) => i.pairs[c.fp] === 'lost');
  const mine = c.decision === 'yes';
  const old = isGone(c);
  const src = s.sources.find((r) => r.id === c.source);
  const via = src ? { how: 'repo' as const, name: src.name, repo: src.repo, host: src.host } : c.via;
  return (
    <div className="yk-detail">
      <header className="yk-dhead">
        <h1 tabIndex={-1}>{tell(c.name)}</h1>
        {mine && !old && (
          <Act variant="danger" icon={SIGN.remove} dis={!!s.busy} onClick={() => void x.send('remove', { fp: c.fp })}>
            {t('ui.removeAll')}
          </Act>
        )}
        <p className="yk-sub">{about(via)}</p>
      </header>
      {c.decision === 'wait' && (
        <div className="yk-note is-attn">
          <span className="grow">{t(c.proof === 'mac' ? 'certs.readyNote' : 'certs.waitNote')}</span>
          <Act
            variant="primary"
            icon={c.proof === 'mac' ? SIGN.install : SIGN.verify}
            onClick={() => x.go(`ask:${c.fp}`)}
          >
            {t(c.proof === 'mac' ? 'ask.yes' : 'ui.verify')}
          </Act>
        </div>
      )}
      {c.decision === 'no' && (
        <div className="yk-note">
          <span className="grow">{t('certs.noNote')}</span>
          <Act icon={SIGN.verify} onClick={() => x.go(`ask:${c.fp}`)}>
            {t('certs.review')}
          </Act>
        </div>
      )}
      {old && (
        <div className="yk-note is-attn">
          <span className="grow">{t('certs.goneNote')}</span>
          <Act variant="ghost" icon={SIGN.keep} onClick={() => void x.send('keep', { fp: c.fp })}>
            {t('ui.keep')}
          </Act>
          <Act variant="primary" icon={SIGN.remove} dis={!!s.busy} onClick={() => void x.send('remove', { fp: c.fp })}>
            {t('ui.removeAll')}
          </Act>
        </div>
      )}
      <section className="yk-life">
        <div className="yk-life-top">
          <h2>{t('certs.life')}</h2>
          <span className={c.soon ? 'is-attn' : ''}>
            {c.daysLeft < 0 ? t('time.over') : t(c.soon ? 'certs.leftSoon' : 'certs.left', { time: left(c.daysLeft) })}
          </span>
        </div>
        <div className={`yk-track${c.soon ? ' is-attn' : ''}`}>
          <i style={{ width: `${c.past}%` }} />
        </div>
        <div className="yk-life-ends">
          <span>{day(c.from)}</span>
          <span>{day(c.to)}</span>
        </div>
        {c.soon && mine && !old && <p className="yk-advice">{next(s, c)}</p>}
      </section>
      {mine && (
        <section>
          <h2>{t('certs.places')}</h2>
          <ul className="yk-where">
            {s.tools.map((i) => (
              <li key={i.id}>
                <Icon name={TOOL_ICON[i.kind]} />
                <span className="grow">{tell(i.name)}</span>
                <Trust i={i} pair={i.pairs[c.fp] ?? 'none'} busy={s.busy?.what === 'fix'} />
              </li>
            ))}
          </ul>
          {lost.length > 0 && (
            <div className="yk-note">
              <span className="grow">{t('certs.lost', { tools: lost.map((i) => i.name) })}</span>
              <Act icon={SIGN.install} dis={!!s.busy} onClick={() => void x.send('fix', null)}>
                {t('ui.fix')}
              </Act>
            </div>
          )}
        </section>
      )}
      {mine && (
        <section>
          <div className="yk-life-top">
            <h2>{t('ui.fingerprint')}</h2>
            <Act variant="ghost" icon={done ? 'check' : SIGN.copy} onClick={() => copy(c.fp, c.fp)}>
              {done ? t('ui.copied') : t('ui.copy')}
            </Act>
          </div>
          <Hex fp={c.fp} />
        </section>
      )}
      <section>
        <Kv
          rows={[
            [t('ui.from'), origin(via)],
            c.installedAt && mine && [t('certs.installed'), day(c.installedAt)],
            c.limited && [t('ui.limit'), t('ui.limitText')],
          ]}
        />
      </section>
    </div>
  );
}

function Repo({ s, r, x }: { s: Snapshot; r: SourceView; x: Ctx }) {
  const [asking, setAsking] = useState(false);
  const bad = r.problem;
  const [short, help] = bad ? problem(bad.code) : ['', ''];
  const retry = async () => {
    setAsking(true);
    await x.send('retrySource', { id: r.id });
    setAsking(false);
  };
  return (
    <div className="yk-detail">
      <header className="yk-dhead">
        <h1 tabIndex={-1}>{r.name}</h1>
        <Act icon={SIGN.refuse} dis={!!s.busy} onClick={() => void x.send('disconnect', { id: r.id })}>
          {t('src.disconnect')}
        </Act>
        <p className="yk-sub">{t('src.count', { n: r.certs })}</p>
      </header>
      {bad && (
        <section className="yk-bad">
          <State kind="bad">{short}</State>
          <p>{t('src.since', { when: when(bad.since) })}</p>
          <p>
            <Rich>{help}</Rich>
          </p>
          <Act variant="primary" icon={SIGN.check} busy={asking} dis={!!s.busy} onClick={() => void retry()}>
            {asking ? t('ui.checking') : t('src.checkAccess')}
          </Act>
        </section>
      )}
      <section>
        <Kv
          rows={[
            [t('add.address'), t('ui.originRepo', { repo: r.repo, host: r.host })],
            [t('src.place'), t('ui.pair', { a: r.branch, b: r.folder ? `${r.folder}/` : t('ui.root') })],
            r.commit?.date && [
              t('src.commit'),
              r.commit.author ? t('ui.pair', { a: when(r.commit.date), b: r.commit.author }) : when(r.commit.date),
            ],
            r.skippedAll > 0 && [t('src.unfit'), unfit(r.skipped, r.skippedAll - r.skipped.length)],
          ]}
        />
      </section>
      <p className="yk-lead">{t(s.settings.hourly ? 'src.hourly' : 'src.notHourly')}</p>
    </div>
  );
}

interface Group {
  key: string;
  name: string;
  repo?: SourceView | undefined;
  certs: CertView[];
}
/** Сначала подключённые репозитории, даже пустые, потом всё остальное. */
function grouped(s: Snapshot): Group[] {
  const repos = s.sources
    .map((repo): Group => ({ key: repo.id, name: repo.name, repo, certs: s.certs.filter((c) => c.source === repo.id) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const rest = s.certs.filter((c) => !repos.some((g) => g.key === c.source));
  const others = [...new Map(rest.map((c) => [c.group, c.via]))].map(([key, via]): Group => ({
    key,
    name: groupName(via),
    certs: rest.filter((c) => c.group === key),
  }));
  return [...repos, ...others];
}

export function Certs({ s, x, at, setAt }: { s: Snapshot; x: Ctx; at: string; setAt: (id: string) => void }) {
  const groups = grouped(s);
  const picked = s.sources.find((r) => r.id === at);
  const cur = picked ? undefined : (s.certs.find((c) => c.fp === at) ?? groups.flatMap((g) => g.certs)[0]);
  const repo = picked ?? (cur ? undefined : groups[0]?.repo);
  const keys = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    const from = (e.target as HTMLElement).closest('button');
    if (!step || !from) return;
    e.preventDefault();
    const all = [...e.currentTarget.querySelectorAll('button')];
    const to = all[all.indexOf(from) + step];
    to?.focus();
    to?.click();
  };
  const row = (id: string, name: string, on: boolean, children: ReactNode) => (
    <button
      key={id}
      className={`${name}${on ? ' is-on' : ''}`}
      aria-current={on || undefined}
      onClick={() => setAt(id)}
    >
      {children}
    </button>
  );
  return (
    <main className="yk-main is-split">
      <div className="yk-master">
        <Bar title={t('nav.certs')} own={!!cur || !!repo}>
          <Act variant="ghost" icon={SIGN.add} onClick={x.addRepo}>
            {t('certs.add')}
          </Act>
        </Bar>
        <div className="yk-master-list" onKeyDown={keys}>
          {groups.map((g) => (
            <div key={g.key} role="group" aria-label={g.name}>
              {g.repo ? (
                row(
                  g.key,
                  'yk-group',
                  g.repo === repo,
                  <>
                    <span className="yk-name" title={g.name}>
                      {g.name}
                    </span>
                    {g.repo.problem && (
                      <span className="yk-navbad" title={t('tray.unread')}>
                        <Icon name="alert" />
                        <span className="sr-only">{t('tray.unread')}</span>
                      </span>
                    )}
                    <Icon name="chevronRight" size={14} />
                  </>,
                )
              ) : (
                <div className="hx-nav-label">{g.name}</div>
              )}
              {g.certs.map((c) =>
                row(
                  c.fp,
                  'yk-cert',
                  c === cur,
                  <>
                    <span className="yk-name">{tell(c.name)}</span>
                    <span className={`yk-meta${attn(c) ? ' is-attn' : ''}`}>{hint(c)}</span>
                  </>,
                ),
              )}
              {!g.certs.length && (
                <p className="yk-quiet yk-none">{t(g.repo?.certs ? 'certs.groupElse' : 'certs.groupNone')}</p>
              )}
            </div>
          ))}
          {!groups.length && <p className="yk-quiet yk-none">{t('certs.blank')}</p>}
        </div>
      </div>
      {cur ? (
        <Detail key={cur.fp} s={s} c={cur} x={x} />
      ) : repo ? (
        <Repo key={repo.id} s={s} r={repo} x={x} />
      ) : (
        <div className="yk-detail">
          <Empty title={t('certs.none')} text={t('certs.noneText')}>
            <Act icon={SIGN.connect} onClick={x.addRepo}>
              {t('ui.connect')}
            </Act>
          </Empty>
        </div>
      )}
    </main>
  );
}
