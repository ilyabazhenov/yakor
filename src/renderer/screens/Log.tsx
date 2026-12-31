import type { EventView, Snapshot } from '../../shared/model.ts';
import { t, tell } from '../../i18n/index.ts';
import { Icon, type IconName } from '../kit/Icon';
import { Act, Empty, Page, Quiet, SIGN, type Ctx } from '../parts';
import { clock, dayHead } from '../words.ts';

export function Log({ s, x }: { s: Snapshot; x: Ctx }) {
  const days = new Map<string, EventView[]>();
  for (const e of s.events) {
    const d = dayHead(e.at);
    days.set(d, [...(days.get(d) ?? []), e]);
  }
  return (
    <Page title={t('nav.log')}>
      {[...days].map(([d, list]) => (
        <section key={d}>
          <h2>{d}</h2>
          <div className="yk-log">
            {list.map((e) => (
              <div className="yk-ev" key={e.id}>
                <time dateTime={e.at}>{clock(e.at)}</time>
                <Icon name={e.icon as IconName} />
                <div className="yk-cell">
                  <div className="yk-name" title={tell(e.title)}>
                    {tell(e.title)}
                  </div>
                  <div className="yk-meta" title={tell(e.text)}>
                    {tell(e.text)}
                  </div>
                </div>
                {e.back &&
                  (e.undone ? (
                    <Quiet>{e.back === 'return' ? t('list.returned') : t('list.undone')}</Quiet>
                  ) : (
                    <Act
                      variant="ghost"
                      icon={SIGN.undo}
                      dis={!!s.busy}
                      onClick={() => void x.send('undo', { event: e.id })}
                    >
                      {e.back === 'return' ? t('ui.return') : t('ui.undo')}
                    </Act>
                  ))}
              </div>
            ))}
          </div>
        </section>
      ))}
      {!days.size && <Empty title={t('list.none')} text={t('list.noneText')} />}
    </Page>
  );
}
