/** GF 幣: the game's currency, shown as the GoFace smiling-G coin + amount. */
export const GF_ICON = '/brand/gf_coin.svg';
export const GF_BILL = '/brand/gf_bill.svg';
export function Gf({ v, sign = false, className = '' }: { v: number; sign?: boolean; className?: string }) {
  const n = Math.round(v);
  return (
    <span className={'gf ' + className}>
      <img src={GF_ICON} alt="GF" />
      {sign && n > 0 ? '+' : n < 0 ? '−' : ''}{Math.abs(n).toLocaleString()}
    </span>
  );
}
