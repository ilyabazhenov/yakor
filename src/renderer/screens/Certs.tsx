import type { KeyboardEvent } from 'react';
import type { CertView, Pair, Snapshot, ToolView } from '../../shared/model.ts';
import { t, tell } from '../../i18n/index.ts';
import { Icon } from '../kit/Icon';
import { Act, Empty, Hex, Kv, Ok, Quiet, State, TOOL_ICON, type Ctx } from '../parts';
import { useCopy } from '../store.ts';
import { day, groupName, left, origin, replacement } from '../words.ts';

const isGone = (c: CertView) => c.decision === 'yes' && !!c.goneAt && !c.kept;
function hint(c: CertView): string {
  if (c.decision === 'no') return t('certs.no');
  if (c.decision === 'wait') return t('certs.wait');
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
  if (pair === 'own' || pair === 'admin' || pair === 'sealed' || pair === 'unsure')
    return <State kind="attn">{i.trouble ? tell(i.trouble.title) : t('certs.off')}</State>;
  return <Quiet>{t('certs.no')}</Quiet>;
}

function Detail({ s, c, x }: { s: Snapshot; c: CertView; x: Ctx }) {
  const [done, copy] = useCopy();
  const lost = s.tools.filter((i) => i.pairs[c.fp] === 'lost');
  const mine = c.decision === 'yes';
  const old = isGone(c);
  return (
    <div className="yk-detail">
      <header className="yk-dhead">
        <h1 tabIndex={-1}>{tell(c.name)}</h1>
        {mine && !old && (
          <Act variant="danger" dis={!!s.busy} onClick={() => void x.send('remove', { fp: c.fp })}>
            {t('ui.removeAll')}
          </Act>
        )}
        <p className="yk-sub">
          {c.via.how === 'repo'
            ? t('certs.fromRepo', { name: c.via.name })
            : t(c.via.how === 'file' ? 'certs.fromFile' : 'certs.fromMac')}
        </p>
      </header>
      {c.decision === 'wait' && (
        <div className="yk-note is-attn">
          <span className="grow">{t('certs.waitNote')}</span>
          <Act variant="primary" onClick={() => x.go(`ask:${c.fp}`)}>
            {t('ui.look')}
          </Act>
        </div>
      )}
      {c.decision === 'no' && (
        <div className="yk-note">
          <span className="grow">{t('certs.noNote')}</span>
          <Act onClick={() => x.go(`ask:${c.fp}`)}>{t('certs.review')}</Act>
        </div>
      )}
      {old && (
        <div className="yk-note is-attn">
          <span className="grow">{t('certs.goneNote')}</span>
          <Act variant="ghost" onClick={() => void x.send('keep', { fp: c.fp })}>
            {t('ui.keep')}
          </Act>
          <Act variant="primary" dis={!!s.busy} onClick={() => void x.send('remove', { fp: c.fp })}>
            {t('ui.removeAll')}
          </Act>
        </div>
      )}
      <section className="yk-life">
        <div className="yk-life-top">
          <h3>{t('certs.life')}</h3>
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
        {c.soon && mine && !old && <p className="yk-advice">{replacement(s, c)}</p>}
      </section>
      {mine && (
        <section>
          <h3>{t('certs.places')}</h3>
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
              <Act dis={!!s.busy} onClick={() => void x.send('fix', null)}>
                {t('ui.fix')}
              </Act>
            </div>
          )}
        </section>
      )}
      {mine && (
        <section>
          <div className="yk-life-top">
            <h3>{t('ui.fingerprint')}</h3>
            <Act variant="ghost" icon={done ? 'check' : 'copy'} onClick={() => copy(c.fp, c.fp)}>
              {done ? t('ui.copied') : t('ui.copy')}
            </Act>
          </div>
          <Hex fp={c.fp} />
        </section>
      )}
      <section>
        <Kv
          rows={[
            [t('ui.from'), origin(c.via)],
            c.installedAt && mine && [t('certs.installed'), day(c.installedAt)],
            c.limited && [t('ui.limit'), t('ui.limitText')],
          ]}
        />
      </section>
    </div>
  );
}

export function Certs({ s, x, at, setAt }: { s: Snapshot; x: Ctx; at: string; setAt: (fp: string) => void }) {
  const cur = s.certs.find((c) => c.fp === at) ?? s.certs[0];
  const groups = [...new Map(s.certs.map((c) => [c.group, c.via]))];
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
          <h2>{t('nav.certs')}</h2>
          <span className="grow" />
          <Act variant="ghost" icon="plus" label={t('certs.addFile')} tipAlign="end" onClick={x.addFile} />
        </header>
        <div className="yk-master-list" onKeyDown={keys}>
          {groups.map(([g, via]) => (
            <div key={g} role="group" aria-label={groupName(via)}>
              <div className="hx-nav-label">{groupName(via)}</div>
              {s.certs
                .filter((c) => c.group === g)
                .map((c) => (
                  <button
                    key={c.fp}
                    className={`yk-cert${c === cur ? ' is-on' : ''}`}
                    aria-current={c === cur || undefined}
                    onClick={() => setAt(c.fp)}
                  >
                    <span className="yk-name">{tell(c.name)}</span>
                    <span className={`yk-meta${attn(c) ? ' is-attn' : ''}`}>{hint(c)}</span>
                  </button>
                ))}
            </div>
          ))}
          {!cur && <p className="yk-quiet yk-none">{t('certs.blank')}</p>}
        </div>
      </div>
      {cur ? (
        <Detail key={cur.fp} s={s} c={cur} x={x} />
      ) : (
        <div className="yk-detail">
          <Empty title={t('certs.none')} text={t('certs.noneText')}>
            <Act onClick={x.addRepo}>{t('ui.connect')}</Act>
          </Empty>
        </div>
      )}
    </main>
  );
}
