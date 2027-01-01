import { useEffect, useRef, useState } from 'react';
import type { CertView, Outcome, Preview, Snapshot, Wrong } from '../shared/model.ts';
import { t, tell } from '../i18n/index.ts';
import { say, type Label } from '../i18n/say.ts';
import { StatusLine, TextInput } from './kit/Field';
import { Icon } from './kit/Icon';
import { Act, Hex, Kv, Quiet, Rich, Sheet, SIGN, State, type Ctx } from './parts';
import { Letter } from './find';
import { useCopy } from './store.ts';
import { verdict } from './verdict.ts';
import { day, left, origin, onlyFp, plea, problem, unfit, when } from './words.ts';

/** Чего опасаться и где брать отпечаток, зависит от того, откуда сертификат. */
const ALARM = { repo: 'alarm.repo', file: 'alarm.file', chain: 'alarm.chain', found: 'alarm.repo' } as const;
const HELP = { repo: 'ask.help', file: 'ask.helpFile', chain: 'ask.helpChain', found: 'ask.help' } as const;

/** Чем кончилась сверка прошлого сертификата в очереди. */
export interface Prev {
  text: Label;
  ok: boolean;
}

/**
 * Согласие. Что для него нужно, решает движок: `mac` — сверять нечего, `soft` — отпечаток или согласие с
 * предупреждением, `strict` — только отпечаток. Последнее слово тоже у движка, он сверяет сам.
 * Настоящий отпечаток окно не показывает ни целиком, ни частями: списанный отсюда ничего бы не доказал.
 */
