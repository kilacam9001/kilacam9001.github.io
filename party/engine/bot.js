// A simple computer player. It sees only its own cards and the board, like anyone else.
import { best, compare, fullDeck } from './cards.js';
import { UNIT } from './table.js';

function strength(mine, board, rivals, tries = 160) {
  const left = fullDeck().filter(c => !mine.includes(c) && !board.includes(c));
  let won = 0;
  for (let k = 0; k < tries; k++) {
    const need = 5 - board.length + rivals * 2;
    for (let i = 0; i < need; i++) { const j = i + (Math.random() * (left.length - i) | 0); [left[i], left[j]] = [left[j], left[i]]; }
    const full = [...board, ...left.slice(0, 5 - board.length)], me = best([...mine, ...full]).score;
    let r = 1;
    for (let q = 0, at = 5 - board.length; q < rivals && r; q++, at += 2) { const c = compare(me, best([left[at], left[at + 1], ...full]).score); r = c < 0 ? 0 : c === 0 ? Math.min(r, .5) : r; }
    won += r;
  }
  return won / tries;
}

export function choose({ cards, board, rivals, legal, pot, bb }) {
  const s = strength(cards, board, Math.min(rivals, 4)), fair = 1 / (Math.min(rivals, 4) + 1), edge = s / fair, mood = Math.random();
  const size = k => { const x = Math.round((legal.minTo + Math.max(0, pot * k - bb)) / UNIT) * UNIT; return Math.max(legal.minTo, Math.min(x, legal.maxTo)); };
  if (legal.check) return legal.canRaise && (edge > 1.5 ? mood < .7 : mood < .1) ? { kind: 'raise', to: size(.4 + mood * .4) } : { kind: 'check' };
  const price = legal.toCall / (pot + legal.toCall);
  if (legal.canRaise && edge > 1.75 && mood < .5) return { kind: 'raise', to: size(.6 + mood) };
  if (s > price + .04 && (edge > 1.05 || legal.toCall <= bb * 2)) return { kind: 'call' };
  if (legal.toCall <= bb && mood < .35) return { kind: 'call' };
  return { kind: 'fold' };
}
