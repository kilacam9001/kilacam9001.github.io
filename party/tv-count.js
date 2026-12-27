// The chip count, when the VIP calls the game before one player has it all. Everyone's chips stack up under their portrait,
// smallest first, then the winner is named. Where the count stands depends only on the time since it began, so a resize
// or a change of room halfway through carries on from the same place.
import { h, set, num, nth, names, fit, portrait } from './tv-bits.js';

export function createCount({ root, sound, still }) {
  const title = root.querySelector('h2'), stage = root.querySelector('.count');
  let run = 0;

  function build(P, world, began) {
    const mine = ++run, rebuy = P.some(p => p.net != null), worth = p => rebuy ? p.net : p.chips, counted = P.filter(p => p.chips > 0);
    // equal chips share a spot, whatever order the list came in; players knocked out earlier keep the place they finished in
    const rank = p => !rebuy && !p.chips ? p.place : 1 + P.filter(q => (rebuy || q.chips) && worth(q) > worth(p)).length;
    const ties = p => (rebuy || p.chips) && P.some(q => q !== p && (rebuy || q.chips) && worth(q) === worth(p));
    const groups = [...new Set(counted.map(worth))].sort((a, b) => a - b).map(v => counted.filter(p => worth(p) === v));
    const last = groups.length - 1, step = Math.min(1150, 6900 / Math.max(1, last));
    let t = 700; const beats = groups.map((g, i) => { const b = { g, at: t, ms: i === last ? 1500 : step * .8 }; t += i === last ? 1750 : step; return b; }), end = t;
    const first = P.filter(p => rank(p) === 1), top = Math.max(1, ...P.map(p => Math.max(0, worth(p))));

    root.classList.remove('counted'); root.classList.add('tally');      // shown first: everything below is measured
    set(title, 'Counting the chips'); fit(title, innerWidth * .74, .5);
    stage.classList.toggle('many', P.length > 4);
    const cols = new Map([...P].sort((a, b) => a.seat - b.seat).map(p => {
      const e = h('div', 'col'), stack = h('div', 'stack'), slab = h('div', 'slab'), sum = h('div', 'sum'), place = h('div', 'pl'), sub = rebuy ? h('div', 'sub') : null;
      e.dataset.who = p.seat; slab.append(h('div', 'nm', p.name), sum, ...(sub ? [sub] : []), place); e.append(portrait(p, world), stack, slab);
      return [p, { e, stack, sum, sub, place, chips: 0 }];
    }));
    stage.replaceChildren(...[...cols.values()].map(c => c.e));
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize), any = cols.values().next().value.e;
    const tall = Math.min(18, Math.max(5, Math.floor((stage.clientHeight - any.querySelector('.pic').offsetHeight * 1.12 - any.querySelector('.slab').offsetHeight) / (.19 * rem))));
    const words = (p, v) => !rebuy ? num(v) : v > 0 ? `Won ${num(v)}` : v < 0 ? `Lost ${num(-v)}` : 'Even';
    for (const [p, c] of cols) {
      fit(c.e.querySelector('.nm'), null, .6);
      set(c.sum, words(p, worth(p))); fit(c.sum, null, .55);      // sized for the final number so it does not jump
      if (!p.chips) { c.e.classList.add('gone'); set(c.sum, rebuy ? words(p, p.net) : 'Out'); if (!rebuy) c.sum.style.fontSize = ''; if (c.sub) set(c.sub, 'No chips left'); if (!rebuy) set(c.place, nth(p.place)); } else set(c.sum, '');
    }
    const show = (p, c, k) => {      // k: how far this player's count has got
      const v = k >= 1 ? worth(p) : Math.round(worth(p) * k / 5) * 5, n = v > 0 ? Math.max(1, Math.round(v / top * tall)) : 0;
      set(c.sum, words(p, v)); if (c.sub) set(c.sub, `${num(k >= 1 ? p.chips : Math.round(p.chips * k / 5) * 5)} chips`);
      while (c.chips < n) { c.stack.prepend(h('i')); c.chips++; }
    };
    let beat = -1, over = false;
    const settle = (p, c) => { show(p, c, 1); c.e.classList.add('done'); };
    const frame = () => {
      if (mine !== run) return;
      const at = began == null ? Infinity : performance.now() - began;
      beats.forEach((b, i) => {
        if (at < b.at) return;
        if (i > beat) { beat = i; if (at < b.at + b.ms) sound.play('tally', { secs: b.ms / 1000, step: i, last: i === last }); }
        const k = Math.min(1, (at - b.at) / b.ms);
        for (const p of b.g) { const c = cols.get(p); c.e.classList.toggle('now', k < 1); if (k >= 1 || still.matches) settle(p, c); else show(p, c, 1 - (1 - k) ** 2); if (k >= 1 && (i < last || at >= end)) set(c.place, (ties(p) ? 'Tied ' : '') + nth(rank(p))); }
      });
      if (at >= end && !over) {
        over = true; root.classList.add('counted'); if (began != null && at < end + 1500) sound.play('podium');
        for (const [p, c] of cols) { if (rebuy && !p.chips) set(c.place, (ties(p) ? 'Tied ' : '') + nth(rank(p))); if (first.includes(p)) { c.e.classList.add('first'); if (!ties(p)) set(c.place, 'Winner'); } }
        set(title, first.length === 1 ? `${first[0].name} wins the night` : first.length === P.length ? 'Everybody finishes level' : first.length < 4 ? `${names(first.map(p => p.name))} tie for the win` : `${first.length} players tie for the win`);
        fit(title, innerWidth * .74, .5);
      }
      if (!over) requestAnimationFrame(frame);
    };
    frame();
  }
  return { build, stop() { run++; root.classList.remove('tally', 'counted'); stage.replaceChildren(); } };
}
