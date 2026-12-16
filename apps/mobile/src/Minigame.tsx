import { useEffect, useRef } from 'react';
import { MINI_INFO, catchPoints, miniRanks, recentCatches, type MiniState, type GameState, type Player } from '@astra/shared';
import { send } from './socket';
import { Gf } from './Gf';

export function Minigame({ state, player }: { state: GameState; player: Player }) {
  const m = state.minigame!;
  if (m.kind === 'physical') return (
    <div className="card"><div className="mut">🎮 小遊戲</div><h2>{MINI_INFO.physical.name}</h2>
      <div><b>{state.teams.find(t => t.id === m.teamId)?.name}</b> 組內競賽{m.participants.includes(player.id) ? ',你也要上場!' : ''}</div>
      <p style={{ lineHeight: 1.6 }}>{MINI_INFO.physical.how}</p></div>
  );
  const joined = m.participants.includes(player.id);
  if (!joined) return <div className="card"><h2>小遊戲進行中</h2><div className="mut">這回合你不用參加,看主畫面</div></div>;
  const remaining = Math.max(0, Math.ceil(m.duration - Math.max(m.elapsed, 0)));
  if (m.started === false) {
    const info = MINI_INFO[m.kind];
    return (
      <div className="card"><div className="mut">🎮 小遊戲</div><h2>{info.name}</h2>
        <p style={{ lineHeight: 1.6 }}>{info.how}</p>
        <div style={{ fontWeight: 700, color: '#b08a00' }}>🏆 {info.reward}</div>
        <div className="mut" style={{ marginTop: 10 }}>等主持人按開始…</div>
      </div>
    );
  }
  if (m.elapsed < 0) return <div className="card"><h2>準備!</h2><div className="timer">{Math.ceil(-m.elapsed)}</div></div>;
  if (m.finished) return <div className="card"><h2>時間到!</h2></div>;
  return (
    <>
      {m.kind !== 'rps' && <div className="timer">{remaining}s</div>}
      {m.kind === 'catch' && <Catch game={m} playerId={player.id} />}
      {m.kind === 'whack' && <Whack />}
      {m.kind === 'clicker' && <Clicker counts={m.data.counts} playerId={player.id} />}
      {m.kind === 'rps' && <Rps m={m} player={player} />}
    </>
  );
}

function Catch({ game, playerId }: { game: MiniState; playerId: string }) {
  const x = game.data.baskets[playerId];
  const destination = game.data.targets?.[playerId] ?? x;
  const catches = recentCatches(game, playerId);
  const target = useRef<number>();
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const next = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    if (next === target.current) return;
    target.current = next;
    if (timer.current === undefined) {
      timer.current = window.setTimeout(() => {
        timer.current = undefined;
        send('mg:input', { x: target.current });
      }, 50);
    }
  };
  return (
    <div className="card"><h2 className="catch-heading">左右滑動接錢<span>{Math.max(0, game.data.scores[playerId] ?? 0)} 分</span></h2>
      <div className="pad" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
        onPointerMove={e => e.currentTarget.hasPointerCapture(e.pointerId) && move(e)} onPointerUp={move}>
        <div className="catch-target" style={{ left: `${destination * 100}%` }} />
        <div className="basket" style={{ left: `${x * 100}%` }} />
        <div className="catch-feedback">{catches.map(drop =>
          <b key={drop.id} className={drop.bomb ? 'bomb' : ''}>
            {drop.bomb ? '💣 炸彈' : drop.bill ? '鈔票' : '金幣'} {drop.bomb ? '−2' : '+' + catchPoints(drop)}
          </b>)}</div>
      </div>
      <div className="mut" style={{ marginTop: 6 }}>看主畫面的落點，滑動指尖帶籃子去接錢。</div>
    </div>
  );
}

function Whack() {
  return (
    <div className="card"><h2>打老闆地鼠!</h2>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>
        {Array.from({ length: 9 }, (_, i) => <button key={i} className="mole" onPointerDown={() => send('mg:input', { cell: i })}>🕳️</button>)}
      </div>
      <div className="mut" style={{ marginTop: 6 }}>主畫面哪格冒出 Gary 就點哪格</div>
    </div>
  );
}

function Clicker({ counts, playerId }: { counts: Record<string, number>; playerId: string }) {
  const rank = miniRanks(counts)[playerId];
  return (
    <div className="card"><h2>狂點加班!</h2>
      <div className="timer">{counts[playerId] ?? 0}</div>
      <div className="mut" style={{ textAlign: 'center' }}>{rank ? `目前第 ${rank} 名` : '快點下去!'}</div>
      <button className="big" onPointerDown={() => send('mg:input', {})}>加班 💼</button>
    </div>
  );
}

function Rps({ m, player }: { m: GameState['minigame'] & {}; player: Player }) {
  const side = player.id === m.rollerId ? 'roller' : 'boss';
  const d = m.data;
  const chosen = d.choices[side];
  return (
    <div className="card"><h2>老闆猜拳(三戰兩勝)</h2>
      <div className="mut">比數 擲骰者 {d.wins.roller} : {d.wins.boss} Gary · 賭注 <Gf v={d.stake} /></div>
      <div className="row" style={{ marginTop: 12 }}>
        {([['rock', '✊'], ['paper', '✋'], ['scissors', '✌️']] as const).map(([c, e]) =>
          <button key={c} className="b" disabled={!!chosen} style={{ fontSize: 40, outline: chosen === c ? '3px solid var(--acc)' : 'none' }} onClick={() => send('mg:input', { choice: c })}>{e}</button>)}
      </div>
      {chosen && <div className="mut" style={{ marginTop: 8 }}>已出拳,等對方…</div>}
    </div>
  );
}
