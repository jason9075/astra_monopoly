import { useState } from 'react';
import { MINI_INFO, miniRanks, type CatchDrop, type GameState } from '@astra/shared';
import { send } from './net';
import type { TimedFx } from './net';
import { Gf, GF_BILL, GF_ICON } from './Gf';
import { CatchRunners } from './scene/CatchRunners';

const NAMES: Record<string, string> = { catch: '接錢大作戰', whack: '打老闆地鼠', rps: '老闆猜拳', clicker: '狂點加班', physical: '實體遊戲' };
export function MiniView({ state, result, hostOk }: { state: GameState; result?: TimedFx; hostOk: boolean }) {
  const m = state.minigame!; const d = m.data;
  const nm = (id: string) => state.players[id]?.name ?? id;
  if (m.kind === 'physical') return <Physical state={state} hostOk={hostOk} />;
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
    const ranks = m.kind === 'clicker' ? miniRanks(scores) : {};
    const ids = m.kind === 'rps' ? Object.keys(pay) : m.kind === 'clicker' ? byScore(m.participants, scores) : m.participants;
    return (
      <div className="overlay mini"><h1>{NAMES[m.kind]} 結算</h1>
        {ids.map(id => (
          <div key={id} className="line big">
            <span>{nm(id)}</span>
            {m.kind !== 'rps' && <span className="mut">{scores[id] ?? 0} {m.kind === 'clicker' ? '下' : '分'}</span>}
            {m.kind === 'clicker' && <Place rank={ranks[id]} />}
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
      {m.kind === 'clicker' && <Taps counts={d.counts} ids={m.participants} name={nm} />}
      {m.kind === 'rps' && <div><div className="count">{nm(m.rollerId)} {d.wins.roller} : {d.wins.boss} Gary</div>
        <div className="mut">賭注 <Gf v={d.stake} /> · {d.choices.roller ? '擲骰者已出拳' : '等擲骰者…'} / {d.choices.boss ? 'Gary 已出拳' : '等 Gary…'}</div>
        <div>{d.history.map((h: any, i: number) => <span key={i} className="chip">{{ rock: '✊', paper: '✋', scissors: '✌️' }[h.roller as string]} vs {{ rock: '✊', paper: '✋', scissors: '✌️' }[h.boss as string]}</span>)}</div></div>}
    </div>
  );
}

const byScore = (ids: string[], scores: Record<string, number>) => [...ids].sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0));
const Place = ({ rank }: { rank?: number }) => rank ? <span className={'grade g' + ('SAB'[rank - 1] ?? 'C')}>{rank}</span> : <span />;

/** Live tap race: rows stay put (re-sorting every tap is unreadable), the place badge and bar move. */
function Taps({ counts, ids, name }: { counts: Record<string, number>; ids: string[]; name: (id: string) => string }) {
  const ranks = miniRanks(counts), top = Math.max(1, ...Object.values(counts));
  return (
    <div className="taps">{ids.map(id => (
      <div key={id} className="tap">
        <Place rank={ranks[id]} /><span className="nm">{name(id)}</span>
        <div className="bar"><i style={{ width: `${100 * (counts[id] ?? 0) / top}%` }} /></div><b>{counts[id] ?? 0}</b>
      </div>))}</div>
  );
}

/** Played for real in the room: the team's members compete, the host picks what each one won, then pays it out. */
function Physical({ state, hostOk }: { state: GameState; hostOk: boolean }) {
  const { participants, teamId, data } = state.minigame!;
  const { tiers, prizes } = data as { tiers: number[]; prizes: Record<string, number> | null };
  const [pick, setPick] = useState<Record<string, number>>({});
  const [msg, setMsg] = useState('');
  const team = state.teams.find(t => t.id === teamId)!;
  const ready = Object.keys(pick).length > 0; // anyone not picked gets 0
  const award = async () => { const r = await send('host:miniAward', { prizes: pick }); setMsg(r.ok ? '' : r.error ?? '失敗'); };
  return (
    <div className="overlay mini">
      <div className="rules physical">
        <h1>{NAMES.physical}{prizes && ' 結算'}</h1>
        <div className="who" style={{ color: team.color }}>{team.name}</div>
        <div className="plist">{participants.map(id => (
          <div key={id} className="prow">
            <b>{state.players[id]?.name ?? id}</b>
            {prizes ? <span className="won"><Gf v={prizes[id]} /></span>
              : hostOk ? <span className="picks">{[...tiers, 0].map((v, i) => {
                const on = (pick[id] ?? 0) === v;
                return <button key={i} className={on ? 'on' : ''} aria-pressed={on} onClick={() => setPick(p => ({ ...p, [id]: v }))}><Gf v={v} /></button>; })}</span>
              : <span className="won">—</span>}
          </div>))}</div>
        {!prizes && (hostOk ? <button className="startbtn" disabled={!ready} onClick={award}>{ready ? '發獎金 ▶' : '請選誰拿到多少'}</button>
          : <div className="mut">等待主持人公布結果…</div>)}
        {msg && <div className="err">{msg}</div>}
      </div>
    </div>
  );
}