export function CertDialog({
  s,
  c,
  x,
  step,
  prev,
  close,
  next,
  jump,
  hold,
}: {
  s: Snapshot;
  c: CertView;
  x: Ctx;
  /** Который по счёту из ждущих. */
  step: { n: number; of: number };
  /** Чем кончилось с прошлым сертификатом. */
  prev: Prev | null;
  close: () => void;
  /** С этим решено: показываем следующий. `false` — следующего нет. */
  next: (done: Prev) => boolean;
  /** Перейти к другому сертификату. Его отпечаток надо ввести заново. */
  jump: (fp: string) => void;
  /** Идёт установка или удаление: окно остаётся, что бы ни случилось вокруг. */
  hold: (on: boolean) => void;
}) {
  const [typed, setTyped] = useState('');
  /** Вернулись из тревоги с тем же введённым: пока человек его не изменит, второй раз не тревожим. */
  const [again, setAgain] = useState(false);
  /** Отпечатка нет: предупреждение или письмо в ИТ-поддержку. */
  const [view, setView] = useState<'bare' | 'letter' | null>(null);
  const [copied, copy] = useCopy();
  const [busy, setBusy] = useState<'install' | 'decline' | null>(null);
  const [error, setError] = useState<Extract<Outcome, { ok: false }> | null>(null);
  const v = verdict(typed, c, s.certs);
  const same = v.is === 'same';
  // Не совпал — движок запоминает это: закрыть окно и поставить без сверки уже нельзя.
  const alarm = v.is === 'alarm' ? v.got : '';
  useEffect(() => {
    if (alarm) void window.yakor.ask('doubt', { fp: c.fp, typed: alarm }).catch(() => {});
  }, [alarm, c.fp]);
  const n = s.tools.filter(
    ({ trouble: no }) => !no || !['own', 'admin', 'sealed'].includes(no.kind) || (no.kind === 'own' && no.command),
  ).length;

  /** Связка ключей уже поменялась: отменить можно только обычной отменой, после конца. */
  const late = busy === 'install' && c.decision === 'yes';
  const leave = () => {
    if (late) return;
    if (busy) void x.send('cancelInstall', null, true);
    else close();
  };
  const act = async (what: 'install' | 'decline', ask: () => Promise<Outcome>) => {
    if (busy) return;
    setBusy(what);
    hold(true);
    setError(null);
    const r = await ask();
    setBusy(null);
    hold(false);
    if (!r.ok) return setError(r);
    const text = r.text ?? '';
    if (!next({ text, ok: what === 'install' })) x.say({ text, ok: true, event: r.event, word: 'undo' });
  };
  const known = c.proof === 'mac';
  const install = () =>
    known
      ? act('install', () => x.send('approveBare', { fp: c.fp, by: 'mac' }, true))
      : same
        ? act('install', () => x.send('approve', { fp: c.fp, typed }, true))
        : undefined;
  const bare = () => void act('install', () => x.send('approveBare', { fp: c.fp, by: 'warned' }, true));
  const decline = () =>
    c.decision === 'no' ? close() : void act('decline', () => x.send('decline', { fp: c.fp }, true));

  const failed = error && (
    <StatusLine tone={error.code === 'cancelled' ? 'attn' : 'error'}>{tell(error.text)}</StatusLine>
  );
  const facts = (
    <Kv
      rows={[
        [t('ui.from'), c.goneAt ? <span className="yk-state is-attn">{t('ask.gone')}</span> : origin(c.via)],
        c.commit?.author && [t('ask.author'), t('ui.pair', { a: c.commit.author, b: when(c.commit.date) })],
        [
          t('ask.valid'),
          c.soon ? t('ask.tillSoon', { date: day(c.to), time: left(c.daysLeft) }) : t('ask.till', { date: day(c.to) }),
        ],
        c.limited && [t('ui.limit'), t('ui.limitText')],
        v.is !== 'alarm' &&
          (known
            ? n > 1 && [t('ask.into'), t('ask.intoOnly', { n: n - 1 })]
            : [t('ask.into'), n > 1 ? t('ask.intoTools', { n: n - 1 }) : t('ask.intoKeychain')]),
      ]}
    />
  );
  // Отказ спрашивает пароль, только если сертификат уже успел попасть в связку.
  const human = busy === 'install' || !!s.busy?.human;
  const waiting = (
    <span className="yk-quiet grow">{late || known ? t('ask.setting') : human ? t('ui.confirm') : ''}</span>
  );

  const above = (
    <>
      {prev && (
        <div className={`yk-eyebrow is-${prev.ok ? 'ok' : 'off'}`} role="status">
          <Icon name={prev.ok ? 'check' : 'x'} />
          {tell(prev.text)}
        </div>
      )}
      {step.of > 1 && <div className="yk-step">{t('ask.step', step)}</div>}
    </>
  );
  const back = (
    <>
      <span className="yk-pull">
        <Act
          variant="ghost"
          big
          icon={SIGN.back}
          onClick={() => {
            setView(null);
            setError(null);
          }}
        >
          {t('find.back')}
        </Act>
      </span>
      <span className="grow" />
    </>
  );

  if (view === 'letter')
    return (
      <Sheet
        key="letter"
        title={t('ask.letterTitle')}
        lead={t(onlyFp(c) ? 'ask.letterLeadFp' : 'ask.letterLead')}
        note={<p className="hx-field-note">{t('find.noSupport')}</p>}
        onClose={leave}
        foot={
          <>
            {back}
            <Act big icon={null} onClick={leave}>
              {t('ask.later')}
            </Act>
            <Act variant="primary" big icon={copied ? SIGN.keep : SIGN.copy} onClick={() => copy('letter', plea(c))}>
              {t(copied ? 'ui.copied' : 'find.copy')}
            </Act>
          </>
        }
      >
        <Letter body={plea(c)} />
      </Sheet>
    );
  if (view === 'bare' && (c.proof === 'soft' || busy))
    return (
      <Sheet
        key="bare"
        title={t('ask.bareTitle', { cert: c.name })}
        lead={t('ask.bareLead')}
        note={failed}
        onClose={leave}
        foot={
          <>
            {busy ? waiting : back}
            <Act big icon={null} dis={late} onClick={leave}>
              {busy ? t('ask.stop') : t('ask.later')}
            </Act>
            <Act variant="primary" big icon={SIGN.install} busy={!!busy} onClick={bare}>
              {t('ask.bare')}
            </Act>
          </>
        }
      >
        <p className="yk-do">{t(c.via.how === 'repo' ? 'ask.bareRepo' : 'ask.bareFile')}</p>
        <div className="yk-line">{facts}</div>
      </Sheet>
    );

  if (v.is === 'alarm' && !again)
    return (
      <Sheet
        alarm
        above={
          <div className="yk-eyebrow is-bad">
            <Icon name="alert" />
            {t('alarm.eyebrow')}
          </div>
        }
        title={t('ask.diff')}
        lead={t(v.twin ? 'alarm.twin' : ALARM[c.via.how], { cert: c.name })}
        note={failed}
        onClose={leave}
        foot={
          <>
            {busy ? (
              waiting
            ) : (
              <>
                <span className="yk-pull">
                  <Act variant="ghost" big icon={null} onClick={close}>
                    {t('ask.later')}
                  </Act>
                </span>
                <span className="grow" />
              </>
            )}
            <Act big icon={busy ? null : SIGN.edit} onClick={busy ? leave : () => setAgain(true)}>
              {busy ? t('ask.stop') : t('alarm.again')}
            </Act>
            <Act variant="primary" big icon={SIGN.refuse} busy={!!busy} onClick={decline}>
              {t('ask.no')}
            </Act>
          </>
        }
      >
        <div className="yk-typed">
          <h3>{t('alarm.typed')}</h3>
          <Hex fp={v.got} />
        </div>
        <p className="yk-do">{t('alarm.do', { cert: c.name })}</p>
        {facts}
      </Sheet>
    );

  const wrong =
    v.is === 'junk' || v.is === 'ours' || v.is === 'sha1'
      ? t(`ask.${v.is}`)
      : v.is === 'long'
        ? t('ask.long', { n: v.n })
        : v.is === 'alarm'
          ? t('ask.diff')
          : '';
  const note =
    failed ??
    (same ? (
      <StatusLine tone="ok">{t('ask.same')}</StatusLine>
    ) : wrong ? (
      <StatusLine tone="error">{wrong}</StatusLine>
    ) : (
      <p className="hx-field-note">
        {v.is === 'part' ? (
          t('ask.part', { n: v.n })
        ) : (
          <>
            {t('ask.none')}{' '}
            <button
              type="button"
              className="yk-link"
              disabled={!!busy}
              onClick={() => setView(c.proof === 'soft' ? 'bare' : 'letter')}
            >
              {t(c.proof === 'soft' ? 'ask.bare' : 'find.write')}
            </button>
          </>
        )}
      </p>
    ));
  return (
    <Sheet
      key={known ? 'mac' : 'ask'}
      above={above}
      title={t(known ? 'ask.titleMac' : 'ask.title', { cert: c.name })}
      lead={t(known ? 'ask.leadMac' : 'ask.lead')}
      note={known ? failed : note}
      onClose={leave}
      // Без отпечатка Enter ничего не ставит: его могли нажать ещё в прошлом окне.
      onEnter={() => (known ? undefined : void install())}
      foot={
        <>
          {busy ? (
            waiting
          ) : (
            <>
              <span className="yk-pull">
                <Act variant="ghost" big icon={SIGN.refuse} onClick={decline}>
                  {t('ask.no')}
                </Act>
              </span>
              <span className="grow" />
            </>
          )}
          <Act big icon={null} dis={late} onClick={leave}>
            {busy ? t('ask.stop') : t('ask.later')}
          </Act>
          <Act
            variant="primary"
            big
            icon={SIGN.install}
            dis={!same && !known}
            busy={busy === 'install'}
            onClick={() => void install()}
          >
            {t('ask.yes')}
          </Act>
        </>
      }
    >
      {!known && (
        <div>
          <label className="hx-field">
            <span className="hx-field-label">{t('ask.field')}</span>
            <TextInput
              className="yk-mono"
              data-in="fp"
              readOnly={!!busy}
              maxLength={400}
              value={typed}
              invalid={!!wrong}
              aria-describedby="fp-help"
              placeholder={t('ask.paste')}
              onChange={(e) => {
                setTyped(e.target.value);
                setAgain(false);
                setError(null);
              }}
            />
          </label>
          <div id="fp-help" aria-live="polite">
            {v.is === 'other' ? (
              <div className="yk-other">
                <span className="grow">
                  {t(
                    v.cert.decision === 'wait'
                      ? 'ask.otherWait'
                      : v.cert.decision === 'yes'
                        ? 'ask.otherYes'
                        : 'ask.otherNo',
                    { cert: v.cert.name },
                  )}
                </span>
                {v.cert.decision === 'wait' && (
                  <Act icon={SIGN.verify} dis={!!busy} onClick={() => jump(v.cert.fp)}>
                    {t('ask.otherGo')}
                  </Act>
                )}
              </div>
            ) : (
              <p className="yk-hint">{t(HELP[c.via.how])}</p>
            )}
          </div>
        </div>
      )}
      <div className={known ? undefined : 'yk-line'}>{facts}</div>
    </Sheet>
  );
}

