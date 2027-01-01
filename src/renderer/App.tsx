import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Go, UpdateView } from '../shared/bridge.ts';
import type { Found, Snapshot, Wrong } from '../shared/model.ts';
import { t, tell } from '../i18n/index.ts';
import { say as phrase } from '../i18n/say.ts';
import { AddDialog, CertDialog, WrongDialog, type Prev } from './dialogs';
import { FindDialog } from './find';
import { Icon, type IconName } from './kit/Icon';
import { SIGN, State, type Ctx } from './parts';
import { Certs } from './screens/Certs';
import { Home } from './screens/Home';
import { Log } from './screens/Log';
import { Prefs, useUpdate, type SetPage } from './screens/Prefs';
import { named } from './words.ts';
import { useActions, useFocusKeeper, useSnapshot, useTick } from './store.ts';
import { waits } from '../shared/status.ts';

type Screen = 'home' | 'certs' | 'log';
const NAV: [Screen, IconName, `nav.${Screen}`][] = [
  ['home', 'gauge', 'nav.home'],
  ['certs', 'shield', 'nav.certs'],
  ['log', 'clock', 'nav.log'],
];

function Side({ s, at, go, u }: { s: Snapshot | null; at: Screen; go: (x: Go) => void; u: UpdateView | null }) {
  const wait = s ? waits(s).length : 0;
  const warn = (text: string) => (
    <span className="yk-navbad" title={text}>
      <Icon name="alert" />
      <span className="sr-only">{text}</span>
    </span>
  );
  const row = ([id, icon, title]: [Screen, IconName, `nav.${Screen}`]) => (
    <button
      key={id}
      className={`hx-nav-row${at === id ? ' is-active' : ''}`}
      aria-current={at === id ? 'page' : undefined}
      onClick={() => go(id)}
    >
      <Icon name={icon} />
      <span className="grow">{t(title)}</span>
      {id === 'certs' && wait > 0 && (
        <span className="yk-count" aria-label={t('nav.wait', { n: wait })}>
          {wait}
        </span>
      )}
      {id === 'certs' && s?.sources.some((r) => r.problem) && warn(t('nav.sourceBad'))}
    </button>
  );
  return (
    <aside className="yk-side">
      <div className="yk-drag" />
      <nav aria-label={t('nav.sections')}>{NAV.map(row)}</nav>
      <div className="yk-foot">
        {u?.phase === 'ready' && (
          <button className="hx-nav-row yk-updrow" onClick={() => go('set:updates')}>
            <Icon name="download" />
            <span className="grow">{t('nav.updateReady', { version: u.next ?? '' })}</span>
          </button>
        )}
        <button className="hx-nav-row" onClick={() => go(u?.phase === 'forged' ? 'set:updates' : 'set')}>
          <Icon name="gear" />
          <span className="grow">{t('nav.set')}</span>
          {u?.phase === 'forged' && warn(t('nav.updateBad'))}
        </button>
      </div>
    </aside>
  );
}

/** Сверка подряд: что осталось, сколько уже решено и чем кончилось с прошлым. */
interface Queue {
  list: string[];
  done: number;
  prev: Prev | null;
  review: boolean;
  early: boolean;
}

