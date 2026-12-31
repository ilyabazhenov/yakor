import { useEffect, useId, useState, type ReactNode } from 'react';
import type { UpdateView } from '../../shared/bridge.ts';
import type { Settings, SiteView, Snapshot } from '../../shared/model.ts';
import { Switch } from '../kit/Choice';
import { StatusLine, TextInput } from '../kit/Field';
import { Icon } from '../kit/Icon';
import { Act, Bar100, Ok, Page, State, type Ctx } from '../parts';
import { ago, dayWord, yes } from '../words.ts';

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
function Toggle({ s, x, id, title, text }: { s: Snapshot; x: Ctx; id: keyof Settings; title: string; text: string }) {
  return (
    <Row title={title} text={text}>
      <Switch checked={s.settings[id]} aria-label={title} onChange={(v) => void x.send('settings', { [id]: v })} />
    </Row>
  );
}

function Update({ s, u }: { s: Snapshot; u: UpdateView }) {
  const working = !!s.busy && s.busy.what !== 'check';
  const act = window.yakor.update;
  const check = (label: string) => <Act onClick={() => void act('check')}>{label}</Act>;
  switch (u.phase) {
    case 'off':
      return (
        <Row
          live
          title="Эта сборка не обновляется"
          text="Обновления приходят только в приложение со страницы выпусков"
        />
      );
    case 'checking':
      return (
        <Row live title="Проверяю обновления" text="Это займёт несколько секунд">
          <Act busy>Проверяю</Act>
        </Row>
      );
    case 'found':
      return (
        <Row live title={`Вышла версия ${u.next}`} text="Yakor скачает её, когда вы разрешите">
          <Act onClick={() => void act('load')}>Скачать</Act>
        </Row>
      );
    case 'loading':
      return (
        <Row
          live
          title={
            u.percent === 100 ? `Проверяю подпись версии ${u.next}` : `Скачиваю версию ${u.next}, ${u.percent ?? 0}%`
          }
          text="Можно продолжать работу"
          more={<Bar100 value={u.percent ?? 0} label="Скачивание" />}
        />
      );
    case 'ready': {
      const text = working
        ? 'Перезапуск будет доступен, когда закончится изменение'
        : `Подпись проверена${u.released ? `, выпущена ${dayWord(u.released)}` : ''}. Установится при выходе или сейчас`;
      const news = u.notes?.length ? (
        <ul className="yk-news">
          {u.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      ) : null;
      return (
        <Row live title={`Версия ${u.next} готова`} text={text} more={news}>
          <Act variant="primary" dis={working} onClick={() => void act('restart')}>
            Перезапустить
          </Act>
        </Row>
      );
    }
    case 'offline':
      return (
        <Row live title="Нет связи с GitHub" text="Yakor работает дальше и проверит ещё раз через час">
          {check('Повторить')}
        </Row>
      );
    case 'failed':
      return (
        <Row live title="Обновиться не удалось" text="Yakor работает дальше и попробует ещё раз через час">
          <Act variant="ghost" onClick={() => void act('page')}>
            Страница выпусков
          </Act>
          {check('Повторить')}
        </Row>
      );
    case 'place':
      return (
        <Row
          live
          title="Перенесите Yakor в «Программы»"
          text="Оттуда, где он лежит сейчас, macOS не даёт его обновить. Закройте Yakor, перенесите и откройте снова"
        />
      );
    case 'forged':
      return (
        <Row
          live
          bad
          title="Обновление не установлено: подпись не сошлась"
          text={`Работает прежняя версия ${u.version}. Не скачивайте новую вручную`}
        >
          {check('Повторить')}
        </Row>
      );
    default:
      return (
        <Row live title="Последняя версия" text={u.checkedAt ? `Проверено ${ago(u.checkedAt)}` : 'Ещё не проверял'}>
          {check('Проверить')}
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
    if (r.root === 'wait') return 'Узнаю, чем подтверждён сайт';
    if (r.root === 'none') return 'Возможно, нужен VPN';
    if (r.root === 'public') return 'Сайт подтверждён публичным сертификатом, а не сертификатом компании';
    if (r.root === 'unknown' || !r.name) return 'Подтверждён сертификатом, которого нет в ваших источниках';
    return on(r) ? `Проверяет ${r.name}` : `Подтверждён ${r.name}, а он не установлен`;
  };
  const says = (r: SiteView) => {
    if (r.root === 'wait') return <State kind="busy">Проверяю</State>;
    if (r.root === 'none') return <State kind="attn">Не отвечает</State>;
    if (r.root === 'public' || r.root === 'unknown') return <State kind="attn">Не подойдёт</State>;
    return on(r) ? <Ok text="Проверяется" /> : <State kind="attn">Не проверен</State>;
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
      ? `Без адреса: ${bare.join(', ')}. Yakor проверит только, что они на месте`
      : bare.length
        ? 'Без адресов Yakor проверит только, что сертификаты на месте'
        : have.length
          ? 'Каждый сертификат проверяется настоящим подключением'
          : 'Yakor сам определит, какой сертификат проверяет сайт';
  return (
    <section>
      <h3>Проверка подключением</h3>
      <p className="yk-net yk-sites-lead">
        Инструменты откроют эти внутренние сайты. Один сайт проверяет один сертификат.
      </p>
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
                label="Убрать адрес"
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
          aria-label="Адрес внутреннего сайта"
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
          Добавить
        </Act>
      </div>
      <div className="yk-sites-note" aria-live="polite">
        {bad ? (
          <StatusLine tone="error">Нужен адрес сайта, который начинается с https://</StatusLine>
        ) : (
          <p className="hx-field-note">{note}</p>
        )}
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
    <Page title="Настройки">
      <section>
        <h3>Обновления</h3>
        <div className="yk-list">
          {u && <Update s={s} u={u} />}
          <Toggle
            s={s}
            x={x}
            id="autoUpdate"
            title="Обновлять автоматически"
            text={
              s.settings.autoUpdate ? 'Скачивать в фоне и ставить при выходе' : 'Yakor только скажет о новой версии'
            }
          />
        </div>
        {u && <p className="hx-field-note yk-under-list">Сейчас установлена версия {u.version}</p>}
      </section>
      <section>
        <h3>В фоне</h3>
        <div className="yk-list">
          <Toggle
            s={s}
            x={x}
            id="login"
            title="Запускать при входе"
            text="Без этого IDE и другие программы из Dock не увидят сертификаты"
          />
          <Toggle s={s} x={x} id="hourly" title="Проверять раз в час" text="Репозитории и инструменты" />
          <Toggle
            s={s}
            x={x}
            id="notify"
            title="Уведомлять"
            text="О новых сертификатах, поломках и скором окончании срока"
          />
        </div>
      </section>
      <Sites s={s} x={x} />
      <section>
        <h3>Что уходит в сеть</h3>
        <p className="yk-net">
          Сам Yakor обращается только к вашим репозиториям, к сайтам для проверки и к GitHub за обновлениями.
          Сертификаты, ключи, имена и статистику он никуда не отправляет.
        </p>
      </section>
      <section aria-labelledby={id}>
        <h3 id={id}>Удаление</h3>
        <div className="yk-list">
          <Row
            title="Убрать всё, что сделал Yakor"
            text={`Сертификаты и настройки инструментов. ${none ? 'Пока убирать нечего' : 'Сделайте это до удаления приложения, иначе Mac продолжит им доверять'}`}
          >
            <Act variant="danger" dis={none || !!s.busy} onClick={() => void x.send('wipe', null)}>
              Убрать всё
            </Act>
          </Row>
        </div>
      </section>
    </Page>
  );
}
