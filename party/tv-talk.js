// Chat on the TV. At the table a line pops out of its player's name plate as a speech bubble; in the lobby and on the podium
// lines appear in a strip. Everything here is plain text, and only lines that arrive while we watch are shown.
import { h, portrait } from './tv-bits.js';

const READ = t => 2600 + 55 * t.length;       // how long a line stays, so it can be read from the sofa
const LEAST = t => 1200 + 32 * t.length;      // the least it stays when others are waiting to speak
const NS = 'http://www.w3.org/2000/svg';
const hit = (a, b, pad = 0) => a.l < b.r + pad && a.r > b.l - pad && a.t < b.b + pad && a.b > b.t - pad;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// now: { screen, world, player(seat), plate(seat) -> box | null, room() -> { hard: [box], soft: [box], own: Map(seat -> box) } }, all asked for when needed
export function createTalk({ layer, feeds, now, sound }) {
  let queue = [], seen = 0, screen = null, quiet = 0;
  const bubbles = new Map(), retry = new Map();      // retry: when to look again for someone who found no room
  const tails = document.createElementNS(NS, 'svg'); tails.setAttribute('class', 'tails'); layer.append(tails);
  const chirp = () => { const t = Date.now(); if (t - quiet > 2500) sound.play('chat'); quiet = t; };      // one soft note for a whole burst

  function hear(m) {
    if (m.all) { seen = m.list.at(-1)?.id ?? 0; queue = []; return; }
    for (const l of m.list) if (l.id > seen) { seen = l.id; queue.push({ ...l, text: String(l.text), came: Date.now() }); }
    tick();
  }
  // a line belongs to a plate only while the same person still sits there
  const keyOf = l => l.seat != null && now.player(l.seat)?.name === l.name && now.plate(l.seat) ? l.seat : 'w';

  /* ---------- speech bubbles at the table ---------- */
  function fill(b, named) {
    b.el.classList.toggle('long', b.lines.reduce((n, l) => n + l.text.length, 0) > 70);
    b.text.replaceChildren(...b.lines.map((l, i) => {
      const p = h('p'); if (named && (!i || b.lines[i - 1].name !== l.name)) p.append(h('b', '', l.name), l.seat == null && !b.el.classList.contains('tight') ? ' (watching): ' : ': ');
      p.append(l.text); return p;
    }));
  }
  // the nearest clear spot to the speaker, trying a few shapes of bubble. False when there is no room at all.
  function settle(b, view, tight = false) {
    b.el.classList.toggle('tight', tight);
    const W = innerWidth, H = innerHeight, u = Math.min(W / 1920, H / 1080), mx = 58 * u, my = 40 * u, pad = 10 * u, step = 20 * u;
    const own = view.own.get(b.key), home = own || { l: mx, r: mx, t: H - my, b: H - my };
    const hard = [...view.hard, ...[...bubbles.values()].filter(o => o !== b && o.box).map(o => o.box)];
    const shapes = [], sizes = new Set();
    for (const named of own ? [false, true] : [true]) for (const w of [4.4, 5, 5.6, 7, 3.9, 3.4, 3.05, 2.7, 2.05, ...(tight ? [3.65, 3.2, 2.88, 2.5] : [])]) {
      if (!own && w < 2.4 && !tight) continue;      // too narrow for "(watching)"
      fill(b, named); b.el.style.maxWidth = w + 'rem';
      const bw = b.el.offsetWidth, bh = b.el.offsetHeight, id = `${named}${bw}x${bh}`;
      if (!sizes.has(id)) { sizes.add(id); shapes.push({ named, w, bw, bh }); }
    }
    let best = null;
    for (const s of shapes) for (let x = mx; x <= W - mx - s.bw; x += step) for (let y = my; y <= H - my - s.bh; y += step) {
      const r = { l: x, r: x + s.bw, t: y, b: y + s.bh }, dx = Math.max(home.l - r.r, r.l - home.r, 0), dy = Math.max(home.t - r.b, r.t - home.b, 0), gap = Math.hypot(dx, dy);
      let cost = gap + .25 * Math.hypot((r.l + r.r - home.l - home.r) / 2, (r.t + r.b - home.t - home.b) / 2) + (s.bh > 200 * u ? s.bh * .3 : 0) + (s.named && own ? 260 * u : 0);
      // without a pointer, stay well clear of other people's plates so nobody seems to be saying someone else's line
      if (best && cost >= best.cost) continue;
      const gapTo = o => s.named && o.seat != null && o.seat !== b.key ? pad * 2.5 : pad, block = hard.find(o => hit(r, o, gapTo(o)));
      if (block) { y = Math.max(y, y + step * (Math.ceil((block.b + gapTo(block) - y) / step) - 1)); continue; }      // carry on from below whatever is in the way
      for (const o of view.soft) if (hit(r, o)) cost += 90 * u;
      // unnamed bubbles need a short, clear run to their plate for the pointer
      if (!s.named && (gap > 230 * u || gap < 6 * u || crosses(r, own, hard))) continue;
      if (!best || cost < best.cost) best = { cost, r, s };
    }
    if (!best) return !tight && settle(b, view, true);
    fill(b, best.s.named); b.el.style.maxWidth = best.s.w + 'rem'; b.box = best.r; b.named = best.s.named;
    b.el.style.transform = `translate(${best.r.l.toFixed(1)}px,${best.r.t.toFixed(1)}px)`;
    return true;
  }
  const point = (r, own) => {
    const u = Math.min(innerWidth / 1920, innerHeight / 1080), cx = (r.l + r.r) / 2, cy = (r.t + r.b) / 2, i = 12 * u;
    const to = { x: clamp(cx, own.l + i, own.r - i), y: clamp(cy, own.t + i, own.b - i) }, c = 30 * u;
    return { to, from: { x: clamp(to.x, r.l + c, r.r - c), y: clamp(to.y, r.t + c, r.b - c) }, u };
  };
  function crosses(r, own, hard) {
    const { to, from } = point(r, own);
    for (let k = 1; k < 10; k++) { const x = from.x + (to.x - from.x) * k / 10, y = from.y + (to.y - from.y) * k / 10; if (x > own.l && x < own.r && y > own.t && y < own.b) continue; if (hard.some(o => (o.seat !== own.seat || o.tag) && x > o.l && x < o.r && y > o.t && y < o.b)) return true; }
    return false;
  }
  function tail(b, own) {
    if (b.named || !own) return b.tail.setAttribute('d', '');
    const { to, from, u } = point(b.box, own), a = Math.atan2(to.y - from.y, to.x - from.x), nx = -Math.sin(a) * 17 * u, ny = Math.cos(a) * 17 * u, f = n => n.toFixed(1);
    b.tail.setAttribute('d', `M${f(from.x + nx)} ${f(from.y + ny)}L${f(to.x)} ${f(to.y)}L${f(from.x - nx)} ${f(from.y - ny)}Z`);
  }
  function close(b) { b.el.classList.add('bye'); b.tail.remove(); bubbles.delete(b.key); setTimeout(() => b.el.remove(), 250); }
  const say = (b, l) => { const t = Date.now(), before = b.lines.at(-1); l.shown = t; l.end = before ? Math.max(t + READ(l.text), before.end + READ(l.text) * .6) : t + READ(l.text); b.lines.push(l); chirp(); };

  function atTable() {
    const t = Date.now(), view = now.room();
    for (const b of [...bubbles.values()]) {
      const own = view.own.get(b.key);
      if (t > b.lines.at(-1).end || b.key !== 'w' && !own) { close(b); continue; }
      // the table moved, or something needs the space: step aside, or bow out if there is nowhere to go
      if (view.hard.some(o => hit(b.box, o, -5 * (innerWidth / 1920))) && !settle(b, view)) { if (t - b.lines.at(-1).shown < LEAST(b.lines.at(-1).text)) queue.unshift(b.lines.at(-1)); close(b); continue; }
      tail(b, own);
    }
    const stuck = new Set(); let waiting = false, placed = 0;      // one new bubble at a time: finding a spot takes a moment
    for (const l of [...queue]) {
      const key = keyOf(l); if (stuck.has(key)) continue;      // one person's lines stay in order
      if (placed || t < (retry.get(key) || 0)) { stuck.add(key); continue; }
      let b = bubbles.get(key);
      if (b) {
        const total = b.lines.reduce((n, x) => n + x.text.length, 0) + l.text.length, old = [...b.lines];
        if (total > 130 || b.lines.length > 2) {
          if (t - b.lines[0].shown < LEAST(b.lines[0].text)) { stuck.add(key); continue; }
          placed++; b.lines.shift(); if (!b.lines.length || total - old[0].text.length > 130) b.lines = [];
        }
        say(b, l); if (!settle(b, view)) { b.lines.pop(); b.lines = old; settle(b, view); delete l.shown; retry.set(key, t + 900); stuck.add(key); waiting = true; continue; }
        placed++; b.el.classList.remove('more'); void b.el.offsetWidth; b.el.classList.add('more');
      } else {
        const el = h('div', 'say'), text = h('div', 'in'); el.append(text); layer.append(el);
        b = { key, el, text, lines: [l], box: null, tail: document.createElementNS(NS, 'path') };
        placed++; if (!settle(b, view)) { retry.set(key, t + 900); el.remove(); stuck.add(key); waiting = true; continue; }
        b.lines = []; say(b, l); tails.append(b.tail); bubbles.set(key, b);
      }
      queue.splice(queue.indexOf(l), 1); tail(b, view.own.get(key));
    }
    // no room for someone: whoever has had their say makes way
    if (waiting) { const done = [...bubbles.values()].filter(b => t - b.lines.at(-1).shown > LEAST(b.lines.at(-1).text)).sort((a, b) => a.lines[0].shown - b.lines[0].shown)[0]; if (done) close(done); }
  }

  /* ---------- the strip in the lobby and on the podium ---------- */
  function inFeed(feed) {
    const t = Date.now(), rows = () => [...feed.querySelectorAll('li:not(.hint)')];
    for (const li of rows()) if (t > li.line.end) li.remove();
    while (queue.length) {
      const l = queue[0], li = h('li'), text = h('p'); li.line = l;
      text.append(h('b', '', l.name), l.seat == null ? ' (watching): ' : ': ', l.text); li.append(portrait(l, now.world), text); feed.append(li);
      const full = () => rows().reduce((n, x) => n + x.offsetHeight + 8 * innerHeight / 1080, 0) > feed.clientHeight + 9 * innerHeight / 1080;
      while (full()) { const first = rows()[0]; if (first === li || t - first.line.shown < LEAST(first.line.text) * .55) break; first.remove(); }
      if (full() && rows()[0] !== li) { li.remove(); break; }
      l.shown = t; l.end = t + READ(l.text) + (screen === 'lobby' ? 16000 : 7000); queue.shift(); chirp();
    }
    feed.classList.toggle('empty', !rows().length);
  }

  function tick() {
    if (now.screen !== screen) {      // moving to another screen: carry over whatever nobody had time to read
      const t = Date.now(), open = [...[...bubbles.values()].flatMap(b => b.lines), ...Object.values(feeds).flatMap(f => [...f.children].map(li => li.line).filter(Boolean))].filter(l => t - l.shown < LEAST(l.text));
      queue = [...open, ...queue].sort((a, b) => a.id - b.id);
      for (const b of [...bubbles.values()]) close(b); for (const f of Object.values(feeds)) for (const li of [...f.children]) if (li.line) li.remove();
      screen = now.screen;
    }
    // nobody wants to read last minute's jokes: keep the queue short (phones have it all)
    const t = Date.now(); queue = queue.filter(l => t - l.came < 30000).slice(-14);
    if (screen === 'game') atTable(); else if (feeds[screen]) inFeed(feeds[screen]);
  }
  setInterval(tick, 200);
  // a new window size moves everything: find every bubble a fresh spot once the table has settled
  let sized; addEventListener('resize', () => { clearTimeout(sized); sized = setTimeout(() => {
    const view = now.room(); for (const b of bubbles.values()) b.box = null;
    for (const b of [...bubbles.values()]) if (settle(b, view)) tail(b, view.own.get(b.key)); else close(b);
  }, 250); });
  return { hear, tick };
}
