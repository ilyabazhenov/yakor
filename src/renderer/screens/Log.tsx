import type { EventView, Snapshot } from '../../shared/model.ts';
import { Icon, type IconName } from '../kit/Icon';
import { Act, Empty, Page, Quiet, type Ctx } from '../parts';
import { cap, clock, dayWord } from '../words.ts';

export function Log({ s, x }: { s: Snapshot; x: Ctx }) {
  const days = new Map<string, EventView[]>();
  for (const e of s.events) {
    const d = cap(dayWord(e.at));
    days.set(d, [...(days.get(d) ?? []), e]);
  }
  return (
    <Page title="История">
      {[...days].map(([d, list]) => (
        <section key={d}>
          <h3>{d}</h3>
          <div className="yk-log">
            {list.map((e) => (
              <div className="yk-ev" key={e.id}>
                <time dateTime={e.at}>{clock(e.at)}</time>
                <Icon name={e.icon as IconName} />
                <div className="yk-cell">
                  <div className="yk-name" title={e.title}>
                    {e.title}
                  </div>
                  <div className="yk-meta" title={e.text}>
                    {e.text}
                  </div>
                </div>
                {e.back &&
                  (e.undone ? (
                    <Quiet>{e.back === 'return' ? 'Возвращено' : 'Отменено'}</Quiet>
                  ) : (
                    <Act
                      variant="ghost"
                      icon="undo"
                      dis={!!s.busy}
                      onClick={() => void x.send('undo', { event: e.id })}
                    >
                      {e.back === 'return' ? 'Вернуть' : 'Отменить'}
                    </Act>
                  ))}
              </div>
            ))}
          </div>
        </section>
      ))}
      {!days.size && (
        <Empty
          title="Пока пусто"
          text="Здесь появится каждое изменение. Что сделано с сертификатами, можно будет отменить."
        />
      )}
    </Page>
  );
}
