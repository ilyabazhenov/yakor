import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChainView, Found } from '../shared/model.ts';
import { t, tell } from '../i18n/index.ts';
import type { Label } from '../i18n/say.ts';
import { StatusLine, TextInput } from './kit/Field';
import { Icon, type IconName } from './kit/Icon';
import { Act, Kv, Sheet, SIGN, State, type Ctx } from './parts';
import { useCopy } from './store.ts';
import { named, plain } from './words.ts';

const CHAIN: Record<ChainView['kind'], IconName> = { site: 'globe', plain: 'doc', middle: 'doc', root: 'shield' };
const MIDDLE = {
  site: 'find.middleSite',
  file: 'find.middleFile',
  yakor: 'find.middleMac',
  mac: 'find.middleMac',
  net: 'find.middleNet',
} as const;
const what = (c: ChainView): string => {
  if (c.kind === 'middle') return t(MIDDLE[c.from]);
  return t(c.kind === 'site' ? 'find.site' : c.kind === 'plain' ? 'find.plain' : 'find.root');
};

/** Сверху вниз: от того, с чего начали, к корню. `need` — чего не хватает. */
function Chain({ list, need }: { list: ChainView[]; need?: Label }) {
  const row = (icon: IconName, name: Label, meta: string, miss = false) => (
    <li key={`${tell(name)} ${meta}`} className={miss ? 'is-miss' : undefined}>
      <span className="yk-dot">
        <Icon name={icon} />
      </span>
      <div className="yk-cell">
        <div className="yk-name">{tell(name)}</div>
        <div className="yk-meta">{meta}</div>
      </div>
    </li>
  );
  return (
    <ol className="yk-chain">
      {list.map((c) => row(CHAIN[c.kind], c.name, what(c)))}
      {need && row('shield', need, t('find.miss'), true)}
    </ol>
  );
}

/** Письмо, которое человек отправит сам. */
export const Letter = ({ body }: { body: string }) => (
  <div className="yk-letter">
    {body.split('\n\n').map((p) => (
      <p key={p}>{p}</p>
    ))}
  </div>
);

/** Ответы, после которых остаётся поле с адресом. */
const FORM = new Set<Found['is']>(['silent', 'wrong', 'off']);

/**
 * Ищет корневой сертификат по адресу сайта или по файлу от него. Ничего не ставит: найденный корень уходит на обычную
 * сверку. Скачивает только то, что человек увидел и разрешил.
 */
