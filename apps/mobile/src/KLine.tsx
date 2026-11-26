import type { Candle } from '@astra/shared';

const UP = '#e5484d', DOWN = '#1f9d55'; // Taiwan convention: red up, green down
const W = 320, H = 120, PAD_L = 4, PAD_R = 38, PAD_Y = 10;

/** Old saves have no candles: rebuild rough daily OHLC from the per-step history (3 steps a day). */
export function candlesFromHistory(history: number[]): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < history.length; i += 3) {
    const seg = history.slice(Math.max(0, i - 1), i + 3);
    out.push({ d: i / 3, o: seg[0], c: seg[seg.length - 1], h: Math.max(...seg), l: Math.min(...seg) });
  }
  return out;
}

/** Daily candlestick chart: pre-game days are faded, a dashed line marks Day 1, today is labelled. */
export function KLine({ candles, show = 28 }: { candles: Candle[]; show?: number }) {
  const cs = candles.slice(-show);
  if (!cs.length) return null;
  const hi = Math.max(...cs.map(c => c.h)), lo = Math.min(...cs.map(c => c.l));
  const span = hi - lo || hi * 0.02 || 1;
  const y = (v: number) => PAD_Y + (1 - (v - lo) / span) * (H - PAD_Y * 2);
  const step = (W - PAD_L - PAD_R) / show;
  const bw = Math.max(2, step * 0.62);
  const x = (i: number) => PAD_L + (i + (show - cs.length)) * step + step / 2;
  const day1 = cs.findIndex(c => c.d >= 0);
  const last = cs[cs.length - 1];
  const fmt = (v: number) => (v >= 100 ? v.toFixed(0) : v.toFixed(1));
  return (
    <svg className="kline" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="K 線圖">
      {[0.25, 0.5, 0.75].map(f => <line key={f} x1={PAD_L} x2={W - PAD_R} y1={PAD_Y + f * (H - 2 * PAD_Y)} y2={PAD_Y + f * (H - 2 * PAD_Y)} stroke="#f0f0f0" />)}
      {day1 > 0 && (
        <g>
          <line x1={x(day1) - step / 2} x2={x(day1) - step / 2} y1={2} y2={H - 2} stroke="#fdd32a" strokeWidth={2} strokeDasharray="4 3" />
          <text x={x(day1) - step / 2 - 3} y={H - 3} fontSize={9} fill="#b08a00" fontWeight={700} textAnchor="end">Day 1 ▸</text>
        </g>
      )}
      {cs.map((c, i) => {
        const col = c.c >= c.o ? UP : DOWN;
        const pre = c.d < 0;
        const top = y(Math.max(c.o, c.c)), bot = y(Math.min(c.o, c.c));
        return (
          <g key={c.d} opacity={pre ? 0.45 : 1}>
            <line x1={x(i)} x2={x(i)} y1={y(c.h)} y2={y(c.l)} stroke={col} strokeWidth={1.2} />
            <rect x={x(i) - bw / 2} y={top} width={bw} height={Math.max(1.2, bot - top)} fill={col} rx={0.8} />
          </g>
        );
      })}
      {/* price axis: high / low / today's close */}
      <text x={W - PAD_R + 4} y={PAD_Y + 3} fontSize={9} fill="#828282">{fmt(hi)}</text>
      <text x={W - PAD_R + 4} y={H - PAD_Y + 3} fontSize={9} fill="#828282">{fmt(lo)}</text>
      <line x1={PAD_L} x2={W - PAD_R} y1={y(last.c)} y2={y(last.c)} stroke="#374c98" strokeWidth={0.8} strokeDasharray="2 3" />
      <rect x={W - PAD_R + 1} y={y(last.c) - 7} width={PAD_R - 2} height={14} rx={3} fill="#374c98" />
      <text x={W - PAD_R + 4} y={y(last.c) + 3.5} fontSize={9.5} fill="#fff" fontWeight={700}>{fmt(last.c)}</text>
    </svg>
  );
}