export function App() {
  useTick();
  const s = useSnapshot();
  const u = useUpdate();
  const { toast, close, say, send } = useActions();
  const [at, setAt] = useState<Screen>('home');
  const [cert, setCert] = useState('');
  const [page, setPage] = useState<SetPage | null>(null);
  const [queue, setQueue] = useState<Queue | null>(null);
  const [want, setWant] = useState('');
  const [adding, setAdding] = useState(false);
  const [wrong, setWrong] = useState<Wrong | null>(null);
  /** Поиск корня: с адреса сайта или с того, что уже ответил движок про выбранный файл. */
  const [find, setFind] = useState<{ n: number; url?: string | undefined; found?: Found | undefined } | null>(null);
  const finds = useRef(0);
  /** Сертификат, который ставится прямо сейчас. Его окно не закрывает ни уведомление, ни меню. */
  const [held, setHeld] = useState('');
  const holding = useRef('');
  holding.current = held;

  const now = useRef(s);
  now.current = s;
  /** Первым идёт тот, что открыли, дальше остальные ждущие. Отклонённый пересматриваем отдельно. */
  const compare = useCallback((fp: string, picked = false, prev: Prev | null = null) => {
    // Окно только открылось из уведомления: очередь соберём, когда придёт снимок.
    if (!now.current) return setWant(fp);
    const known = now.current?.certs.find((c) => c.fp === fp);
    const review = known?.decision === 'no';
    const rest = review ? [] : waits(now.current).map((c) => c.fp);
    setQueue({ list: [fp, ...rest.filter((x) => x !== fp)], done: 0, prev, review, early: picked && !known });
  }, []);
  useEffect(() => {
    if (!want || !s) return;
    setWant('');
    compare(want);
  }, [want, s, compare]);
  const go = useCallback(
    (to: Go, focus = '') => {
      if (to.startsWith('set')) return setPage((to.split(':')[1] as SetPage | undefined) ?? 'general');
      setPage(null);
      if (to.startsWith('ask:')) return compare(to.slice(4));
      if (to === 'certs' && focus) setCert(focus);
      if (to.startsWith('source:')) {
        setCert(to.slice(7));
        return setAt('certs');
      }
      setAt(to as Screen);
    },
    [compare],
  );
  useEffect(
    () =>
      window.yakor.onGo((to) => {
        if (holding.current) return;
        setQueue(null);
        setAdding(false);
        setWrong(null);
        setFind(null);
        void window.yakor.ask('cancelFind', null).catch(() => {});
        go(to);
      }),
    [go],
  );
  /** Поиск кончился: корень сверяем, негодный объясняем, остальное показывает само окно поиска. */
  const settle = useCallback(
    (f: Found) => {
      const root = f.is === 'root' ? f : null;
      setFind(root || f.is === 'unfit' || f.is === 'no' ? null : { n: ++finds.current, found: f });
      setWrong(f.is === 'unfit' ? f.wrong : null);
      if (root) compare(root.fp, true, { text: phrase('find.found', { site: named(root.whose) }), ok: true });
      if (f.is === 'no') say({ text: f.text, ok: false });
    },
    [compare, say],
  );
  const x = useMemo<Ctx>(
    () => ({
      send,
      go,
      say,
      addRepo: () => setAdding(true),
      findRoot: (url) => {
        setAdding(false);
        setFind({ n: ++finds.current, url });
      },
      addFile: () =>
        void window.yakor.pickFile().then(
          (r) => {
            // Передумал выбирать: окно с объяснением остаётся.
            if (!r) return;
            // Пока файл ждал очереди, человек начал другой поиск или передумал.
            if (r.found?.is === 'off') return;
            setAdding(false);
            if (r.found) return settle(r.found);
            setFind(null);
            setWrong(r.wrong ?? null);
            if (r.fp) compare(r.fp, true);
            else if (!r.wrong) say({ text: r.text ?? '', ok: r.ok });
          },
          () => {
            setWrong(null);
            say({ text: phrase('no.picked'), ok: false });
          },
        ),
    }),
    [send, go, say, compare, settle],
  );
  useFocusKeeper();
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [close]);

  // Сертификат мог исчезнуть из очереди, пока окно открыто: тогда идёт следующий.
  const list = (queue?.list ?? []).filter((fp) => {
    const d = s?.certs.find((c) => c.fp === fp)?.decision;
    return fp === held || d === 'wait' || (d === 'no' && queue?.review);
  });
  // Выбранный файл движок уже принял, а снимок с ним ещё в пути.
  const early = !!queue?.early && !s?.certs.some((c) => c.fp === queue.list[0]);
  const asked = early ? undefined : s?.certs.find((c) => c.fp === list[0]);
  const over = !!queue && !early && !asked;
  useEffect(() => {
    if (over) setQueue(null);
  }, [over]);
  const modal = !!asked || adding || !!wrong || !!find || (!!page && !!s?.ready);
  return (
    <div className="yk-win">
      <div className="yk-under-modal" inert={modal}>
        <Side s={s} at={at} go={(id) => go(id)} u={u} />
        {!s?.ready ? (
          <main className="yk-main">
            <div className="yk-drag" />
            <div className="yk-wait">
              <State kind="busy">{t('ui.looking')}</State>
            </div>
          </main>
        ) : at === 'home' ? (
          <Home s={s} x={x} />
        ) : at === 'certs' ? (
          <Certs s={s} x={x} at={cert} setAt={setCert} />
        ) : (
          <Log s={s} x={x} />
        )}
      </div>
      <div className="yk-toasts" role="status">
        {toast && (
          <div className={`hx-toast hx-toast--${toast.ok ? 'success' : 'danger'}`} key={toast.id}>
            <span className="hx-toast-icon">
              <Icon name={toast.ok ? 'check' : 'alert'} />
            </span>
            <span className="hx-toast-text">{tell(toast.text)}</span>
            {toast.event && (
              <button
                className="hx-toast-action"
                onClick={() => {
                  close();
                  void send('undo', { event: toast.event! });
                }}
              >
                <Icon name={SIGN.undo} size={14} />
                {t(toast.word === 'return' ? 'ui.return' : 'ui.undo')}
              </button>
            )}
            <button className="hx-toast-close" aria-label={t('ui.close')} onClick={close}>
              <Icon name="x" />
            </button>
          </div>
        )}
      </div>
      {page && s?.ready && !asked && !adding && !wrong && !find && (
        <Prefs s={s} x={x} u={u} at={page} setAt={setPage} close={() => setPage(null)} />
      )}
      {asked && queue && s && (
        <CertDialog
          key={asked.fp}
          s={s}
          c={asked}
          x={x}
          step={{ n: queue.done + 1, of: queue.done + list.length }}
          prev={queue.prev}
          // Закрываем только себя: за это время могли открыть другой сертификат.
          close={() => setQueue((q) => (q === queue ? null : q))}
          next={(prev) => {
            const rest = list.filter((fp) => fp !== asked.fp);
            setQueue(rest.length ? { ...queue, list: rest, done: queue.done + 1, prev } : null);
            return rest.length > 0;
          }}
          jump={(fp) => setQueue({ ...queue, list: [fp, ...list.filter((x) => x !== fp)] })}
          hold={(on) => setHeld(on ? asked.fp : '')}
        />
      )}
      {adding && !asked && <AddDialog x={x} close={() => setAdding(false)} />}
      {find && !asked && (
        <FindDialog key={find.n} url={find.url} found={find.found} x={x} settle={settle} close={() => setFind(null)} />
      )}
      {wrong && !asked && <WrongDialog w={wrong} x={x} close={() => setWrong(null)} />}
    </div>
  );
}
