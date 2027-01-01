import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Snapshot, ToolView } from '../../shared/model.ts';
import { count, except, matters, replacement, waits, yes, type Matter } from '../../shared/status.ts';
import { t, tell } from '../../i18n/index.ts';
import { Icon, type IconName } from '../kit/Icon';
import { Spinner } from '../kit/Spinner';
import { Act, Bar100, Kv, Ok, Page, Quiet, Rich, SIGN, State, Tile, TOOL_ICON, type Ctx } from '../parts';
import { useCopy } from '../store.ts';
import { masked } from '../verdict.ts';
import { checked, day, next, noticed, when } from '../words.ts';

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

/** Одна команда на несколько инструментов — одна строка. */
interface Task {
  tools: ToolView[];
  no: NonNullable<ToolView['trouble']>;
}
function tasks(tools: ToolView[]): Task[] {
  const out: Task[] = [];
  for (const i of tools) {
    const no = i.trouble!;
    const same = no.command && out.find((x) => x.no.command === no.command);
    if (same) same.tools.push(i);
    else out.push({ tools: [i], no });
  }
  return out;
}

function Main({ s, x, first }: { s: Snapshot; x: Ctx; first: Matter | undefined }) {
  const n = yes(s).length;
  const seen = s.checkedAt ? checked(s.checkedAt) : t('home.looking');
  const big = { variant: 'primary', big: true, dis: !!s.busy } as const;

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
  switch (first?.is) {
    case 'damaged':
      return (
        <Hero kind="bad" eyebrow={t('home.ask')} title={t('home.damaged')} text={t('home.damagedText')}>
          <Acts>
            <Act {...big} icon={SIGN.redo} onClick={() => void x.send('reset', null)}>
              {t('home.startOver')}
            </Act>
          </Acts>
        </Hero>
      );
    case 'torn':
      return (
        <Hero
          kind="attn"
          eyebrow={t('home.ask')}
          title={t('home.torn', { certs: first.certs })}
          text={t('home.tornText')}
        >
          <Acts>
            <Act {...big} icon={SIGN.remove} onClick={() => void x.send('remove', { fp: first.fp })}>
              {t('home.remove')}
            </Act>
          </Acts>
        </Hero>
      );
    case 'gone': {
      const { cert } = first;
      return (
        <Hero
          kind="attn"
          eyebrow={t('home.goneSince', { when: when(cert.goneAt!) })}
          title={t('home.gone', { cert: cert.name })}
          text={t('home.goneText')}
        >
          <Acts>
            <Act {...big} icon={SIGN.remove} onClick={() => void x.send('remove', { fp: cert.fp })}>
              {t('ui.removeAll')}
            </Act>
            <Act variant="ghost" big icon={SIGN.keep} onClick={() => void x.send('keep', { fp: cert.fp })}>
              {t('ui.keep')}
            </Act>
          </Acts>
        </Hero>
      );
    }
    case 'lost': {
      const lost = first.tools;
      const [bad] = lost;
      const one = lost.length === 1;
      const m = lost.reduce((a, l) => a + count(l, 'lost'), 0);
      const title = one ? t('home.lost', { tool: bad!.name }) : t('home.lostMany', { n: lost.length });
      if (s.failed)
        return (
          <Hero
            kind="bad"
            eyebrow={t('home.failed')}
            title={one ? t('home.stillLost', { tool: bad!.name }) : title}
            text={tell(s.failed.text)}
          >
            <Acts>
              <Act {...big} icon={SIGN.check} onClick={() => void x.send('fix', null)}>
                {t('ui.retry')}
              </Act>
            </Acts>
          </Hero>
        );
      const why = !one
        ? t('home.lostWhyMany', { tools: lost.map((l) => l.name) })
        : bad!.kind === 'java'
          ? t('home.lostWhyJava')
          : t('home.lostWhy', { who: bad!.who });
      return (
        <Hero kind="bad" eyebrow={s.broken ? noticed(s.broken.at) : t('home.toFix')} title={title} text={why}>
          <Acts>
            <Act {...big} icon={SIGN.install} onClick={() => void x.send('fix', null)}>
              {t('ui.fix')}
            </Act>
            <Quiet>{t('home.willAdd', { n: one ? m : n })}</Quiet>
          </Acts>
        </Hero>
      );
    }
    case 'wait': {
      const { certs } = first;
      const m = certs.length;
      // Единственный, и Mac ему уже доверяет: сверять нечего.
      const ready = m === 1 && certs[0]!.proof === 'mac';
      const title = ready
        ? t('ask.titleMac', { cert: certs[0]!.name })
        : !n
          ? t('home.confirmMany', { n: m })
          : m > 1
            ? t('home.moreWait', { n: m })
            : t('home.confirm', { cert: certs[0]!.name });
      const text = n
        ? t(m > 1 ? 'home.confirmMore' : 'home.confirmOne', { n })
        : t(ready ? 'ask.leadMac' : 'home.confirmText');
      return (
        <Hero kind="attn" eyebrow={t('home.ask')} title={title} text={text}>
          <Acts>
            <Act {...big} icon={ready ? SIGN.install : SIGN.verify} onClick={() => x.go(`ask:${certs[0]!.fp}`)}>
              {!n && m > 1 ? t('home.lookFirst') : t(ready ? 'ask.yes' : 'ui.verify')}
            </Act>
          </Acts>
        </Hero>
      );
    }
    case 'left':
      return (
        <Hero
          kind="attn"
          eyebrow={t('home.help')}
          title={t('home.left')}
          text={t('home.leftText', { tools: first.tools.map((i) => i.name) })}
        />
      );
    case 'help': {
      const { tools } = first;
      const l = tasks(tools);
      const run = l.every(({ no }) => no.command && !no.line);
      return (
        <Hero
          kind="attn"
          eyebrow={t('home.help')}
          title={
            run
              ? t('home.run', { n: l.length })
              : tools.length > 1
                ? t('home.finishMany', { n: tools.length })
                : t('home.finish', { tool: tools[0]!.name })
          }
          text={t('home.helpText', { who: tools.map((i) => i.who) })}
        />
      );
    }
    case 'site':
      return (
        <Hero kind="attn" eyebrow={t('home.help')} title={t('home.site')} text={tell(first.tools[0]!.trouble!.text)}>
          <Acts>
            <Act big iconRight={SIGN.go} onClick={() => x.go('set:sites')}>
              {t('home.siteOpen')}
            </Act>
          </Acts>
        </Hero>
      );
    case 'deaf': {
      const [src] = first.sources;
      return (
        <Hero
          kind="bad"
          eyebrow={noticed(src!.problem!.since)}
          title={t(src!.problem!.code === 'denied' ? 'log.denied' : 'log.unread', { name: src!.name })}
          text={t('home.sourceText')}
        >
          <Acts>
            <Act {...big} iconRight={SIGN.go} dis={false} onClick={() => x.go(`source:${src!.id}`)}>
              {t('ui.what')}
            </Act>
          </Acts>
        </Hero>
      );
    }
    case 'off': {
      const off = first.tools;
      const { name: tool, id } = off[0]!;
      const m = count(off[0]!, 'off');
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
            <Act big icon={SIGN.redo} dis={!!s.busy} onClick={() => void x.send('redo', { tool: one ? id : '*' })}>
              {t('home.redo')}
            </Act>
          </Acts>
        </Hero>
      );
    }
    case 'fresh':
      return (
        <Hero kind="ok" eyebrow={t('home.freshDone', { n })} title={t('home.fresh')} text={t('home.freshText')}>
          <Acts>
            <Act {...big} icon={SIGN.keep} dis={false} onClick={() => void x.send('gotIt', null)}>
              {t('home.gotIt')}
            </Act>
          </Acts>
        </Hero>
      );
  }
  if (n) {
    const other = except(s);
    return (
      <Hero
        kind="ok"
        eyebrow={seen}
        title={t('home.fine')}
        text={other.length ? t('home.fineExcept', { n, tools: other.map((i) => i.name) }) : t('home.fineAll', { n })}
      />
    );
  }
  if (s.wiped)
    return (
      <Hero kind="ok" eyebrow={seen} title={t('log.wiped')} text={tell(s.wiped)}>
        <Acts>
          <Act big icon={SIGN.connect} onClick={x.addRepo}>
            {t('ui.connect')}
          </Act>
        </Acts>
      </Hero>
    );
  return (
    <Hero
      kind="attn"
      eyebrow={seen}
      title={t('home.none')}
      text={s.sources.length ? t('home.noneSource') : t('home.noneText')}
    >
      <Acts>
        {s.sources.length ? (
          <Act big iconRight={SIGN.go} onClick={() => x.go('certs')}>
            {t('home.openCerts')}
          </Act>
        ) : (
          <Act variant="primary" big icon={SIGN.connect} onClick={x.addRepo}>
            {t('ui.connect')}
          </Act>
        )}
      </Acts>
    </Hero>
  );
}

