import { useEffect, useRef, useState } from 'react';
import { cleanFp } from '../core/text.ts';
import type { CertView, Outcome, Preview, Snapshot, Wrong } from '../shared/model.ts';
import { t, tell } from '../i18n/index.ts';
import { say } from '../i18n/say.ts';
import { StatusLine, TextInput } from './kit/Field';
import { Icon } from './kit/Icon';
import { Act, Hex, Kv, Quiet, Rich, Sheet, State, TOOL_ICON, type Ctx } from './parts';
import { day, left, origin, problem, unfit, when } from './words.ts';

/** Согласие: установить можно, только когда введённый отпечаток совпал. Последнее слово у движка, он сверяет сам. */
export function CertDialog({
  s,
  c,
  x,
  close,
  hold,
}: {
  s: Snapshot;
  c: CertView;
  x: Ctx;
  close: () => void;
  /** Идёт установка: окно остаётся, что бы ни случилось вокруг. */
  hold: (on: boolean) => void;
}) {
  const [typed, setTyped] = useState('');
  const [where, setWhere] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Extract<Outcome, { ok: false }> | null>(null);
  const got = cleanFp(typed);
  const full = got.length === 64;
  const same = got === c.fp;
  const part = !!got && c.fp.startsWith(got) && !full;
  const junk = !!typed.trim() && !got;
  const bad = junk || (!!got && !same && !part);
  const theirs = got.match(/.{1,4}/g) ?? [];
  const into = s.tools.filter(
    ({ trouble: no }) => !no || !['own', 'admin', 'sealed'].includes(no.kind) || (no.kind === 'own' && no.command),
  );
  const n = into.length - 1;

  /** Связка ключей уже поменялась: отменить можно только обычной отменой, после конца. */
  const late = busy && c.decision === 'yes';
  const leave = () => (late ? undefined : busy ? void x.send('cancelInstall', null, true) : close());
  const install = async () => {
    if (!same || busy) return;
    setBusy(true);
    hold(true);
    setError(null);
    const r = await x.send('approve', { fp: c.fp, typed }, true);
    setBusy(false);
    hold(false);
    if (!r.ok) return setError(r);
    x.say({ text: r.text ?? '', ok: true, event: r.event, word: 'undo' });
    close();
  };
  const decline = async () => {
    close();
    if (c.decision === 'wait') await x.send('decline', { fp: c.fp });
  };
  const note = error ? (
    <StatusLine tone={error.code === 'cancelled' ? 'attn' : 'error'}>{tell(error.text)}</StatusLine>
  ) : same ? (
    <StatusLine tone="ok">{t('ask.same')}</StatusLine>
  ) : junk ? (
    <StatusLine tone="error">{t('ask.junk')}</StatusLine>
  ) : bad ? (
    <StatusLine tone="error">{t('ask.diff')}</StatusLine>
  ) : (
    <p className="hx-field-note">{part ? t('ask.part', { n: got.length }) : t('ask.must')}</p>
  );
  return (
    <Sheet
      title={t('ask.title', { cert: c.name })}
      lead={t('ask.lead')}
      note={note}
      onClose={leave}
      onEnter={() => void install()}
      foot={
        <>
          {busy ? (
            <span className="yk-quiet grow">{late ? t('ask.setting') : t('ui.confirm')}</span>
          ) : (
            <>
              <span className="yk-pull">
                <Act variant="ghost" big onClick={() => void decline()}>
                  {t('ask.no')}
                </Act>
              </span>
              <span className="grow" />
            </>
          )}
          <Act big dis={late} onClick={leave}>
            {busy ? t('ask.stop') : t('ask.later')}
          </Act>
          <Act variant="primary" big dis={!same} busy={busy} onClick={() => void install()}>
            {t('ask.yes')}
          </Act>
        </>
      }
    >
      <Kv
        rows={[
          [t('ui.from'), c.goneAt ? <span className="yk-state is-attn">{t('ask.gone')}</span> : origin(c.via)],
          c.commit?.author && [t('ask.author'), t('ui.pair', { a: c.commit.author, b: when(c.commit.date) })],
          [
            t('ask.valid'),
            c.soon
              ? t('ask.tillSoon', { date: day(c.to), time: left(c.daysLeft) })
              : t('ask.till', { date: day(c.to) }),
          ],
          c.limited && [t('ui.limit'), t('ui.limitText')],
          [
            t('ask.into'),
            <span className="yk-into" key="i">
              <span>{n > 0 ? t('ask.intoTools', { n }) : t('ask.intoKeychain')}</span>
              <Act variant="ghost" aria-expanded={where} onClick={() => setWhere(!where)}>
                {where ? t('ask.hide') : t('ask.show')}
              </Act>
            </span>,
          ],
        ]}
      />
      {where && (
        <ul className="yk-files">
          {into.map((x) => (
            <li key={x.id}>
              <Icon name={TOOL_ICON[x.kind]} />
              <span>{tell(x.name)}</span>
              <span className="yk-quiet">{x.file ? <Rich>{tell(x.file)}</Rich> : t('ask.newEntry')}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="yk-fp">
        <h3>{t('ui.fingerprint')}</h3>
        {full ? (
          <Hex fp={c.fp} mark={(g, i) => (theirs[i] === g ? (same ? 'is-same' : '') : 'is-diff')} />
        ) : (
          <p className="yk-veil">{t('ask.veil')}</p>
        )}
      </div>
      <label className="hx-field">
        <span className="hx-field-label">{t('ask.field')}</span>
        <TextInput
          className="yk-mono"
          data-in="fp"
          readOnly={busy}
          maxLength={400}
          value={typed}
          invalid={bad}
          placeholder={t('ask.paste')}
          onChange={(e) => {
            setTyped(e.target.value);
            setError(null);
          }}
        />
      </label>
    </Sheet>
  );
}

/** Выбранный файл не подошёл: что в нём лежит, что нужно и где это взять. */
export function WrongDialog({ w, x, close }: { w: Wrong; x: Ctx; close: () => void }) {
  const damaged = w.kind === 'damaged';
  const lead =
    w.kind === 'site'
      ? t('wrong.site', { site: w.site ?? '' })
      : w.kind === 'expired'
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
          <Act big onClick={close}>
            {t('ui.close')}
          </Act>
          <Act variant="primary" big onClick={x.addFile}>
            {t('wrong.other')}
          </Act>
        </>
      }
    >
      {['site', 'plain', 'middle'].includes(w.kind) && <p className="yk-help">{t('wrong.where')}</p>}
      {!damaged && (
        <Kv rows={[w.kind !== 'site' && !!w.name && [t('wrong.name'), w.name], !!w.by && [t('wrong.by'), w.by]]} />
      )}
    </Sheet>
  );
}

export function AddDialog({ x, close }: { x: Ctx; close: () => void }) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<Preview | 'empty' | 'checking'>('empty');
  const turn = useRef(0);
  const text = url.trim();
  useEffect(() => {
    const mine = ++turn.current;
    if (!text) return setR('empty');
    setR('checking');
    const timer = setTimeout(() => {
      window.yakor.ask('preview', { url: text }).then(
        (p) => mine === turn.current && setR(p),
        () => mine === turn.current && setR({ ok: false, problem: 'failed', certs: [], secrets: [], refused: [] }),
      );
    }, 600);
    return () => clearTimeout(timer);
  }, [text]);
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
  const names = (l: string[]) =>
    l.length > 3 ? say('log.more', { list: l.slice(0, 3), n: l.length - 3 }) : say('log.list', { list: l });
  return (
    <Sheet
      title={t('ui.connect')}
      lead={t('add.lead')}
      onClose={close}
      onEnter={() => void connect()}
      foot={
        <>
          <span className="yk-quiet grow">{good ? t('add.each') : ''}</span>
          <Act big onClick={close}>
            {t('add.cancel')}
          </Act>
          <Act variant="primary" big dis={!good} busy={busy} onClick={() => void connect()}>
            {t('ui.connectShort')}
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
      {got && got.refused.length > 0 && (
        <p className="hx-field-note">
          {t('add.unfit', { files: unfit(got.refused.slice(0, 3), got.refused.length - 3) })}
        </p>
      )}
    </Sheet>
  );
}