export function FindDialog({
  url: first,
  found,
  x,
  settle,
  close,
}: {
  url?: string | undefined;
  found?: Found | undefined;
  x: Ctx;
  /** Поиск кончился тем, что показывает другое окно. */
  settle: (f: Found) => void;
  close: () => void;
}) {
  const [url, setUrl] = useState(first ?? '');
  const [f, setF] = useState<Found | null>(found ?? null);
  const [busy, setBusy] = useState(false);
  /** Письмо попросили, не скачивая: адреса остаются, к ним можно вернуться. */
  const [letter, setLetter] = useState(false);
  const turn = useRef(0);
  const [done, copy] = useCopy();
  const text = url.trim();

  const wait = useCallback(
    async (ask: Promise<Found>) => {
      const mine = ++turn.current;
      setBusy(true);
      const r = await ask.catch((): Found => ({ is: 'off' }));
      if (mine !== turn.current) return;
      setBusy(false);
      if (r.is === 'root' || r.is === 'unfit' || r.is === 'no') settle(r);
      else setF(r);
    },
    [settle],
  );
  const search = useCallback((at: string) => void wait(window.yakor.ask('find', { url: at })), [wait]);
  const load = (id: string) => void wait(window.yakor.ask('findLoad', { id }));
  // С адресом из настроек ищем сразу: человек уже нажал «Найти корневой».
  useEffect(() => {
    if (first) search(first);
    return () => void turn.current++;
  }, [first, search]);
  const stop = () => {
    turn.current++;
    void window.yakor.ask('cancelFind', null).catch(() => {});
  };
  const leave = () => {
    stop();
    if (busy && form) return setBusy(false);
    close();
  };
  const form = !f || FORM.has(f.is);
  const grow = <span className="grow" />;
  const shut = (
    <Act big icon={null} onClick={leave}>
      {t(busy ? 'ask.stop' : form || f.is === 'ask' ? 'add.cancel' : 'ui.close')}
    </Act>
  );
  const pick = (
    <span className="yk-pull">
      <Act variant="ghost" big icon={SIGN.file} dis={busy} onClick={x.addFile}>
        {t('home.pick')}
      </Act>
    </span>
  );

  if (form) {
    const silent = f?.is === 'silent';
    const go = () => (text && !busy ? search(text) : undefined);
    return (
      <Sheet
        key="form"
        title={t('find.title')}
        lead={t('find.lead')}
        onClose={leave}
        onEnter={go}
        foot={
          <>
            {pick}
            {grow}
            {shut}
            <Act variant="primary" big icon={silent ? SIGN.check : SIGN.search} dis={!text} busy={busy} onClick={go}>
              {t(silent ? 'ui.retry' : 'find.go')}
            </Act>
          </>
        }
      >
        <label className="hx-field">
          <span className="hx-field-label">{t('find.field')}</span>
          <TextInput
            data-in="find"
            maxLength={2000}
            placeholder="https://"
            value={url}
            readOnly={busy}
            invalid={f?.is === 'wrong'}
            onChange={(e) => {
              setUrl(e.target.value);
              setF(null);
            }}
          />
        </label>
        <div className="yk-find-says" aria-live="polite">
          {busy ? (
            <State kind="busy">{t('find.busy')}</State>
          ) : silent ? (
            <>
              <State kind="attn">{t('find.silent')}</State>
              <p>{t('repo.offlineHelp')}</p>
            </>
          ) : f?.is === 'wrong' ? (
            <StatusLine tone="error">{t('no.site')}</StatusLine>
          ) : f?.is === 'off' ? (
            <State kind="attn">{t('find.off')}</State>
          ) : (
            <p>{t('find.fileToo')}</p>
          )}
        </div>
      </Sheet>
    );
  }

  // Согласие на скачивание: адреса целиком, ровно те, по которым пойдёт запрос.
  if (f.is === 'ask' && !letter)
    return (
      <Sheet
        key={f.id}
        title={t('find.next')}
        lead={t('find.nextLead', { cert: f.chain.at(-1)!.name })}
        onClose={leave}
        note={busy ? <State kind="busy">{t('find.loading')}</State> : <p className="hx-field-note">{t('find.note')}</p>}
        foot={
          <>
            <span className="yk-pull">
              <Act variant="ghost" big icon={SIGN.write} dis={busy} onClick={() => setLetter(true)}>
                {t('find.write')}
              </Act>
            </span>
            {grow}
            {shut}
            <Act variant="primary" big icon={SIGN.load} busy={busy} onClick={() => load(f.id)}>
              {t('set.download')}
            </Act>
          </>
        }
      >
        <Chain list={f.chain} need={f.need} />
        <div className="yk-line">
          <Kv
            rows={[
              [t('find.from'), <code key="first">{f.urls[0]}</code>],
              f.urls.length > 1 && [
                t('find.spare'),
                f.urls.slice(1).map((u) => (
                  <code key={u} className="yk-spare">
                    {u}
                  </code>
                )),
              ],
            ]}
          />
        </div>
      </Sheet>
    );
  if (f.is === 'ask' || f.is === 'letter') {
    const why = f.is === 'ask' ? 'ask' : f.why;
    const id = f.is === 'letter' ? f.id : undefined;
    const body = t('find.letter', { site: named(f.whose), cert: plain(tell(f.need)) });
    const host = f.is === 'letter' ? (f.host ?? '') : '';
    return (
      <Sheet
        key="letter"
        title={t('find.letterTitle')}
        lead={
          why === 'none'
            ? t('find.why.none', { cert: f.need })
            : why === 'ask'
              ? t('find.why.ask')
              : t(`find.why.${why}`, { host })
        }
        onClose={leave}
        note={<p className="hx-field-note">{t('find.noSupport')}</p>}
        foot={
          <>
            {f.is === 'ask' ? (
              <span className="yk-pull">
                <Act variant="ghost" big icon={SIGN.back} onClick={() => setLetter(false)}>
                  {t('find.back')}
                </Act>
              </span>
            ) : id ? (
              <span className="yk-pull">
                <Act variant="ghost" big icon={SIGN.check} busy={busy} onClick={() => load(id)}>
                  {t('ui.retry')}
                </Act>
              </span>
            ) : (
              pick
            )}
            {grow}
            {shut}
            <Act variant="primary" big icon={done ? SIGN.keep : SIGN.copy} onClick={() => copy('letter', body)}>
              {t(done ? 'ui.copied' : 'find.copy')}
            </Act>
          </>
        }
      >
        <Letter body={body} />
      </Sheet>
    );
  }

  const site = 'whose' in f ? named(f.whose) : '';
  return (
    <Sheet
      key={f.is}
      title={f.is === 'public' ? t('find.public') : f.is === 'have' ? t('find.have', { cert: f.name }) : t('find.self')}
      lead={t(f.is === 'public' ? 'find.publicLead' : f.is === 'have' ? 'find.haveLead' : 'find.selfLead', { site })}
      onClose={leave}
      foot={
        <>
          {grow}
          {shut}
          <Act
            variant="primary"
            big
            icon={SIGN.site}
            onClick={() => {
              setUrl('');
              setF(null);
            }}
          >
            {t('find.other')}
          </Act>
        </>
      }
    >
      {f.is === 'public' && <Chain list={f.chain} />}
    </Sheet>
  );
}
