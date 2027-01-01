import { useEffect, useRef, type ReactNode } from 'react';
import { t, tell } from '../i18n/index.ts';
import { Icon, type IconName } from './kit/Icon';
import { Act, SIGN } from './parts';
import type { Snapshot } from '../shared/model.ts';
import { useActions, useSnapshot, useTick, type Send } from './store.ts';
import { except, matters, yes, type Matter } from '../shared/status.ts';
import { checked, noticed } from './words.ts';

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

const fine = (s: Snapshot, n: number) => {
  const other = except(s);
  return other.length ? t('home.fineExcept', { n, tools: other.map((i) => i.name) }) : t('tray.fine', { n });
};
function Row({ s, m, send }: { s: Snapshot; m: Matter; send: Send }) {
  const { open } = window.yakor;
  const look = (word: 'ui.look' | 'ui.what', to: Parameters<typeof open>[0] = 'home') => (
    <Act iconRight={SIGN.go} onClick={() => open(to)}>
      {t(word)}
    </Act>
  );
  const names = 'tools' in m ? t('log.list', { list: m.tools.map((x) => x.name) }) : '';
  switch (m.is) {
    case 'damaged':
      return <Item kind="bad" icon="alert" title={t('home.damaged')} text={t('tray.damagedText')} />;
    case 'torn':
      return (
        <Item kind="attn" icon="alert" title={t('home.torn', { certs: m.certs })} text={t('tray.tornText')}>
          <Act icon={SIGN.remove} dis={!!s.busy} onClick={() => void send('remove', { fp: m.fp })}>
            {t('home.remove')}
          </Act>
        </Item>
      );
    case 'gone':
      return (
        <Item kind="attn" icon="shield" title={t('note.gone')} text={t('tray.goneText', { cert: m.cert.name })}>
          {look('ui.look')}
        </Item>
      );
    case 'lost': {
      const fixing = s.busy?.what === 'fix';
      const n = m.tools.length;
      return (
        <Item
          kind="bad"
          icon="alert"
          title={n === 1 ? t('tray.lost', { tool: m.tools[0]!.name }) : t('tray.lostMany', { n })}
          text={s.failed ? tell(s.failed.text) : s.broken ? noticed(s.broken.at) : t('home.toFix')}
        >
          <Act
            variant="primary"
            icon={SIGN.install}
            busy={fixing}
            dis={!!s.busy}
            onClick={() => void send('fix', null)}
          >
            {fixing ? t('ui.fixing') : t('ui.fix')}
          </Act>
        </Item>
      );
    }
    case 'wait': {
      const [cert] = m.certs;
      const many = m.certs.length > 1;
      const ready = !many && cert!.proof === 'mac';
      return (
        <Item
          kind="attn"
          icon="shield"
          title={many ? t('tray.freshMany', { n: m.certs.length }) : t('note.fresh')}
          text={many ? t('tray.waits') : t(ready ? 'note.ready' : 'tray.waitsOne', { cert: cert!.name })}
        >
          <Act icon={ready ? SIGN.install : SIGN.verify} onClick={() => open(`ask:${cert!.fp}`)}>
            {t(ready ? 'ask.yes' : 'ui.verify')}
          </Act>
        </Item>
      );
    }
    case 'left':
      return (
        <Item kind="attn" icon="alert" title={t('home.left')} text={names}>
          {look('ui.what')}
        </Item>
      );
    case 'help':
      return (
        <Item kind="attn" icon="alert" title={t('home.help')} text={names}>
          {look('ui.what')}
        </Item>
      );
    case 'site':
      return (
        <Item kind="attn" icon="globe" title={t('home.site')} text={names}>
          {look('ui.what')}
        </Item>
      );
    case 'deaf':
      return (
        <Item
          kind="attn"
          icon="branch"
          title={t('tray.unread')}
          text={t('tray.unreadText', { name: m.sources[0]!.name })}
        >
          {look('ui.what', `source:${m.sources[0]!.id}`)}
        </Item>
      );
    case 'off':
      return (
        <Item
          kind="off"
          icon="undo"
          title={t('home.off')}
          text={t('home.offMany', { tools: m.tools.map((x) => x.name) })}
        >
          {look('ui.look')}
        </Item>
      );
    case 'fresh':
      return (
        <Item kind="ok" icon="check" title={t('tray.fresh')} text={t('tray.freshText')}>
          <Act icon={SIGN.keep} onClick={() => void send('gotIt', null)}>
            {t('home.gotIt')}
          </Act>
        </Item>
      );
  }
}

/** Окошко у значка в строке меню: все дела по порядку, у каждого одно действие. */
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
  const all = s ? matters(s) : [];
  const n = s ? yes(s).length : 0;
  return (
    <div className="yk-win yk-tray">
      <div className="yk-pop" ref={box}>
        {!s?.ready && !all.length && <Item kind="off" icon="clock" title={t('ui.looking')} text={t('home.seconds')} />}
        {s && all.map((m) => <Row key={m.is === 'torn' ? m.fp : m.is} s={s} m={m} send={send} />)}
        {s?.ready &&
          !all.length &&
          (n ? (
            <Item kind="ok" icon="check" title={t('home.fine')} text={fine(s, n)} />
          ) : s.wiped ? (
            <Item kind="ok" icon="check" title={t('log.wiped')} text={tell(s.wiped)} />
          ) : (
            <Item kind="off" icon="anchor" title={t('home.none')} text={t('tray.connect')} />
          ))}
        <footer>
          <span className="yk-quiet grow">{s?.checkedAt ? checked(s.checkedAt) : ''}</span>
          <Act variant="ghost" iconRight={SIGN.go} onClick={() => window.yakor.open('home')}>
            {t('tray.open')}
          </Act>
        </footer>
      </div>
    </div>
  );
}
