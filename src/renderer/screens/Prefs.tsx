import { useEffect, useId, useState, type ReactNode } from 'react';
import { t } from '../../i18n/index.ts';
import { LANGS, type Lang, type LangChoice } from '../../shared/langs.ts';
import type { UpdateView } from '../../shared/bridge.ts';
import type { Settings, SiteView, Snapshot } from '../../shared/model.ts';
import { Switch } from '../kit/Choice';
import { SelectInput, StatusLine, TextInput } from '../kit/Field';
import { Icon } from '../kit/Icon';
import { Act, Bar100, Ok, Page, State, type Ctx } from '../parts';
import { checked, nights, shortDay, yes } from '../words.ts';

function Row({
  title,
  text,
  bad,
  children,
  more,
  live,
}: {
  title: ReactNode;
  text: string;
  bad?: boolean;
  children?: ReactNode;
  more?: ReactNode;
  live?: boolean;
}) {
  return (
    <div className={`yk-set${live ? ' yk-upd' : ''}`} aria-live={live ? 'polite' : undefined}>
      <div className="yk-cell">
        <div className={`yk-name${bad ? ' is-bad' : ''}`}>
          {bad && <Icon name="alert" />}
          {title}
        </div>
        <div className="yk-meta">{text}</div>
        {more}
      </div>
      {children}
    </div>
  );
}
function Toggle({
  s,
  x,
  id,
  title,
  text,
}: {
  s: Snapshot;
  x: Ctx;
  id: Exclude<keyof Settings, 'lang'>;
  title: string;
  text: string;
}) {
  return (
    <Row title={title} text={text}>
      <Switch checked={s.settings[id]} aria-label={title} onChange={(v) => void x.send('settings', { [id]: v })} />
    </Row>
  );
}