/** Команда для терминала или строка для файла. Длинную показываем не целиком, копируем всегда всю. */
function Command({ s, text }: { s: Snapshot; text: string }) {
  const [whole, setWhole] = useState(false);
  const [long, setLong] = useState(false);
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const look = () => setLong(el.scrollHeight > el.clientHeight + 1);
    const o = new ResizeObserver(look);
    o.observe(el);
    look();
    return () => o.disconnect();
  }, [text]);
  const shown = masked(text, s.certs);
  return (
    <>
      <code ref={box} className={`yk-cmd${shown === text ? '' : ' is-masked'}${whole ? '' : ' is-short'}`}>
        {shown}
      </code>
      {long && !whole && (
        <Act variant="ghost" icon={SIGN.more} onClick={() => setWhole(true)}>
          {t('home.whole')}
        </Act>
      )}
    </>
  );
}
const Accept = ({ x, tools }: { x: Ctx; tools: ToolView[] }) => (
  <Act variant="ghost" icon={SIGN.keep} onClick={() => void x.send('accept', { tools: tools.map((i) => i.id) })}>
    {t('home.accept')}
  </Act>
);
function Copy({ text }: { text: string }) {
  const [done, copy] = useCopy();
  return (
    <Act icon={done ? 'check' : SIGN.copy} onClick={() => copy('cmd', text)}>
      {done ? t('ui.copied') : t('ui.copy')}
    </Act>
  );
}

