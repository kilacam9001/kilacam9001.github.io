// Cards and hand ranking. A card is rank + suit, like 'AS' or 'TD'.
export const RANKS = '23456789TJQKA', SUITS = 'SHDC';
export const fullDeck = () => [...SUITS].flatMap(s => [...RANKS].map(r => r + s));

export function shuffled(rand) {      // rand(n) gives a whole number from 0 to n-1
  const d = fullDeck();
  for (let i = d.length - 1; i > 0; i--) { const j = rand(i + 1); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}

const ONE = ['', '', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King', 'Ace'];
const many = v => v === 6 ? 'Sixes' : ONE[v] + 's';
const val = c => RANKS.indexOf(c[0]) + 2;

function rank5(cards) {
  const v = cards.map(val).sort((a, b) => b - a);
  const n = {}; for (const x of v) n[x] = (n[x] || 0) + 1;
  const g = Object.entries(n).map(([k, c]) => [c, +k]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const flush = cards.every(c => c[1] === cards[0][1]);
  let top = 0;
  if (g.length === 5) { if (v[0] - v[4] === 4) top = v[0]; else if (v[0] === 14 && v[1] === 5) top = 5; }
  const order = g.map(x => x[1]);
  if (top && flush) return [8, top];
  if (g[0][0] === 4) return [7, ...order];
  if (g[0][0] === 3 && g[1][0] === 2) return [6, ...order];
  if (flush) return [5, ...v];
  if (top) return [4, top];
  if (g[0][0] === 3) return [3, ...order];
  if (g[0][0] === 2 && g[1][0] === 2) return [2, ...order];
  if (g[0][0] === 2) return [1, ...order];
  return [0, ...v];
}
export function compare(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0);
  return 0;
}
function describe(s) {
  switch (s[0]) {
    case 8: return s[1] === 14 ? 'Royal flush' : `Straight flush, ${ONE[s[1]]} high`;
    case 7: return `Four ${many(s[1])}`;
    case 6: return `Full house, ${many(s[1])} over ${many(s[2])}`;
    case 5: return `Flush, ${ONE[s[1]]} high`;
    case 4: return `Straight, ${ONE[s[1]]} high`;
    case 3: return `Three ${many(s[1])}`;
    case 2: return `Two pair, ${many(s[1])} and ${many(s[2])}`;
    case 1: return `Pair of ${many(s[1])}`;
    default: return `${ONE[s[1]]} high`;
  }
}
// Best five from two to seven cards. With fewer than five, only pairs and the like count.
export function best(cards) {
  if (cards.length < 5) { const score = small(cards); return { score, cards: [...cards], name: describe(score) }; }
  let top = null, pick = null;
  const n = cards.length, five = [];
  (function go(i) {
    if (five.length === 5) { const s = rank5(five); if (!top || compare(s, top) > 0) { top = s; pick = [...five]; } return; }
    if (n - i < 5 - five.length) return;
    five.push(cards[i]); go(i + 1); five.pop(); go(i + 1);
  })(0);
  return { score: top, cards: pick, name: describe(top) };
}
function small(cards) {
  const v = cards.map(val).sort((a, b) => b - a);
  return v[0] === v[1] ? [1, v[0]] : [0, ...v];
}