/** Выбранный файл не подошёл: что в нём лежит, что нужно и где это взять. */
export function WrongDialog({ w, x, close }: { w: Wrong; x: Ctx; close: () => void }) {
  const damaged = w.kind === 'damaged';
  const lead =
    w.kind === 'expired'
      ? t('wrong.expired', { date: day(w.to!) })
      : w.kind === 'early'
        ? t('wrong.early', { date: day(w.from!) })
        : t(`wrong.${w.kind}`);
  return (
    <Sheet
      title={t(damaged ? 'wrong.titleDamaged' : w.kind === 'unsure' ? 'wrong.titleUnsure' : 'wrong.title')}
      lead={lead}
      onClose={close}
      foot={
        <>
          <span className="grow" />
          <Act big icon={null} onClick={close}>
            {t('ui.close')}
          </Act>
          <Act variant="primary" big icon={SIGN.file} onClick={x.addFile}>
            {t('wrong.other')}
          </Act>
        </>
      }
    >
      {!damaged && <Kv rows={[!!w.name && [t('wrong.name'), w.name], !!w.by && [t('wrong.by'), w.by]]} />}
    </Sheet>
  );
}

export function AddDialog({ x, close }: { x: Ctx; close: () => void }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<Preview | 'empty' | 'checking'>('empty');
  const turn = useRef(0);
  /** «Повторить»: адрес тот же, а VPN уже включён. */
  const [again, setAgain] = useState(0);
  const asked = useRef(0);
  const text = url.trim();
  useEffect(() => {
    const mine = ++turn.current;
    if (!text) return setR('empty');
    setR('checking');
    const wait = again === asked.current ? 600 : 0;
    asked.current = again;
    const timer = setTimeout(() => {
      window.yakor.ask('preview', { url: text }).then(
        (p) => mine === turn.current && setR(p),
        () => mine === turn.current && setR({ ok: false, problem: 'failed', certs: [], secrets: [], refused: [] }),
      );
    }, wait);
    return () => clearTimeout(timer);
  }, [text, again]);
  const got = typeof r === 'string' ? null : r;
  const good = got?.ok ? got : null;
  const bad = got && !got.ok ? problem(got.problem ?? 'failed') : null;
  const connect = async () => {
    if (!good || busy) return;
    setBusy(true);
    const a = await x.send('connect', { url: text });
    setBusy(false);
    if (a.ok || a.code === 'same') close();
  };
  // Неверный адрес второй раз не станет верным: его надо исправить.
  const retry = got && !got.ok && got.problem !== 'wrong';
  const main = () => (retry ? setAgain((n) => n + 1) : void connect());
  const names = (l: string[]) =>
    l.length > 3 ? say('log.more', { list: l.slice(0, 3), n: l.length - 3 }) : say('log.list', { list: l });
  return (
    <Sheet
      title={t('ui.connect')}
      lead={t('add.lead')}
      onClose={close}
      onEnter={main}
      foot={
        <>
          <span className="yk-pull">
            <Act variant="ghost" big icon={SIGN.file} onClick={x.addFile}>
              {t('home.pick')}
            </Act>
          </span>
          <span className="grow" />
          <Act big icon={null} onClick={close}>
            {t('add.cancel')}
          </Act>
          <Act
            variant="primary"
            big
            icon={retry ? SIGN.check : SIGN.connect}
            dis={!good && !retry}
            busy={busy}
            onClick={main}
          >
            {t(retry ? 'ui.retry' : 'ui.connectShort')}
          </Act>
        </>
      }
    >
      <label className="hx-field">
        <span className="hx-field-label">{t('add.address')}</span>
        <TextInput
          data-in="addr"
          maxLength={2000}
          value={url}
          invalid={!!bad}
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <div className="yk-under" aria-live="polite">
        {good ? (
          <>
            <span className="yk-state is-ok">
              <Icon name="check" />
              {t('add.found', { n: good.certs.length })}
            </span>
            <span className="yk-quiet">
              {good.folder
                ? t('add.branch', { branch: good.branch ?? '', folder: good.folder })
                : t('add.branchRoot', { branch: good.branch ?? '' })}
            </span>
          </>
        ) : bad ? (
          <State kind={got?.problem === 'host' || got?.problem === 'offline' ? 'attn' : 'bad'}>{bad[0]}</State>
        ) : r === 'checking' ? (
          <State kind="busy">{t('add.checking')}</State>
        ) : (
          <Quiet>{t('add.paste')}</Quiet>
        )}
      </div>
      {bad && (
        <p className="yk-help">
          <Rich>{bad[1]}</Rich>
        </p>
      )}
      {!good && (
        <p className="yk-help">
          {t('find.noRepo')}{' '}
          <button type="button" className="yk-link" onClick={() => x.findRoot()}>
            {t('find.link')}
          </button>
        </p>
      )}
      {got && got.secrets.length > 0 && (
        <StatusLine tone="attn">
          {got.secrets.length > 1
            ? t('add.secrets', { files: names(got.secrets) })
            : t('add.secret', { file: got.secrets[0]! })}
        </StatusLine>
      )}
      {good && (
        <div className="yk-found">
          <ul>
            {good.certs.map((c) => (
              <li key={c.fp}>
                <Icon name="shield" />
                <span className="grow yk-name">{tell(c.name)}</span>
                <span className="yk-quiet">{t('add.till', { date: day(c.to) })}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {good && <p className="hx-field-note">{t('add.each')}</p>}
      {got && got.refused.length > 0 && (
        <p className="hx-field-note">
          {t('add.unfit', { files: unfit(got.refused.slice(0, 3), got.refused.length - 3) })}
        </p>
      )}
    </Sheet>
  );
}
