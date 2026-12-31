import { useEffect, useRef, type ReactNode } from 'react';
import { t, tell } from '../i18n/index.ts';
import { Icon, type IconName } from './kit/Icon';
import { Act } from './parts';
import { useActions, useSnapshot, useTick } from './store.ts';
import { checked, count, gone, noticed, waits, yes } from './words.ts';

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
  const lost = s?.tools.filter((x) => count(x, 'lost')) ?? [];
  const wait = s ? waits(s) : [];
  const n = s ? yes(s).length : 0;
  const old = s ? gone(s) : undefined;
  const left = s?.tools.find((x) => x.trouble?.kind === 'left');
  const deaf = s?.sources.find((r) => r.problem?.told);
  const fixing = s?.busy?.what === 'fix';
  return (
    <div className="yk-win yk-tray">
      <div className="yk-pop" ref={box}>
        {!s?.ready && <Item kind="off" icon="clock" title={t('ui.looking')} text={t('home.seconds')} />}
        {s?.damaged && <Item kind="bad" icon="alert" title={t('home.damaged')} text={t('tray.damagedText')} />}
        {s?.ready && lost.length > 0 && (
          <Item
            kind="bad"
            icon="alert"
            title={lost.length === 1 ? t('tray.lost', { tool: lost[0]!.name }) : t('tray.lostMany', { n: lost.length })}
            text={s.failed ? tell(s.failed.text) : s.broken ? noticed(s.broken.at) : t('home.toFix')}
          >
            <Act variant="primary" busy={fixing} dis={!!s.busy || s.damaged} onClick={() => void send('fix', null)}>
              {fixing ? t('ui.fixing') : t('ui.fix')}
            </Act>
          </Item>
        )}
        {s?.ready && old && (
          <Item kind="attn" icon="shield" title={t('note.gone')} text={t('tray.goneText', { cert: old.name })}>
            <Act onClick={() => window.yakor.open('home')}>{t('ui.look')}</Act>
          </Item>
        )}
        {s?.ready && wait.length > 0 && (
          <Item
            kind="attn"
            icon="shield"
            title={wait.length > 1 ? t('tray.freshMany', { n: wait.length }) : t('note.fresh')}
            text={wait.length > 1 ? t('tray.waits') : t('tray.waitsOne', { cert: wait[0]!.name })}
          >
            <Act onClick={() => window.yakor.open(`ask:${wait[0]!.fp}`)}>{t('ui.look')}</Act>
          </Item>
        )}
        {s?.ready && !s.damaged && left && (
          <Item kind="attn" icon="alert" title={t('trouble.left')} text={t('tray.leftText', { tool: left.name })}>
            <Act onClick={() => window.yakor.open('home')}>{t('ui.what')}</Act>
          </Item>
        )}
        {s?.ready && deaf && (
          <Item kind="attn" icon="branch" title={t('tray.unread')} text={t('tray.unreadText', { name: deaf.name })}>
            <Act onClick={() => window.yakor.open('sources')}>{t('ui.what')}</Act>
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
            <Item kind="ok" icon="check" title={t('home.fine')} text={t('tray.fine', { n })} />
          ) : (
            <Item kind="off" icon="anchor" title={t('home.none')} text={t('tray.connect')} />
          ))}
        <footer>
          <span className="yk-quiet grow">{s?.checkedAt ? checked(s.checkedAt) : ''}</span>
          <Act variant="ghost" onClick={() => window.yakor.open('home')}>
            {t('tray.open')}
          </Act>
        </footer>
      </div>
    </div>
  );
}
