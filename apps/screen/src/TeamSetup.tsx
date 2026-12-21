import { useState } from 'react';
import { dealOrder, type GameState } from '@astra/shared';
import { send } from './net';

type Lineup = { id: string; members: string[] }[];

/** Fisher–Yates on a copy; the line-up preview has no seeded rng to keep in step with. */
const shuffle = <T,>(ids: T[]): T[] => {
  const a = [...ids];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

const ERR: Record<string, string> = { 'empty line-up': '至少要有一組有人', 'listed twice': '有人被排了兩次', 'already drawn': '已經分過組了' };

/**
 * Host line-up before the game: pick a team, click people to add them in roll order.
 * Team order (◀ ▶) is the turn order; teams left empty sit out, people left in the pool just watch.
 * The random buttons honour game.drawApart; hand-placed line-ups are left as the host made them.
 */
export function TeamSetup({ state, drawApart }: { state: GameState; drawApart?: Record<string, string[]> }) {
  const staff = Object.values(state.players).filter(p => p.role === 'staff');
  const [lineup, setLineup] = useState<Lineup>(() => state.teams.map(t => ({ id: t.id, members: [] })));
  const [target, setTarget] = useState(state.teams[0].id);
  const [msg, setMsg] = useState('');
  const team = (id: string) => state.teams.find(t => t.id === id)!;
  const placed = new Set(lineup.flatMap(t => t.members));
  const pool = staff.filter(p => !placed.has(p.id));

  const edit = (fn: (l: Lineup) => void) => setLineup(l => { const c = l.map(t => ({ ...t, members: [...t.members] })); fn(c); return c; });
  const add = (pid: string) => edit(l => l.find(t => t.id === target)!.members.push(pid));
  const remove = (tid: string, i: number) => edit(l => l.find(t => t.id === tid)!.members.splice(i, 1));
  const move = (tid: string, i: number, d: number) => edit(l => {
    const m = l.find(t => t.id === tid)!.members; const j = i + d;
    if (j >= 0 && j < m.length) [m[i], m[j]] = [m[j], m[i]];
  });
  const moveTeam = (k: number, d: number) => edit(l => { const j = k + d; if (j >= 0 && j < l.length) [l[k], l[j]] = [l[j], l[k]]; });
  // random: deal the given people round-robin into the teams (keeps the current team order)
  const deal = (ids: string[]) => {
    const a = dealOrder(ids, lineup.length, drawApart, shuffle);
    setLineup(l => l.map((t, k) => ({ id: t.id, members: a.filter((_, i) => i % l.length === k) })));
  };
  const online = staff.filter(p => p.connected).map(p => p.id);
  const confirm = async () => {
    const r = await send('host:setTeams', { teams: lineup });
    setMsg(r.ok ? '' : ERR[r.error!] ?? r.error ?? '失敗');
  };
  const playing = lineup.filter(t => t.members.length);

  return (
    <div className="overlay setup">
      <h1>分組</h1>
      <div className="mut">點一組當目標,再點下面的人依序加入(第 1 位先擲骰、站在棋盤上)。◀ ▶ 調整組別輪流順序;沒人的組這局不玩,沒排進去的人只觀戰。</div>
      <div className="teams">{lineup.map((t, k) => {
        const tm = team(t.id);
        return (
          <div key={t.id} className={'tcol' + (target === t.id ? ' target' : '') + (t.members.length ? '' : ' empty')} style={{ borderColor: tm.color }} onClick={() => setTarget(t.id)}>
            <div className="thead">
              <button className="mini" disabled={k === 0} onClick={e => { e.stopPropagation(); moveTeam(k, -1); }}>◀</button>
              <h2 style={{ color: tm.color }}>{k + 1}. {tm.name}</h2>
              <button className="mini" disabled={k === lineup.length - 1} onClick={e => { e.stopPropagation(); moveTeam(k, 1); }}>▶</button>
            </div>
            {t.members.map((pid, i) => (
              <div key={pid} className="member">
                <span className="seat">{i + 1}</span>
                <span className={'nm' + (state.players[pid].connected ? ' on' : '')}>{state.players[pid].name}</span>
                <button className="mini" disabled={i === 0} onClick={e => { e.stopPropagation(); move(t.id, i, -1); }}>↑</button>
                <button className="mini" disabled={i === t.members.length - 1} onClick={e => { e.stopPropagation(); move(t.id, i, 1); }}>↓</button>
                <button className="mini x" onClick={e => { e.stopPropagation(); remove(t.id, i); }}>✕</button>
              </div>))}
            {!t.members.length && <div className="mut">(這組這局不玩)</div>}
          </div>);
      })}</div>
      <div className="pool">
        <div className="mut">尚未分組({pool.length})· 綠點 = 已上線 · 點名字加入「{team(target).name}」</div>
        <div>{pool.map(p => <button key={p.id} className={'chip' + (p.connected ? ' on' : '')} onClick={() => add(p.id)}>{p.name}</button>)}</div>
      </div>
      <div className="row">
        <button onClick={() => deal(online)} disabled={!online.length}>🎲 在線的人隨機分({online.length})</button>
        <button onClick={() => deal(staff.map(p => p.id))}>🎲 全部 {staff.length} 人隨機分</button>
        <button onClick={() => setLineup(l => l.map(t => ({ id: t.id, members: [] })))}>清空</button>
        <button className="startbtn" disabled={!playing.length} onClick={confirm}>✅ 確定分組({playing.length} 組 · {placed.size} 人)</button>
      </div>
      {msg && <div className="err">{msg}</div>}
      <div className="mut">Gary 是主力,不分組 👔</div>
    </div>
  );
}
