import { MINI_INFO, type CatchDrop, type GameState } from '@astra/shared';
import { send } from './net';
import type { TimedFx } from './net';
import { Gf, GF_BILL, GF_ICON } from './Gf';
import { CatchRunners } from './scene/CatchRunners';

const NAMES: Record<string, string> = { catch: '接錢大作戰', whack: '打老闆地鼠', rps: '老闆猜拳', clicker: '狂點加班' };
export function MiniView({ state, result, hostOk }: { state: GameState; result?: TimedFx; hostOk: boolean }) {
  const m = state.minigame!; const d = m.data;
  const nm = (id: string) => state.players[id]?.name ?? id;
  if (m.started === false) {
    // rules card: nothing runs until the host presses start
    const info = MINI_INFO[m.kind];
    return (
      <div className="overlay mini">
        <div className="rules">
          <div className="mut">🎮 小遊戲</div>
          <h1>{info.name}</h1>
          <div className="who">參賽:{m.participants.map(nm).join('、')}<span className="mut">({info.who})</span></div>
          <p>{info.how}</p>
          <div className="reward">🏆 {info.reward}</div>
          {hostOk ? <button className="startbtn" onClick={() => send('host:miniStart')}>開始小遊戲 ▶</button>
            : <div className="mut">等待主持人按下開始…</div>}
        </div>
      </div>
    );
  }
  if (result) {
    const pay = result.payouts as Record<string, number>;
    const scores = (result.scores ?? {}) as Record<string, number>;
    const grades = (result.grades ?? {}) as Record<string, string | null>;
    const ids = m.kind === 'rps' ? Object.keys(pay) : m.participants;
    return (
      <div className="overlay mini"><h1>{NAMES[m.kind]} 結算</h1>
        {ids.map(id => (
          <div key={id} className="line big">
            <span>{nm(id)}</span>
            {m.kind !== 'rps' && <span className="mut">{scores[id] ?? 0} 分</span>}
            {grades[id] && <span className={'grade g' + grades[id]}>{grades[id]}</span>}
            <b className={(pay[id] ?? 0) < 0 ? 'neg' : 'pos'}>{pay[id] ? <Gf v={pay[id]} sign /> : '—'}</b>
          </div>))}
        {ids.length === 0 && <div className="mut">沒有人得到獎金</div>}
      </div>
    );
  }
  if (m.elapsed < 0) return <div className="overlay mini"><h1>{NAMES[m.kind]}</h1><div className="count">{Math.ceil(-m.elapsed)}</div><div className="mut">參賽:{m.participants.map(nm).join('、')}</div></div>;
  const left = Math.max(0, Math.ceil(m.duration - m.elapsed));
  return (
    <div className="overlay mini"><h1>{NAMES[m.kind]} <span className="pill">{m.kind === 'rps' ? '' : left + 's'}</span></h1>
      {m.kind === 'catch' && <div className="field">
        <div className="catch-clock" style={{ width: `${100 * left / m.duration}%`, background: left <= 5 ? 'var(--red)' : 'var(--acc)' }} />
        <div className="catch-drops">
          {(d.coins as CatchDrop[]).filter(c => !c.done && m.elapsed >= c.t0).map(c =>
            <div key={c.id} className="coin" style={{ left: `${c.x * 100}%`, top: `${100 * (m.elapsed - c.t0) / c.fall}%` }}>
              {c.bomb ? '💣' : c.bill ? <img className="bill" src={GF_BILL} alt="GF 鈔票" /> : <img src={GF_ICON} alt="GF" />}
            </div>)}
        </div>
        <CatchRunners state={state} />
      </div>}
      {m.kind === 'whack' && <div><div className="holes">{Array.from({ length: 9 }, (_, i) => {
        const up = d.moles.find((mo: any) => mo.cell === i && !mo.hit && m.elapsed >= mo.t0 && m.elapsed < mo.t0 + mo.dur);
        return <div key={i} className="hole">{up ? '👔' : ''}</div>; })}</div><div className="count">{d.hits} 打中</div></div>}
      {m.kind === 'clicker' && <div className="count">{d.counts[m.rollerId] ?? 0}<div className="mut">{nm(m.rollerId)} 狂點中!</div></div>}
      {m.kind === 'rps' && <div><div className="count">{nm(m.rollerId)} {d.wins.roller} : {d.wins.boss} Gary</div>
        <div className="mut">賭注 <Gf v={d.stake} /> · {d.choices.roller ? '擲骰者已出拳' : '等擲骰者…'} / {d.choices.boss ? 'Gary 已出拳' : '等 Gary…'}</div>
        <div>{d.history.map((h: any, i: number) => <span key={i} className="chip">{{ rock: '✊', paper: '✋', scissors: '✌️' }[h.roller as string]} vs {{ rock: '✊', paper: '✋', scissors: '✌️' }[h.boss as string]}</span>)}</div></div>}
    </div>
  );
}