/** Что сделать самому: инструмент, причина, готовая команда. */
function Tasks({ s, x, list }: { s: Snapshot; x: Ctx; list: Task[] }) {
  const checking = s.busy?.what === 'check';
  return (
    <section className="yk-list" aria-label={t('home.help')}>
      {list.map(({ tools, no }) => (
        <div className="yk-task" key={tools[0]!.id}>
          <Tile icon={TOOL_ICON[tools[0]!.kind]} />
          <div className="yk-cell">
            <div className="yk-task-top">
              <div className="yk-cell">
                <div className="yk-name">{t('log.list', { list: tools.map((i) => i.name) })}</div>
                <div className="yk-meta">
                  <Rich>{tell(no.text)}</Rich>
                </div>
              </div>
              {no.kind !== 'left' && <Accept x={x} tools={tools} />}
              {no.command && <Copy text={no.command} />}
            </div>
            {no.command && <Command s={s} text={no.command} />}
          </div>
        </div>
      ))}
      {list.some(({ no }) => !no.unseen) && (
        <div className="yk-task-foot">
          <span className="yk-meta grow">{t(s.settings.hourly ? 'home.didHourly' : 'home.did')}</span>
          <Act
            variant="primary"
            icon={SIGN.check}
            busy={checking}
            dis={!!s.busy}
            onClick={() => void x.send('check', null)}
          >
            {checking ? t('ui.checking') : t('ui.check')}
          </Act>
        </div>
      )}
    </section>
  );
}

