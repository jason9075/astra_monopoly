import { useEffect, useRef, useState } from 'react';
import { MINI_INFO, type GameState, type Player } from '@astra/shared';
import { send } from './socket';
import { Gf } from './Gf';

export function Minigame({ state, player }: { state: GameState; player: Player }) {
  const m = state.minigame!;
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
      {m.kind === 'catch' && <Catch />}
      {m.kind === 'whack' && <Whack />}
      {m.kind === 'clicker' && <Clicker count={m.data.counts[player.id] ?? 0} />}
      {m.kind === 'rps' && <Rps m={m} player={player} />}
    </>
  );
}

function Catch() {
  const ref = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0.5);
  const last = useRef(0);
  const move = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    const v = Math.max(0, Math.min(1, (clientX - r.left) / r.width)); setX(v);
    const now = performance.now();
    if (now - last.current > 50) { last.current = now; send('mg:input', { x: v }); }
  };
  return (
    <div className="card"><h2>左右滑動接錢!</h2>
      <div className="pad" ref={ref} onTouchMove={e => move(e.touches[0].clientX)} onTouchStart={e => move(e.touches[0].clientX)} onPointerMove={e => e.buttons && move(e.clientX)}>
        <div className="basket" style={{ left: `${x * 100}%` }} />
      </div>
      <div className="mut" style={{ marginTop: 6 }}>看主畫面,小心炸彈 💣</div>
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

function Clicker({ count }: { count: number }) {
  return (
    <div className="card"><h2>狂點加班!</h2>
      <div className="timer">{count}</div>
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
