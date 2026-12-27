// Bet sizing for the phone. Pure functions: no page, no network.
export const money = n => Number(n || 0).toLocaleString('en-US');

const clampBet = (v, a) => v >= a.maxTo ? a.maxTo : Math.min(a.maxTo, Math.max(a.minTo, Math.round(v / 5) * 5));

// a round step that suits the size of the bet: 5 near 50, 25 near 500, 100 near 2,000
export function stepAt(v) {
  const want = v / 16;
  return [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000].filter(s => s <= Math.max(5, want)).pop();
}

// every stop on the slider, from the smallest raise to all in
export function ladder(a) {
  const out = [a.minTo];
  let v = a.minTo;
  while (v < a.maxTo) {
    const s = stepAt(v);
    v = Math.floor(v / s) * s + s;
    if (v < a.maxTo) out.push(v);
  }
  if (a.maxTo > a.minTo) out.push(a.maxTo);
  return out;
}
export const nearest = (list, v) => list.reduce((b, x, i) => Math.abs(x - v) < Math.abs(list[b] - v) ? i : b, 0);

// "Pot" means: call first, then raise by the size of the pot. `mine` is my bet already in front of me.
export function picks(a, mine) {
  const level = mine + a.toCall, pot = a.pot + a.toCall;
  const at = (label, raw) => ({ label, to: clampBet(raw, a), ok: raw >= a.minTo && raw < a.maxTo });
  return [
    { label: 'Min', to: a.minTo, ok: true },
    at('Half pot', level + pot / 2),
    at('Pot', level + pot),
    { label: 'All in', to: a.maxTo, ok: true },
  ];
}
export const betLabel = (a, to) => to >= a.maxTo ? `All in ${money(to)}` : a.isBet ? `Bet ${money(to)}` : `Raise to ${money(to)}`;
export { clampBet };