function ToolState({ s, i }: { s: Snapshot; i: ToolView }) {
  const n = yes(s).length;
  const lost = count(i, 'lost');
  const off = count(i, 'off');
  if (s.busy?.what === 'fix' && s.busy.id === i.id) return <State kind="busy">{t('ui.fixing')}</State>;
  if (lost) return <State kind="bad">{n === lost ? t('home.rowLost') : t('home.rowMissing', { n: lost })}</State>;
  if (i.trouble && (i.accepted || i.trouble.kind === 'sealed')) return <Quiet>{tell(i.trouble.title)}</Quiet>;
  if (i.trouble && (n || i.trouble.kind === 'left')) return <State kind="attn">{tell(i.trouble.title)}</State>;
  if (!n || off === n) return <Quiet>{t('home.rowOff')}</Quiet>;
  if (off) return <Quiet>{t('home.rowWithout', { n: off })}</Quiet>;
  if (s.fresh.includes(i.id))
    return (
      <>
        <span className="yk-meta">{t('home.rowFresh')}</span>
        <Ok />
      </>
    );
  return <Ok />;
}
function Tool({ s, i, x, open, toggle }: { s: Snapshot; i: ToolView; x: Ctx; open: boolean; toggle: () => void }) {
  const n = yes(s).length;
  const off = count(i, 'off');
  const no = i.trouble;
  return (
    <div className="yk-tool">
      <button className="yk-tool-head" aria-expanded={open} onClick={toggle}>
        <Tile icon={TOOL_ICON[i.kind]} />
        <span className="yk-tool-name" title={`${tell(i.name)} ${tell(i.detail)}`}>
          {tell(i.name)} <small>{tell(i.detail)}</small>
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
          {off > 0 && (
            <Act icon={SIGN.redo} onClick={() => void x.send('redo', { tool: i.id })}>
              {t('home.redo')}
            </Act>
          )}
          {no?.fp && (
            <Act icon={SIGN.remove} dis={!!s.busy} onClick={() => void x.send('remove', { fp: no.fp! })}>
              {t('home.remove')}
            </Act>
          )}
          {no?.command && (n > 0 || no.kind === 'left') && <Command s={s} text={no.command} />}
          {no && !no.fp && (n > 0 || no.kind === 'left') && (
            <div className="yk-acts">
              {no.command && <Copy text={no.command} />}
              {(no.kind === 'own' || no.kind === 'admin') && !i.accepted && <Accept x={x} tools={[i]} />}
              {no.kind === 'site' && (
                <Act iconRight={SIGN.go} onClick={() => x.go('set:sites')}>
                  {t('home.siteOpen')}
                </Act>
              )}
            </div>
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
          <p>{t('home.firstNeed')}</p>
          <Acts>
            <Act variant="primary" big icon={SIGN.connect} onClick={x.addRepo}>
              {t('ui.connect')}
            </Act>
            <Act big icon={SIGN.file} onClick={x.addFile}>
              {t('home.pick')}
            </Act>
          </Acts>
          <p className="yk-first-ask">
            {t('find.ask')}{' '}
            <button type="button" className="yk-link" onClick={() => x.findRoot()}>
              {t('find.link')}
            </button>
          </p>
          {kinds.length > 0 && (
            <div className="yk-seen">
              <h2>{t('home.seen')}</h2>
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
  const [first] = matters(s);
  const wait = waits(s);
  const ready = wait.length === 1 && wait[0]!.proof === 'mac';
  // Поверх срочного о сроке не говорим. Замена уже стоит — говорить не о чем.
  const urgent = ['damaged', 'torn', 'gone', 'lost', 'wait'].includes(first?.is ?? '');
  const soon =
    !urgent && !s.busy ? yes(s).find((c) => c.soon && replacement(s.certs, c)?.decision !== 'yes') : undefined;
  const refused = soon && replacement(s.certs, soon)?.decision === 'no' ? replacement(s.certs, soon) : undefined;
  const checking = s.busy?.what === 'check';
  const still = !s.busy || checking;
  const list = still && (first?.is === 'help' || first?.is === 'left') ? tasks(first.tools) : [];
  const inside = list.flatMap((l) => l.tools);
  const rest = s.tools.filter((i) => !inside.includes(i));
  const ask = list.some((l) => !l.no.unseen);
  return (
    <Page
      title={t('nav.home')}
      own
      tools={
        <>
          {!checking && s.checkedAt && first && <span className="yk-quiet yk-when">{checked(s.checkedAt)}</span>}
          {!ask && (
            <Act
              variant="ghost"
              icon={SIGN.check}
              busy={checking}
              dis={!!s.busy}
              onClick={() => void x.send('check', null)}
            >
              {checking ? t('ui.checking') : t('ui.check')}
            </Act>
          )}
        </>
      }
    >
      <Main s={s} x={x} first={first} />
      {wait.length > 0 && first && first.is !== 'wait' && first.is !== 'damaged' && !s.busy && (
        <section className="yk-card">
          <Tile icon="shield" />
          <div className="yk-cell">
            <div className="yk-name">
              {wait.length > 1 ? t('note.waitsMany', { n: wait.length }) : t(ready ? 'note.fresh' : 'home.cardOne')}
            </div>
            <div className="yk-meta">{t('log.list', { list: wait.map((c) => c.name) })}</div>
          </div>
          <Act icon={ready ? SIGN.install : SIGN.verify} onClick={() => x.go(`ask:${wait[0]!.fp}`)}>
            {t(ready ? 'ask.yes' : 'ui.verify')}
          </Act>
        </section>
      )}
      {list.length > 0 && <Tasks s={s} x={x} list={list} />}
      {first?.is === 'fresh' && !s.sites.length && !s.busy && (
        <section className="yk-card">
          <Tile icon="globe" />
          <div className="yk-cell">
            <div className="yk-name">{t('home.try')}</div>
            <div className="yk-meta">{t('home.tryText')}</div>
          </div>
          <Act iconRight={SIGN.go} onClick={() => x.go('set:sites')}>
            {t('home.tryAct')}
          </Act>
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
            <div className="yk-meta">{next(s, soon)}</div>
          </div>
          {refused ? (
            <Act icon={SIGN.verify} onClick={() => x.go(`ask:${refused.fp}`)}>
              {t('certs.review')}
            </Act>
          ) : (
            <Act iconRight={SIGN.go} onClick={() => x.go('certs', soon.fp)}>
              {t('home.open')}
            </Act>
          )}
        </section>
      )}
      <section>
        <h2>{t(list.length ? 'home.rest' : 'home.tools')}</h2>
        <div className="yk-list">
          {rest.map((i) => (
            <Tool key={i.id} s={s} i={i} x={x} open={open === i.id} toggle={() => setOpen(open === i.id ? '' : i.id)} />
          ))}
        </div>
      </section>
    </Page>
  );
}