/** Стоит первой: её должен найти и тот, кто не понимает нынешний язык. Поэтому каждый язык назван на себе самом. */
function Language({ s, x }: { s: Snapshot; x: Ctx }) {
  const id = useId();
  const all = (Object.keys(LANGS) as Lang[]).map((value) => ({ value, label: LANGS[value] }));
  return (
    <section>
      <h3>{t('set.lang')}</h3>
      <div className="yk-list">
        <Row title={<label htmlFor={id}>{t('set.langApp')}</label>} text={t('set.langText')}>
          <SelectInput
            id={id}
            className="yk-lang"
            data-in="lang"
            value={s.settings.lang}
            options={[{ value: 'auto', label: t('set.langAuto', { lang: LANGS[s.macLang] }) }, ...all]}
            onChange={(e) => void x.send('settings', { lang: e.target.value as LangChoice })}
          />
        </Row>
      </div>
    </section>
  );
}
/** Когда выпущена версия, которая ждёт установки. */
function readyText(released: string | undefined): string {
  if (!released) return t('set.readyText');
  const n = nights(released);
  if (n === 0) return t('set.readyToday');
  return n === 1 ? t('set.readyYesterday') : t('set.readyDate', { date: shortDay(released) });
}
function Update({ s, u }: { s: Snapshot; u: UpdateView }) {
  const working = !!s.busy && s.busy.what !== 'check';
  const act = window.yakor.update;
  const version = u.next ?? '';
  const check = (label: string) => <Act onClick={() => void act('check')}>{label}</Act>;
  switch (u.phase) {
    case 'off':
      return <Row live title={t('set.off')} text={t('set.offText')} />;
    case 'checking':
      return (
        <Row live title={t('set.checking')} text={t('home.seconds')}>
          <Act busy>{t('ui.checking')}</Act>
        </Row>
      );
    case 'found':
      return (
        <Row live title={t('set.found', { version })} text={t('set.foundText')}>
          <Act onClick={() => void act('load')}>{t('set.download')}</Act>
        </Row>
      );
    case 'loading':
      return (
        <Row
          live
          title={
            u.percent === 100 ? t('set.verifying', { version }) : t('set.loading', { version, percent: u.percent ?? 0 })
          }
          text={t('set.loadingText')}
          more={<Bar100 value={u.percent ?? 0} label={t('set.loadingBar')} />}
        />
      );
    case 'ready': {
      const text = working ? t('set.readyWait') : readyText(u.released);
      const list = u.notes?.[s.lang === 'ru' ? 'ru' : 'en'];
      const news = list?.length ? (
        <ul className="yk-news" lang={s.lang === 'ru' ? 'ru' : 'en'}>
          {list.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      ) : null;
      return (
        <Row live title={t('set.ready', { version })} text={text} more={news}>
          <Act variant="primary" dis={working} onClick={() => void act('restart')}>
            {t('set.restart')}
          </Act>
        </Row>
      );
    }
    case 'offline':
      return (
        <Row live title={t('set.offline')} text={t('set.offlineText')}>
          {check(t('ui.retry'))}
        </Row>
      );
    case 'failed':
      return (
        <Row live title={t('set.failed')} text={t('set.failedText')}>
          <Act variant="ghost" onClick={() => void act('page')}>
            {t('set.page')}
          </Act>
          {check(t('ui.retry'))}
        </Row>
      );
    case 'place':
      return <Row live title={t('set.place')} text={t('set.placeText')} />;
    case 'forged':
      return (
        <Row live bad title={t('set.forged')} text={t('set.forgedText', { version: u.version })}>
          {check(t('ui.retry'))}
        </Row>
      );
    default:
      return (
        <Row live title={t('set.latest')} text={u.checkedAt ? checked(u.checkedAt) : t('set.notChecked')}>
          {check(t('ui.check'))}
        </Row>
      );
  }
}

/** Сайт подтверждён одним корневым сертификатом, поэтому один адрес проверяет только его. */
function Sites({ s, x }: { s: Snapshot; x: Ctx }) {
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const have = yes(s);
  const on = (r: SiteView) => have.some((c) => c.fp === r.root);
  const why = (r: SiteView): string => {
    if (r.root === 'wait') return t('set.siteWait');
    if (r.root === 'none') return t('set.siteNone');
    if (r.root === 'public') return t('set.sitePublic');
    if (r.root === 'unknown' || !r.name) return t('set.siteUnknown');
    return t(on(r) ? 'set.siteOn' : 'set.siteOff', { cert: r.name });
  };
  const says = (r: SiteView) => {
    if (r.root === 'wait') return <State kind="busy">{t('ui.checking')}</State>;
    if (r.root === 'none') return <State kind="attn">{t('set.siteSilent')}</State>;
    if (r.root === 'public' || r.root === 'unknown') return <State kind="attn">{t('set.siteUnfit')}</State>;
    return on(r) ? <Ok text={t('set.siteChecked')} /> : <State kind="attn">{t('set.siteNot')}</State>;
  };
  const add = async () => {
    if (!text.trim()) return;
    const url = text;
    const wait = x.send('addSite', { url }, true);
    // Плохой адрес движок отвергает сразу, хороший проверяет дольше: поле очищаем, не дожидаясь.
    const r = await Promise.race([wait, new Promise<null>((ok) => setTimeout(() => ok(null), 300))]);
    if (r && !r.ok && r.code === 'wrong') return setBad(true);
    if (r && !r.ok) x.say({ text: r.text, ok: false });
    setText('');
  };
  const bare = have.filter((c) => !s.sites.some((r) => r.root === c.fp)).map((c) => c.name);
  const note =
    bare.length && s.sites.length
      ? t('set.siteBare', { certs: bare })
      : bare.length
        ? t('set.siteNoneYet')
        : have.length
          ? t('set.siteAll')
          : t('set.siteAny');
  return (
    <section>
      <h3>{t('set.sites')}</h3>
      <p className="yk-net yk-sites-lead">{t('set.sitesText')}</p>
      {s.sites.length > 0 && (
        <div className="yk-list yk-sites">
          {s.sites.map((r) => (
            <div className="yk-set" key={r.url}>
              <div className="yk-cell">
                <div className="yk-name" title={r.url}>
                  {r.url.replace('https://', '')}
                </div>
                <div className="yk-meta" title={why(r)}>
                  {why(r)}
                </div>
              </div>
              {says(r)}
              <Act
                variant="ghost"
                icon="x"
                label={t('set.siteRemove')}
                tipAlign="end"
                onClick={() => {
                  void x.send('removeSite', { url: r.url }, true);
                  document.querySelector<HTMLElement>('[data-in="site"]')?.focus({ preventScroll: true });
                }}
              />
            </div>
          ))}
        </div>
      )}
      <div className="yk-add">
        <TextInput
          data-in="site"
          aria-label={t('set.siteField')}
          placeholder="https://"
          value={text}
          invalid={bad}
          onChange={(e) => {
            setText(e.target.value);
            setBad(false);
          }}
          onKeyDown={(e) => e.key === 'Enter' && void add()}
        />
        <Act big dis={!text.trim()} onClick={() => void add()}>
          {t('set.siteAdd')}
        </Act>
      </div>
      <div className="yk-sites-note" aria-live="polite">
        {bad ? <StatusLine tone="error">{t('no.site')}</StatusLine> : <p className="hx-field-note">{note}</p>}
      </div>
    </section>
  );
}

export function useUpdate(): UpdateView | null {
  const [u, set] = useState<UpdateView | null>(null);
  useEffect(() => {
    void window.yakor.updateState().then(set, () => {});
    return window.yakor.onUpdate(set);
  }, []);
  return u;
}

export function Prefs({ s, x, u }: { s: Snapshot; x: Ctx; u: UpdateView | null }) {
  const none = !s.mine && !yes(s).length && !s.sources.length;
  const id = useId();
  return (
    <Page title={t('nav.set')}>
      <Language s={s} x={x} />
      <section>
        <h3>{t('set.updates')}</h3>
        <div className="yk-list">
          {u && <Update s={s} u={u} />}
          <Toggle
            s={s}
            x={x}
            id="autoUpdate"
            title={t('set.auto')}
            text={t(s.settings.autoUpdate ? 'set.autoOn' : 'set.autoOff')}
          />
        </div>
        {u && <p className="hx-field-note yk-under-list">{t('set.version', { version: u.version })}</p>}
      </section>
      <section>
        <h3>{t('set.background')}</h3>
        <div className="yk-list">
          <Toggle s={s} x={x} id="login" title={t('set.login')} text={t('set.loginText')} />
          <Toggle s={s} x={x} id="hourly" title={t('set.hourly')} text={t('set.hourlyText')} />
          <Toggle s={s} x={x} id="notify" title={t('set.notify')} text={t('set.notifyText')} />
        </div>
      </section>
      <Sites s={s} x={x} />
      <section>
        <h3>{t('set.net')}</h3>
        <p className="yk-net">{t('set.netText')}</p>
      </section>
      <section aria-labelledby={id}>
        <h3 id={id}>{t('set.wipe')}</h3>
        <div className="yk-list">
          <Row title={t('set.wipeTitle')} text={t(none ? 'set.wipeNone' : 'set.wipeText')}>
            <Act variant="danger" dis={none || !!s.busy} onClick={() => void x.send('wipe', null)}>
              {t('set.wipeAct')}
            </Act>
          </Row>
        </div>
      </section>
    </Page>
  );
}
