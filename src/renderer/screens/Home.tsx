import { useState, type ReactNode } from 'react';
import type { Snapshot, ToolView } from '../../shared/model.ts';
import { t, tell } from '../../i18n/index.ts';
import { Icon, type IconName } from '../kit/Icon';
import { Spinner } from '../kit/Spinner';
import { Act, Bar100, Kv, Ok, Page, Quiet, Rich, State, Tile, TOOL_ICON, type Ctx } from '../parts';
import { useCopy } from '../store.ts';
import { checked, count, day, gone, noticed, replacement, waits, when, yes } from '../words.ts';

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

/** Что Yakor не решит сам. Закрытую Java внутри чужой программы человек тоже не исправит, о ней не зовём. */
const stuck = (s: Snapshot) =>
  s.tools.filter(
    ({ trouble: x }) => x && (x.kind === 'left' || (yes(s).length > 0 && ['own', 'admin', 'site'].includes(x.kind))),
  );

function Main({ s, x }: { s: Snapshot; x: Ctx }) {
  const have = yes(s);
  const n = have.length;
  const wait = waits(s);
  const lost = s.tools.filter((i) => count(i, 'lost'));
  const off = s.tools.filter((i) => count(i, 'off'));
  const old = gone(s);
  const src = s.sources.find((r) => r.problem);
  const help = stuck(s);
  const other = s.tools.filter((i) => count(i, 'sealed') || count(i, 'unsure'));
  const seen = s.checkedAt ? checked(s.checkedAt) : t('home.looking');

  if (s.damaged)
    return (
      <Hero kind="bad" eyebrow={t('home.ask')} title={t('home.damaged')} text={t('home.damagedText')}>
        <Acts>
          <Act variant="primary" big onClick={() => void x.send('reset', null)}>
            {t('home.startOver')}
          </Act>
        </Acts>
      </Hero>
    );
  if (s.busy?.what === 'fix') {
    const { tool, step = 1, of = 1, human } = s.busy;
    const title = tool ? t('home.fixing', { tool }) : t('home.fixingAny');
    return (
      <Hero
        kind="busy"
        eyebrow={human ? t('ui.confirm') : t('home.adding', { step, of })}
        title={title}
        text={human ? t('ui.password') : t('home.fixingText')}
      >
        <Bar100 value={((step - 0.5) / of) * 100} label={title} />
      </Hero>
    );
  }
  if (s.busy?.what === 'remove' || (s.busy?.what === 'install' && n))
    return (
      <Hero
        kind="busy"
        eyebrow={s.busy.human ? t('ui.confirm') : t('home.seconds')}
        title={s.busy.what === 'remove' ? t('home.removing') : t('home.installing')}
        text={
          s.busy.human
            ? t('ui.password')
            : s.busy.tool
              ? t('home.changingTool', { tool: s.busy.tool })
              : t('home.changing')
        }
      />
    );
  if (old)
    return (
      <Hero
        kind="attn"
        eyebrow={t('home.goneSince', { when: when(old.goneAt!) })}
        title={t('home.gone', { cert: old.name })}
        text={t('home.goneText')}
      >
        <Acts>
          <Act variant="primary" big onClick={() => void x.send('remove', { fp: old.fp })}>
            {t('ui.removeAll')}
          </Act>
          <Act variant="ghost" big onClick={() => void x.send('keep', { fp: old.fp })}>
            {t('ui.keep')}
          </Act>
        </Acts>
      </Hero>
    );
  if (lost.length) {
    const [bad] = lost;
    const m = lost.reduce((a, l) => a + count(l, 'lost'), 0);
    const title = lost.length === 1 ? t('home.lost', { tool: bad!.name }) : t('home.lostMany', { n: lost.length });
    if (s.failed)
      return (
        <Hero
          kind="bad"
          eyebrow={t('home.failed')}
          title={lost.length === 1 ? t('home.stillLost', { tool: bad!.name }) : title}
          text={tell(s.failed.text)}
        >
          <Acts>
            <Act variant="primary" big onClick={() => void x.send('fix', null)}>
              {t('ui.retry')}
            </Act>
          </Acts>
        </Hero>
      );
    const why =
      lost.length > 1
        ? t('home.lostWhyMany', { tools: lost.map((l) => l.name) })
        : bad!.kind === 'java'
          ? t('home.lostWhyJava')
          : t('home.lostWhy', { who: bad!.who });
    return (
      <Hero kind="bad" eyebrow={s.broken ? noticed(s.broken.at) : t('home.toFix')} title={title} text={why}>
        <Acts>
          <Act variant="primary" big onClick={() => void x.send('fix', null)}>
            {t('ui.fix')}
          </Act>
          <Quiet>{t('home.willAdd', { n: lost.length === 1 ? m : n })}</Quiet>
        </Acts>
      </Hero>
    );
  }
  if (!n && wait.length)
    return (
      <Hero
        kind="attn"
        eyebrow={t('home.ask')}
        title={t('home.confirmMany', { n: wait.length })}
        text={t('home.confirmText')}
      >
        <Acts>
          <Act variant="primary" big onClick={() => x.go(`ask:${wait[0]!.fp}`)}>
            {wait.length > 1 ? t('home.lookFirst') : t('ui.look')}
          </Act>
        </Acts>
      </Hero>
    );
  if (!n && !help.length)
    return (
      <Hero
        kind="attn"
        eyebrow={seen}
        title={t('home.none')}
        text={s.sources.length ? t('home.noneSource') : t('home.noneText')}
      >
        <Acts>
          {s.sources.length ? (
            <Act big onClick={() => x.go('certs')}>
              {t('home.openCerts')}
            </Act>
          ) : (
            <Act variant="primary" big onClick={x.addRepo}>
              {t('ui.connect')}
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
        eyebrow={t('home.ask')}
        title={m > 1 ? t('home.moreWait', { n: m }) : t('home.confirm', { cert: wait[0]!.name })}
        text={t(m > 1 ? 'home.confirmMore' : 'home.confirmOne', { n })}
      >
        <Acts>
          <Act variant="primary" big onClick={() => x.go(`ask:${wait[0]!.fp}`)}>
            {t('ui.look')}
          </Act>
        </Acts>
      </Hero>
    );
  }
  if (help.length) {
    const tool = help[0]!.name;
    const few = ([1, 2, 3, 4] as const).find((k) => k === help.length);
    return (
      <Hero
        kind="attn"
        eyebrow={t('home.help')}
        title={few ? t(`home.stuck${few}`) : t('home.stuck', { n: help.length })}
        text={t(help.length > 1 ? 'home.stuckTextMany' : 'home.stuckText', { tool })}
      />
    );
  }
  if (src)
    return (
      <Hero
        kind="bad"
        eyebrow={noticed(src.problem!.since)}
        title={t(src.problem!.code === 'denied' ? 'log.denied' : 'log.unread', { name: src.name })}
        text={t('home.sourceText')}
      >
        <Acts>
          <Act variant="primary" big onClick={() => x.go('sources', src.id)}>
            {t('ui.what')}
          </Act>
        </Acts>
      </Hero>
    );
  if (off.length) {
    const [bad] = off;
    const tool = bad!.name;
    const m = count(bad!, 'off');
    const one = off.length === 1;
    return (
      <Hero
        kind="off"
        eyebrow={t('home.off')}
        title={
          !one
            ? t('home.offMany', { tools: off.map((o) => o.name) })
            : m === n
              ? t('home.offAll', { tool })
              : t('home.offSome', { tool, n: m })
        }
        text={t('home.offText')}
      >
        <Acts>
          <Act big onClick={() => void x.send('redo', { tool: one ? bad!.id : '*' })}>
            {t('home.redo')}
          </Act>
        </Acts>
      </Hero>
    );
  }
  return (
    <Hero
      kind="ok"
      eyebrow={seen}
      title={t('home.fine')}
      text={other.length ? t('home.fineExcept', { n, tools: other.map((i) => i.name) }) : t('home.fineAll', { n })}
    />
  );
}

function ToolState({ s, i }: { s: Snapshot; i: ToolView }) {
  const n = yes(s).length;
  const lost = count(i, 'lost');
  const off = count(i, 'off');
  if (s.busy?.what === 'fix' && s.busy.id === i.id) return <State kind="busy">{t('ui.fixing')}</State>;
  if (lost) return <State kind="bad">{n === lost ? t('home.rowLost') : t('home.rowMissing', { n: lost })}</State>;
  if (i.trouble && (n || i.trouble.kind === 'left')) return <State kind="attn">{tell(i.trouble.title)}</State>;
  if (!n || off === n) return <Quiet>{t('home.rowOff')}</Quiet>;
  if (off) return <Quiet>{t('home.rowWithout', { n: off })}</Quiet>;
  return <Ok />;
}
function Tool({ s, i, x, open, toggle }: { s: Snapshot; i: ToolView; x: Ctx; open: boolean; toggle: () => void }) {
  const [done, copy] = useCopy();
  const n = yes(s).length;
  const off = count(i, 'off');
  const no = i.trouble;
  return (
    <div className="yk-tool">
      <button className="yk-tool-head" aria-expanded={open} onClick={toggle}>
        <Tile icon={TOOL_ICON[i.kind]} />
        <span className="yk-tool-name" title={`${tell(i.name)} ${tell(i.detail)}`}>
          {tell(i.name)}
          <small>{tell(i.detail)}</small>
        </span>
        <span className="yk-tool-who" title={tell(i.who)}>
          {tell(i.who)}
        </span>
        <ToolState s={s} i={i} />
        <span className="yk-chev">
          <Icon name="chevronDown" />
        </span>
      </button>
      {open && (
        <div className="yk-more">
          {no && (
            <p>
              <Rich>{tell(no.text)}</Rich>
            </p>
          )}
          {off > 0 && <p>{t('home.offNote')}</p>}
          <Kv
            rows={[
              i.versions && [t('home.versions'), i.versions],
              i.where && [t('home.where'), <code key="w">{i.where}</code>],
              !no &&
                (!n || off === n
                  ? [t('home.then'), <Rich key="t">{tell(i.then)}</Rich>]
                  : [t('home.now'), <Rich key="n">{tell(i.now)}</Rich>]),
              !no && n > off && i.file && [t('home.file'), <Rich key="f">{tell(i.file)}</Rich>],
            ]}
          />
          {off > 0 && <Act onClick={() => void x.send('redo', { tool: i.id })}>{t('home.redo')}</Act>}
          {no?.fp && (
            <Act dis={!!s.busy} onClick={() => void x.send('remove', { fp: no.fp! })}>
              {t('home.remove')}
            </Act>
          )}
          {no?.command && (n > 0 || no.kind === 'left') && (
            <>
              <code className="yk-cmd">{no.command}</code>
              <Act icon={done ? 'check' : 'copy'} onClick={() => copy('cmd', no.command!)}>
                {done ? t('ui.copied') : t('home.copyCommand')}
              </Act>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function First({ s, x }: { s: Snapshot; x: Ctx }) {
  const kinds = [...new Map(s.tools.map((i) => [i.kind, i])).values()];
  return (
    <main className="yk-main">
      <header className="yk-bar" />
      <div className="yk-body">
        <div className="yk-first">
          <span className="hx-mark" style={{ ['--mark' as string]: '72px' }}>
            <img src="./icon.svg" alt="" />
          </span>
          <h1 tabIndex={-1}>{t('home.first')}</h1>
          <p>{t('home.firstText')}</p>
          <Acts>
            <Act variant="primary" big onClick={x.addRepo}>
              {t('ui.connect')}
            </Act>
            <Act big onClick={x.addFile}>
              {t('home.pick')}
            </Act>
          </Acts>
          {kinds.length > 0 && (
            <div className="yk-seen">
              <h3>{t('home.seen')}</h3>
              <ul>
                {kinds.map((i) => (
                  <li key={i.kind}>
                    <Icon name={TOOL_ICON[i.kind]} />
                    {i.kind === 'java' ? 'Java' : tell(i.name)}
                  </li>
                ))}
              </ul>
              <p className="yk-quiet">{t('home.untouched')}</p>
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
  const urgent = !!gone(s) || s.tools.some((i) => count(i, 'lost'));
  const calm = !s.damaged && !urgent && !wait.length && !s.busy;
  const soon = calm ? have.find((c) => c.soon) : undefined;
  const checking = s.busy?.what === 'check';
  return (
    <Page
      title={t('nav.home')}
      tools={
        <>
          {!checking && s.checkedAt && !(calm && !stuck(s).length) && (
            <span className="yk-quiet yk-when">{checked(s.checkedAt)}</span>
          )}
          <Act variant="ghost" icon="refresh" busy={checking} dis={!!s.busy} onClick={() => void x.send('check', null)}>
            {checking ? t('ui.checking') : t('ui.check')}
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
              {wait.length > 1 ? t('note.waitsMany', { n: wait.length }) : t('home.cardOne')}
            </div>
            <div className="yk-meta">{t('log.list', { list: wait.map((c) => c.name) })}</div>
          </div>
          <Act onClick={() => x.go(`ask:${wait[0]!.fp}`)}>{t('ui.look')}</Act>
        </section>
      )}
      {soon && (
        <section className="yk-card">
          <Tile icon="clock" attn />
          <div className="yk-cell">
            <div className="yk-name">
              {soon.daysLeft < 0
                ? t('home.expired', { cert: soon.name, date: day(soon.to) })
                : soon.daysLeft
                  ? t('home.expires', { cert: soon.name, n: soon.daysLeft })
                  : t('home.expiresToday', { cert: soon.name })}
            </div>
            <div className="yk-meta">{replacement(s, soon)}</div>
          </div>
          <Act onClick={() => x.go('certs', soon.fp)}>{t('home.open')}</Act>
        </section>
      )}
      <section>
        <h3>{t('home.tools')}</h3>
        <div className="yk-list">
          {s.tools.map((i) => (
            <Tool key={i.id} s={s} i={i} x={x} open={open === i.id} toggle={() => setOpen(open === i.id ? '' : i.id)} />
          ))}
        </div>
      </section>
    </Page>
  );
}
