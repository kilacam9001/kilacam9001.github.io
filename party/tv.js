// The TV: everything around the 3D table. It draws what the server says and never sends a move.
import { connect } from './net.js';
import { sound } from './sound.js';
import { loadFaces, h, set, num, nth, names, fit, portrait, reaction, index } from './tv-bits.js';
import { createTalk } from './tv-talk.js';
import { createCount } from './tv-count.js';

const $ = s => document.querySelector(s), body = document.body;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const read = (store, k) => { try { return JSON.parse(store.getItem(k)); } catch { return null; } };
const write = (store, k, v) => { try { store.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
const WORLDS = { skyline: 'Skyline penthouse', riviera: 'Riviera terrace', saloon: 'Saloon', nightclub: 'Nightclub' };
const MINUTES = { quick: 4, normal: 8, slow: 12 };
// each room has its own way of saying things
const SAY = {
  skyline: { turn: n => `${n}, your move`, flop: 'The flop', turnCard: 'The turn', river: 'The river', allin: n => `${n} is all in`, deal: n => `Dealing hand ${n}` },
  riviera: { turn: n => `Over to you, ${n}`, flop: 'The flop', turnCard: 'The turn', river: 'The river', allin: n => `${n} is all in`, deal: n => `Hand ${n}, here we go` },
  saloon: { turn: n => `Speak up, ${n}`, flop: 'Here comes the flop', turnCard: 'Fourth street', river: 'Down to the river', allin: n => `${n} is all in!`, deal: n => `Hand ${n}, deal 'em` },
  nightclub: { turn: n => `${n}, you're up`, flop: 'Flop', turnCard: 'Turn', river: 'River', allin: n => `${n} all in`, deal: n => `Hand ${n}` },
};

let S = null, world = read(localStorage, 'rhWorld') || 'saloon', offset = 0, link = null, room = read(sessionStorage, 'rhHost');
if (!WORLDS[world]) world = 'saloon';
const now = () => Date.now() + offset;
const by = (seat, s = S) => s?.players.find(p => p.seat === seat);

/* ---------- the 3D table, or a painted stand-in when it cannot load ---------- */
let plan = null, table = null, tableWorld = null, building = Promise.resolve(), ready = false;
async function loadTable() {
  try {
    const m = await import('./table3d.js');
    table = await m.createTable3D($('#gl'));
    table.onFrame(place); plan = await import('./pieces-live.js').catch(() => null);
    await dress(); $('#gl').classList.add('on');
  } catch (e) { console.warn('3D table not available:', e.message); table = null; ready = false; body.classList.add('flat'); draw(); }
}
function dress() {      // put the table in the current room; changes queue up behind each other
  if (!table || tableWorld === world) return building;
  const want = tableWorld = world; ready = false;
  return building = building.then(() => table.setWorld(want)).then(() => { if (want !== tableWorld) return; ready = true; table.idle(body.dataset.screen !== 'game'); if (S?.table) table.update(S, []); });
}
function anchors() {
  if (table && ready) try { const a = table.anchors(); if (a?.length) return a; } catch { /* not built yet */ }
  const W = innerWidth, H = innerHeight, u = Math.min(W / 1920, H / 1080), a = [];
  for (let i = 0; i < 8; i++) {
    const t = Math.PI / 2 + i * Math.PI / 4, x = W / 2 + Math.cos(t) * 720 * u, y = H * .64 + Math.sin(t) * 340 * u;
    a.push({ seat: i, x, y, bet: { x: W / 2 + Math.cos(t) * 420 * u, y: H * .62 + Math.sin(t) * 190 * u } });
  }
  a.board = { x: W / 2, y: H * .62 }; a.pot = { x: W / 2, y: H * .51 };
  return a;
}
// Any spot on the felt, in pixels. The eight bet labels are known both on the felt and on the screen, which is
// enough to work out the camera's view of the whole table top.
function feltMap(A) {
  if (!plan?.SEATS || !table || !ready) return null;
  const M = [];
  for (const i of [1, 3, 5, 7]) {
    const [x, z] = plan.SEATS[i].label, b = A.find(a => a.seat === i)?.bet; if (!b) return null;
    M.push([x, z, 1, 0, 0, 0, -x * b.x, -z * b.x, b.x], [0, 0, 0, x, z, 1, -x * b.y, -z * b.y, b.y]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-9) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k < 9; k++) M[r][k] -= f * M[c][k]; }
  }
  const h = M.map((row, i) => row[8] / row[i]);
  return (x, z) => { const w = h[6] * x + h[7] * z + 1; return { x: (h[0] * x + h[1] * z + h[2]) / w, y: (h[3] * x + h[4] * z + h[5]) / w }; };
}
const CARD = { w: .148, h: .207 };      // one card on the felt, as in js/pieces.js
// the box a standing card (or a row of them) takes up on screen
function cardBox(at, x, z, width, size, tilt) {
  const hh = CARD.h * size / 2, l = at(x - width / 2, z), r = at(x + width / 2, z), top = at(x, z - hh * Math.cos(tilt) - 2 * hh * Math.sin(tilt) * .93), bottom = at(x, z + hh * Math.cos(tilt));
  return { l: l.x, r: r.x, t: top.y, b: bottom.y };
}

/* ---------- things the state already knows but the table has not shown yet ---------- */
const held = {};
const hold = (what, value, ms) => { clearTimeout(held[what]?.timer); held[what] = { value, timer: setTimeout(() => { delete held[what]; draw(); }, ms) }; };
const release = () => { for (const k in held) { clearTimeout(held[k].timer); delete held[k]; } };
const later = [];
const soon = (ms, f) => { const t = setTimeout(() => { later.splice(later.indexOf(t), 1); f(); }, ms); later.push(t); };
const pan = seat => { const a = last.get(seat); return a ? Math.max(-.8, Math.min(.8, (a.x / innerWidth - .5) * 1.6)) : 0; };

/* ---------- connection ---------- */
let lostTimer = 0, errorTimer = 0;
function banner(title, text) { const e = $('#lost'); e.hidden = !title; if (title) { set(e.firstChild, title); set(e.lastChild, text || ''); } }
function join() {
  if (link) return;
  link = connect({
    hello: () => ({ t: 'host', ...(room && { code: room.code, key: room.key }) }),
    on: {
      hosted: m => { room = { code: m.code, key: m.key }; write(sessionStorage, 'rhHost', room); },
      state, chat: m => talk.hear(m), error: m => { banner(m.text || 'Something went wrong'); clearTimeout(errorTimer); errorTimer = setTimeout(() => banner(), 6000); },
      status: s => {
        clearTimeout(lostTimer);
        if (s === 'lost') { fresh = true; lostTimer = setTimeout(() => banner('Lost the connection to the game', 'Trying again. Check the internet connection.'), 900); }
        else { clearTimeout(errorTimer); banner(); }
      },
    },
  });
}

let fresh = true, began = null;      // began: when this chip count started, or null to show it finished
function state(next, events = []) {
  const prev = S; S = next; offset = next.now - Date.now();
  const back = fresh || !prev, snap = fresh || !prev || prev.phase !== next.phase && next.phase !== 'playing'; fresh = false;
  if (next.setup.world !== world) { world = next.setup.world; write(localStorage, 'rhWorld', world); }
  if (body.dataset.world !== world) { body.dataset.world = world; plates.forEach(p => p.el.remove()); plates.clear(); $('.seats').replaceChildren(); signKey = ''; }
  sound.world(world); dress();
  const was = body.dataset.screen, screen = { lobby: 'lobby', playing: 'game', podium: 'podium' }[next.phase];
  if (was !== screen) {
    body.dataset.screen = screen; release(); later.splice(0).forEach(clearTimeout); flash = null; sound.play('calm');
    if (table && ready) table.idle(screen !== 'game');
    began = screen === 'podium' && !back ? performance.now() : null; if (screen !== 'podium') { tally.stop(); delete $('#podium').dataset.key; }
    if (prev) { if (screen === 'podium' && (back || !counting())) sound.play('podium'); if (screen === 'game') sound.play('start'); }
  }
  if (snap) release();
  try { if (table && ready) table.update(next, snap ? [] : events); } catch (e) { console.warn('table', e); }
  if (!snap) happen(events, prev);
  if (!back && prev.phase === 'playing' && next.phase === 'playing' && prev.ending !== next.ending) {
    if (next.ending) { shout('note', 'This is the last hand', 'Then we count the chips', 3200); sound.play('last'); }
    else shout('note', 'Not the last hand after all', 'Carry on', 2600);
  }
  draw(); talk.tick();
}

/* ---------- what just happened: sounds, signs, and holding results back until they are seen ---------- */
const STREET = { flop: 'flop', turn: 'turnCard', river: 'river' };
let runout = false;
function happen(events, prev) {
  if (events.some(e => !['react', 'joined', 'left', 'show'].includes(e.t))) release();
  const say = SAY[world];
  let t = 0;      // chips are swept in before the cards of the same message
  for (const e of events) {
    const p = by(e.seat) || by(e.seat, prev);
    switch (e.t) {
      case 'joined': sound.play('join', { seat: e.seat }); break;
      case 'left': sound.play('leave'); break;
      case 'react': react(e); break;
      case 'blinds': soon(100, () => { shout('note', `Blinds are now ${num(e.sb)} and ${num(e.bb)}`, '', 2600); sound.play('blinds'); }); break;
      case 'hand': runout = false; sound.play('calm'); if (!events.some(x => x.t === 'blinds')) shout('deal', say.deal(e.no), '', 60000); break;
      case 'blind': soon(e.kind === 'small' ? 60 : 200, () => sound.play('chips', { amount: 1, pan: pan(e.seat) })); break;
      case 'deal': e.order.concat(e.order).forEach((s, i) => soon(800 + i * 95, () => sound.play('slide', { pan: pan(s), v: .75 }))); break;
      case 'act':
        if (e.allIn) { shout('loud', say.allin(p?.name || ''), e.kind === 'call' ? `Calls with ${num(e.amount)}` : `${num(e.to)} in the middle`, 1900); sound.play('allin'); }
        else if (e.kind === 'fold') sound.play('fold', { pan: pan(e.seat) });
        else if (e.kind === 'check') sound.play('knock', { pan: pan(e.seat) });
        else sound.play('chips', { amount: Math.min(8, Math.round(e.amount / S.table.bb)), pan: pan(e.seat) });
        break;
      case 'refund': break;
      case 'collect': t = 400; hold('pot', prev?.table?.pot || 0, 400); sound.play('sweep'); break;
      case 'reveal':
        runout = e.runout; hold('hands', shown(prev), t + 750 + Math.min(1000, e.hands.length * 220));
        e.hands.forEach((x, i) => soon(t + 350 + i * Math.min(220, 1000 / e.hands.length), () => sound.play('flip', { pan: pan(x.seat) })));
        shout('note', e.runout ? 'All in. Cards on their backs' : 'Show them', '', 2600); break;
      case 'street': {
        // when the card is face up, matching the 3D table's own timing
        const slow = runout, wait = (slow ? { flop: 2600, turn: 3000, river: 3600 } : { flop: 1900, turn: 1500, river: 1600 })[e.street], up = t + (slow ? { flop: 1100, turn: 2150, river: 2500 } : { flop: 700, turn: 700, river: 750 })[e.street];
        hold('hands', shown(prev), up + (e.street === 'flop' ? 750 : 450)); hold('board', prev?.table?.board || [], up + (e.street === 'flop' ? 650 : 350));
        if (slow) sound.play('tension', { secs: up / 1000, level: { flop: .3, turn: .7, river: 1 }[e.street] });
        e.cards.forEach((_, i) => { soon(t + (slow ? 150 : 0) + i * 110, () => sound.play('slide', { v: .8 })); soon(up + i * 143, () => { if (!i) sound.play('calm'); sound.play('flip'); }); });
        shout('note', say[STREET[e.street]], runout ? { flop: 'Two more after this', turn: 'One more after this', river: 'Last card' }[e.street] : '', wait); break;
      }
      case 'win': {
        sound.play('calm');
        // the table pays side pots first and the main pot last; the result is announced with the main pot
        const n = e.pots.length, main = t + 250 + (e.contested ? (n - 1) * Math.min(1500, 4000 / n) : 0);
        if (n > 1) shout('note', 'Side pots first', '', main); else { clearTimeout(flash?.timer); flash = null; }
        hold('results', null, main); hold('chips', new Map(prev?.players.map(q => [q.seat, q.chips])), main + (e.contested ? 1200 : 500));
        hold('pot', e.pots.reduce((a, q) => a + q.amount, 0), main + (e.contested ? 600 : 50)); hold('out', new Set(prev?.players.filter(q => q.out).map(q => q.seat)), main + 2000);
        soon(main + 30, () => sound.play('win', { big: e.contested })); if (events.some(x => x.t === 'bust')) soon(main + 2050, () => sound.play('out')); break;
      }
      case 'show': sound.play('flip', { pan: pan(e.seat) }); break;
    }
  }
}
const shown = s => new Map((s?.players || []).map(p => [p.seat, p.hand]));

function react(e) {
  const r = reaction(e.id); if (!r) return;
  const from = body.dataset.screen === 'game' ? plates.get(e.seat)?.el.querySelector('.pic') : $(`[data-screen=${body.dataset.screen}] [data-who="${e.seat}"] .pic`);
  if (!from) return;
  const b = from.getBoundingClientRect(), layer = body.dataset.screen === 'game' ? $('#pops') : body;
  r.style.position = 'fixed'; layer.append(r);
  const x = Math.min(innerWidth * .95 - r.offsetWidth, Math.max(innerWidth * .05, b.left + b.width * .3)), y = b.top - r.offsetHeight * .75;
  r.style.transform = `translate(${x}px,${y < innerHeight * .05 ? b.bottom : y}px)`;
  sound.play('react'); setTimeout(() => r.remove(), 2600);
}

/* ---------- the sign ---------- */
let flash = null, signKey = '';
function shout(kind, line, sub, ms) { clearTimeout(flash?.timer); flash = { kind, line, sub: sub ? [sub] : [], timer: setTimeout(() => { flash = null; draw(); }, ms) }; }
function winners(results) {
  const total = new Map(); for (const r of results) for (const w of r.winners) total.set(w.seat, (total.get(w.seat) || 0) + w.amount);
  const seats = [...total.keys()].sort((a, b) => total.get(b) - total.get(a)), main = results.find(r => r.winners.some(w => w.seat === seats[0]));
  return { total, seats, main };
}
function speech() {
  const T = S.table, say = SAY[world];
  const results = 'results' in held ? held.results.value : T.results;
  if (results?.length) {
    const { total, seats, main } = winners(results), nm = s => by(s)?.name || 'Someone who left', sub = [];
    const split = main.winners.length > 1, who = split ? main.winners.map(w => w.seat) : [seats[0]];
    const line = !split ? `${nm(seats[0])} wins ${num(total.get(seats[0]))}` : who.length < 4 ? `${names(who.map(nm))} split ${num(main.amount)}` : `${who.length} players split ${num(main.amount)}`;
    sub.push(main.name || 'Everyone else folded');
    return { kind: 'win', line, sub, who };
  }
  if (results) return { kind: 'note', line: 'Everybody folded', sub: ['No pot this time'] };      // big blind left alone with no small blind
  if (flash && !(flash.kind === 'deal' && T.turn != null)) return flash;
  const p = T.turn != null && by(T.turn);
  if (p) {
    if (p.away) return { kind: 'turn', line: `${p.name} is away`, sub: ['Playing on without them'] };
    const call = Math.min(p.chips, Math.max(0, ...S.players.map(q => q.bet)) - p.bet);
    return { kind: 'turn', line: say.turn(p.name), sub: [call > 0 ? `${num(call)} to call` : 'Check or bet'] };
  }
  if (T.step === 'idle' || S.players.filter(q => q.dealt).length < 2) return { kind: 'note', line: 'Waiting for players', sub: ['The next hand needs two with chips'] };
  return null;      // between moments: leave the last words up
}
function drawSign() {
  const w = speech(); if (!w) return;
  const key = JSON.stringify([w.kind, w.line, w.sub, w.who, world]); if (key === signKey) return; signKey = key;
  const e = $('#sign'), old = e.dataset.kind; e.dataset.kind = w.kind;
  e.classList.toggle('loud', w.kind === 'loud'); e.classList.toggle('win', w.kind === 'win'); e.classList.add('on');
  e.querySelector('.who').replaceChildren(...(w.who || []).slice(0, 3).map(s => portrait(by(s), world)).filter(Boolean));
  set(e.querySelector('.line'), w.line); e.querySelector('.sub').replaceChildren(...w.sub.map(s => h('div', '', s)));
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize), max = (w.who ? 7.2 : 8.6) * rem;
  fit(e.querySelector('.line'), max, .45); for (const d of e.querySelectorAll('.sub div')) fit(d, max, .6);
  if (w.kind !== old || w.kind !== 'turn') { e.classList.remove('drop', 'swing'); void e.offsetWidth; e.classList.add(w.kind === 'win' || w.kind === 'loud' ? 'drop' : 'swing'); }
}

/* ---------- name plates ---------- */
const plates = new Map(), last = new Map();
const ACT = { fold: () => 'Fold', check: () => 'Check', call: l => `Call ${num(l.to)}`, bet: l => `Bet ${num(l.to)}`, raise: l => `Raise to ${num(l.to)}` };
function plate(p) {
  let o = plates.get(p.seat);
  const id = `${p.name}|${p.face}`;
  if (o && o.id === id) return o;
  o?.el.remove(); o?.bet.remove();
  const el = h('div', 'plate'), inner = h('div', 'in'), bodyEl = h('div', 'body'), pic = portrait(p, world), secs = h('div', 'secs');
  pic.append(secs); const name = h('div', 'name', p.name), chips = h('div', 'chips'), tag = h('div', 'tag'), bet = h('div', 'bet');
  bodyEl.append(name, chips); inner.append(pic, bodyEl, tag); el.append(inner); $('#plates').append(el); $('#bets').append(bet); fit(name, null, .82);
  o = { id, el, name, chips, tag, bet, secs, run: pic.querySelector('.run'), value: null }; plates.set(p.seat, o);
  return o;
}
function count(o, to) {      // chips tick up or down to their new number
  if (o.value === null || still.matches || o.value === to) { o.value = to; o.target = to; return set(o.chips, num(to)); }
  if (o.target === to) return;
  o.target = to; const from = o.value, t0 = performance.now(), ms = 650;
  const step = t => { if (o.target !== to) return; const k = Math.min(1, (t - t0) / ms), e = 1 - (1 - k) ** 3; o.value = k === 1 ? to : Math.round((from + (to - from) * e) / 5) * 5; set(o.chips, num(o.value)); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function drawPlates() {
  const T = S.table, seen = new Set(), results = 'results' in held ? held.results.value : T.results, won = results ? winners(results).total : new Map();
  for (const p of S.players) {
    seen.add(p.seat); const o = plate(p), hand = ('hands' in held ? held.hands.value.get(p.seat) : p.hand)?.split(',')[0], out = 'out' in held ? held.out.value.has(p.seat) : p.out;
    count(o, held.chips?.value.get(p.seat) ?? p.chips);
    const turn = T.turn === p.seat, sitting = !p.dealt && !out;
    let tag = '', hot = false, show = null;
    if (out) tag = p.place ? `Out in ${nth(p.place)}` : 'Out of chips';
    else if (won.has(p.seat)) { tag = `+${num(won.get(p.seat))}`; if (hand) show = p.cards; }
    else if (p.allIn) { tag = hand || 'All in'; hot = true; if (hand) show = p.cards; }
    else if (hand) { tag = hand; show = p.cards; }
    else if (p.folded) tag = 'Fold';
    else if (turn) tag = '';
    else if (p.last && !T.results) tag = p.last.allIn ? 'All in' : ACT[p.last.kind]?.(p.last) || '';
    if (!out && !tag && (p.away || !p.online)) tag = p.online ? 'Away' : 'Phone offline';
    if (!out && !tag && sitting && T.step !== 'idle') tag = 'Next hand';
    const tagKey = (show || []).join() + tag;
    if (o.tag.dataset.key !== tagKey) { o.tag.dataset.key = tagKey; o.tag.replaceChildren(...(show || []).map(index), ...(tag ? [document.createTextNode(tag)] : [])); o.tag.classList.remove('pop'); void o.tag.offsetWidth; o.tag.classList.add('pop'); }
    o.tag.classList.toggle('hot', hot);
    const c = o.el.classList; c.toggle('turn', turn); c.toggle('folded', (p.folded || sitting) && !out && !won.has(p.seat)); c.toggle('out', out); c.toggle('away', p.away || !p.online); c.toggle('win', won.has(p.seat));
    if (!turn) c.remove('late');
    o.bet.hidden = !p.bet; if (p.bet) set(o.bet, num(p.bet));
  }
  for (const [s, o] of plates) if (!seen.has(s)) { o.el.remove(); o.bet.remove(); plates.delete(s); last.delete(s); }
  sizes = null;
}

/* Plates sit at the table's anchors, pushed clear of the board, of each other and of the screen edge. */
let sizes = null;
const tabs = Array.from({ length: 5 }, () => { const e = h('div', 'tab'); e.hidden = true; $('#bets').append(e); return e; });
function drawTabs() {
  const board = held.board ? held.board.value : S.table.board;
  tabs.forEach((e, i) => { const c = (body.classList.contains('flat') || table && ready && S.players.some(p => p.cards)) && board[i]; e.hidden = !c; if (c && e.dataset.c !== c) { e.dataset.c = c; e.replaceChildren(index(c)); } });
}
const potEl = $('#pot');
function place() {
  if (!S?.table || body.dataset.screen !== 'game') return;
  const A = anchors(), W = innerWidth, H = innerHeight, u = Math.min(W / 1920, H / 1080), mx = 58 * u, my = 40 * u;
  sizes ??= new Map([...plates].map(([s, o]) => { const e = o.el.firstChild; return [s, { w: e.offsetWidth, h: e.offsetHeight + 26 * u, big: 1.04 }]; }));
  const at = feltMap(A), boxes = [], pad = 8 * u;
  if (at) {
    const { size, gap, z, tilt } = plan.BOARD, b = cardBox(at, 0, z, gap * 4 + CARD.w * size, size, tilt); b.b += 62 * u; boxes.push(b);
    for (const [s] of plates) { const [x, cz] = plan.SEATS[s].cards; const q = cardBox(at, x, cz, plan.SHOWN_SPAN.w, plan.SHOWN_SPAN.h / CARD.h, plan.SHOWN_SPAN.tilt); q.seat = s; boxes.push(q); }
    tabs.forEach((e, i) => { const p = at((i - 2) * gap, z + CARD.h * size / 2); e.style.transform = `translate(${p.x.toFixed(1)}px,${(p.y + 5 * u).toFixed(1)}px) translate(-50%,0)`; });
  } else {
    boxes.push({ l: W / 2 - 400 * u, r: W / 2 + 400 * u, t: A.board.y - 60 * u, b: A.board.y + 110 * u });
    if (!table) tabs.forEach((e, i) => { e.style.transform = `translate(${(W / 2 + (i - 2) * 158 * u).toFixed(1)}px,${(A.board.y + 25 * u).toFixed(1)}px) translate(-50%,-50%)`; });      // no 3D: the board is drawn big and plain
  }
  const items = [], sign = 168 * u;
  for (const [s, o] of plates) {
    const a = A.find(q => q.seat === s), z = sizes.get(s); if (!a || !z) continue;
    items.push({ s, o, a, x: a.x, y: a.y, w: z.w * z.big / 2, h: z.h * z.big / 2, z });
  }
  const inside = i => { i.x = Math.max(mx + i.w, Math.min(W - mx - i.w, i.x)); i.y = Math.max((Math.abs(i.x - W / 2) < 400 * u + i.w ? sign : my) + i.h, Math.min(H - my - i.h, i.y)); };
  for (let k = 0; k < 8; k++) {
    for (const i of items) {
      inside(i);
      for (const b of boxes) {
        const cx = (b.l + b.r) / 2, cy = (b.t + b.b) / 2, ox = i.w + (b.r - b.l) / 2 + pad - Math.abs(i.x - cx), oy = i.h + (b.b - b.t) / 2 + pad - Math.abs(i.y - cy);
        if (ox <= 0 || oy <= 0) continue;
        const nx = i.x + Math.sign(i.x - cx || 1) * ox, up = [0, 1, 7].includes(i.s) ? 1 : -1;      // the near seats make room downwards, the rest upwards
       
        if (ox < oy && nx - i.w >= mx && nx + i.w <= W - mx) i.x = nx; else i.y = up < 0 ? cy - (b.b - b.t) / 2 - pad - i.h : cy + (b.b - b.t) / 2 + pad + i.h;
      }
    }
    for (let m = 0; m < items.length; m++) for (let n = m + 1; n < items.length; n++) {
      const a = items[m], b = items[n], ox = a.w + b.w + 10 * u - Math.abs(a.x - b.x), oy = a.h + b.h + 6 * u - Math.abs(a.y - b.y);
      if (ox <= 0 || oy <= 0) continue;
      if (ox < oy * 1.6) { const d = Math.sign(a.x - b.x || 1) * ox / 2; a.x += d; b.x -= d; } else { const d = Math.sign(a.y - b.y || 1) * oy / 2; a.y += d; b.y -= d; }
    }
  }
  for (const i of items) {
    inside(i);
    const p = last.get(i.s), side = i.y > H * .6 ? 'bottom' : 'top';
    if (i.o.el.dataset.side !== side) i.o.el.dataset.side = side;
    i.o.el.classList.toggle('right', i.x > W * .6);
    if (!p || Math.abs(p.x - i.x) + Math.abs(p.y - i.y) > .3) { i.o.el.style.transform = `translate(${i.x.toFixed(1)}px,${i.y.toFixed(1)}px) translate(-50%,-50%)`; last.set(i.s, { x: i.x, y: i.y }); }
    const b = i.a.bet; if (b && !i.o.bet.hidden) i.o.bet.style.transform = `translate(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px) translate(-50%,-50%)`;
  }
  scene = { A, at, boxes, u };
  if (A.pot) potEl.style.transform = `translate(${(A.pot.x - 46 * u).toFixed(1)}px,${A.pot.y.toFixed(1)}px) translate(0,-50%)`;
}

/* ---------- chat ---------- */
let scene = null;
const box = (e, pad = 0) => { const b = e.getBoundingClientRect(); return { l: b.left - pad, r: b.right + pad, t: b.top - pad, b: b.bottom + pad }; };
// everything at the table that a speech bubble must not cover (hard), and what it would rather not (soft)
function keepOff() {
  const hard = [], soft = [], own = new Map(); if (!scene) return { hard, soft, own };
  const { A, at, boxes, u } = scene, W = innerWidth, around = (p, w, h, dx = 0) => ({ l: p.x - w * u + dx * u, r: p.x + w * u + dx * u, t: p.y - h * u, b: p.y + h * u });
  const sign = box($('#sign .board')); hard.push({ l: Math.min(sign.l, W / 2 - 460 * u), r: Math.max(sign.r, W / 2 + 460 * u), t: 0, b: Math.max(sign.b, 196 * u) });
  for (const e of [$('#join'), $('#level'), $('#mute'), $('#wake'), $('#lost'), $('#paused > div'), potEl]) if (!e.closest('[hidden]')) hard.push(box(e, 4 * u));
  hard.push(around(A.board, 400, 130)); if (A.pot) hard.push(around(A.pot, 140, 30, 90));
  for (const b of boxes) { const p = by(b.seat); (b.seat == null || p?.dealt && !p.folded ? hard : soft).push(b); }
  for (const [s, o] of plates) {
    const plateBox = box(o.el.firstChild); plateBox.seat = s; own.set(s, plateBox); hard.push(plateBox);
    // the last action hangs off the edge that faces the table, and comes and goes
    const low = o.el.dataset.side === 'bottom'; soft.push({ seat: s, l: plateBox.l, r: plateBox.r, t: plateBox.t - (low ? 32 * u : 0), b: plateBox.b + (low ? 0 : 32 * u) });
    if (o.tag.textContent) { const g = box(o.tag); g.seat = s; g.tag = true; hard.push(g); }
    const a = A.find(q => q.seat === s), p = by(s); if (a?.bet && p && !p.out) (p.bet ? hard : soft).push(around(a.bet, 78, 26));
    if (at && plan.SEATS[s].stack) soft.push(around(at(...plan.SEATS[s].stack), 95, 70));
  }
  return { hard, soft, own };
}
const talk = createTalk({ layer: $('#talk'), feeds: { lobby: $('#lobby .feed'), podium: $('#podium .feed') }, sound, now: {
  get screen() { return body.dataset.screen; }, get world() { return world; }, player: s => by(s), plate: s => plates.has(s), room: keepOff,
} });

/* ---------- drawing each screen ---------- */
function drawGame() {
  const T = S.table; if (!T) return;
  drawPlates(); drawTabs(); drawSign();
  const pot = held.pot ? held.pot.value : T.pot, side = !held.pot && T.pots.length > 1 && T.pots.reduce((a, p) => a + p.amount, 0) === pot ? T.pots : [];
  potEl.hidden = !pot; set(potEl.querySelector('b'), num(pot));
  const ul = potEl.querySelector('ul'), key = side.map(p => p.amount).join();
  if (ul.dataset.key !== key) { ul.dataset.key = key; ul.replaceChildren(...side.map((p, i) => h('li', '', `${i ? side.length > 2 ? `Side ${i}` : 'Side' : 'Main'} ${num(p.amount)}`))); }
  set($('#join .url'), `Join at ${S.join?.short || location.host}`); set($('#join .code'), S.code);
  $('#level span').hidden = S.ending; $('#level em').hidden = !S.ending;
  set($('#level b'), `Blinds ${num(T.sb)} / ${num(T.bb)}`); clockText();
  $('#paused').hidden = !S.paused; if (S.paused) set($('#paused p'), `${vip()} can carry on from their phone`);
  place();
}
const vip = () => S.players.find(p => p.vip)?.name || 'The VIP';
function clockText() {
  const n = S?.table?.nextBlinds; if (!S?.table) return;
  const ms = n ? Math.max(0, n.at - (S.paused ? S.now : now())) : 0, s = Math.ceil(ms / 1000);
  set($('#level span'), !n ? 'Blinds stay put' : s > 0 ? `${num(n.sb)} / ${num(n.bb)} in ${s / 60 | 0}:${String(s % 60).padStart(2, '0')}` : `${num(n.sb)} / ${num(n.bb)} next hand`);
}

const arrived = [];
function drawLobby() {
  const J = S.join || {}; const url = $('.goto .url');
  if (url.textContent !== J.short) { set(url, J.short || location.host); }
  const code = $('.ticket .code'); if (code.dataset.code !== S.code) { code.dataset.code = S.code; code.replaceChildren(...[...S.code].map(c => h('span', '', c))); }
  const qr = $('.qr'); if (J.qr && qr.dataset.for !== J.url + S.code) { qr.dataset.for = J.url + S.code; qr.innerHTML = J.qr; }
  // whoever is here comes first, in the order they walked in
  for (let i = arrived.length; i--;) if (!by(arrived[i])) arrived.splice(i, 1);
  for (const p of S.players) if (!arrived.includes(p.seat)) arrived.push(p.seat);
  const list = $('.seats');
  while (list.children.length < 8) list.append(h('li'));
  for (let i = 0; i < 8; i++) {
    const li = list.children[i], p = by(arrived[i]), key = p ? [p.seat, p.name, p.face].join('|') : 'free';
    if (li.dataset.key !== key) {
      const isNew = p && li.dataset.key === 'free'; li.dataset.key = key; li.className = p ? isNew ? 'new' : '' : 'free'; li.dataset.who = p ? p.seat : '';
      li.replaceChildren(portrait(p, world), h('div', 'nm', p ? p.name : 'Open seat'), h('div', 'note'));
    }
    set(li.lastChild, !p ? '' : p.vip ? 'VIP' : p.bot ? 'Computer' : p.online ? '' : 'Phone offline');
  }
  const s = S.setup, terms = [WORLDS[s.world], `${num(s.chips)} chips each`, s.rebuy ? 'Buy back in any time' : `Blinds up every ${MINUTES[s.speed]} minutes`]; if (S.watchers) terms.push(`${S.watchers} watching`);
  const e = $('.terms'), key = terms.join(); if (e.dataset.key !== key) { e.dataset.key = key; e.replaceChildren(...terms.map(t => h('span', '', t))); }
  const w = $('.waiting'); set(w, !S.players.length ? 'First one in runs the game' : S.players.length < 2 ? 'One more player and you can start' : `Waiting for ${vip()} to press Everybody's in`);
  fit(url, null, .5); fit($('.ticket .code'), $('.goto').clientWidth, .4); fit(w, null, .6); for (const n of list.querySelectorAll('.nm')) fit(n, null, .7);
}

// called early with chips still spread about: count them. One player left holding everything is an ordinary win.
const tally = createCount({ root: $('#podium'), sound, still });
const counting = () => S.early && !!S.podium?.length && (S.podium.some(p => p.net != null) || S.podium.filter(p => p.chips > 0).length > 1);
function drawPodium() {
  const P = S.podium || [], key = JSON.stringify([P, world, S.early]), e = $('#podium');
  set(e.querySelector('.again'), `${vip()} can deal another game`);
  if (e.dataset.key !== key && counting()) { e.dataset.key = key; e.querySelector('.steps').replaceChildren(); e.querySelector('.rest').replaceChildren(); tally.build(P, world, began); }
  else if (e.dataset.key !== key) {
    tally.stop(); e.dataset.key = key; set(e.querySelector('h2'), P[0] ? `${P[0].name} wins the night` : 'Good game');
    e.querySelector('.steps').replaceChildren(...P.slice(0, 3).map((p, i) => {
      const d = h('div', `step p${i + 1}`), slab = h('div', 'slab'); d.dataset.who = p.seat;
      slab.append(h('div', 'nm', p.name), h('div', 'ch', `${num(p.chips)} chips`), h('div', 'pl', ['Winner', 'Second', 'Third'][i])); d.append(portrait(p, world), slab); return d;
    }));
    e.querySelector('.rest').replaceChildren(...P.slice(3).map(p => h('span', '', `${nth(p.place)} ${p.name}`)));
    fit(e.querySelector('h2'), innerWidth * .74, .5); for (const n of e.querySelectorAll('.nm')) fit(n, null, .6);
  }
}
function draw() {
  if (!S) return;
  if (S.phase !== 'playing') $('#paused').hidden = true;
  ({ lobby: drawLobby, playing: drawGame, podium: drawPodium })[S.phase]?.();
}

/* ---------- the clock on whoever's turn it is ---------- */
let turnKey = '', lastSec = 0;
function tick() {
  requestAnimationFrame(tick);
  if (!S?.table || body.dataset.screen !== 'game') return;
  if (!table || !ready) place();
  const T = S.table, o = T.turn != null && plates.get(T.turn);
  const key = o ? `${T.handNo}|${T.street}|${T.turn}|${T.clock?.total}|${S.players.reduce((a, p) => a + p.bet, 0)}` : '';
  if (key !== turnKey) { turnKey = key; lastSec = 0; if (o && !by(T.turn).bot && !by(T.turn).away) sound.play('turn'); }
  if (!o || !T.clock || by(T.turn).bot) { if (o) o.run.style.strokeDashoffset = 0; return; }
  const ms = Math.max(0, T.clock.ends - (S.paused ? S.now : now())), secs = Math.ceil(ms / 1000);
  o.run.style.strokeDashoffset = (100 * (1 - Math.min(1, ms / T.clock.total))).toFixed(2);
  const late = secs <= 5 && !S.paused; o.el.classList.toggle('late', late);
  if (late && secs !== lastSec) { lastSec = secs; set(o.secs, secs); if (secs) sound.play('tick', { last: secs < 3 }); }
}
setInterval(clockText, 500);

/* ---------- buttons ---------- */
async function awake() {
  $('#wake').hidden = true;
  sound.unlock();
  try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { /* fine in a window */ }
  try { await navigator.wakeLock?.request('screen'); } catch { /* the TV may dim */ }
}
$('#open').addEventListener('click', () => { awake(); join(); });
$('#mute').addEventListener('click', e => { e.stopPropagation(); sound.mute(); e.currentTarget.blur(); });
sound.onMute(m => { $('#mute').classList.toggle('muted', m); $('#mute').setAttribute('aria-label', m ? 'Turn sound on' : 'Turn sound off'); });
addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'm' || e.key === 'M') return sound.mute();
  if (!$('#wake').hidden) awake();
});
addEventListener('pointerdown', () => { if (!$('#wake').hidden) awake(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && link) navigator.wakeLock?.request('screen').catch(() => {}); });
addEventListener('resize', () => { signKey = ''; sizes = null; delete $('#podium').dataset.key; draw(); });

body.dataset.world = world;
await Promise.race([loadFaces(), new Promise(r => setTimeout(r, 2000))]);
if (room) { body.dataset.screen = 'wait'; $('#wake').hidden = false; join(); } else $('#open').focus({ focusVisible: false });
document.fonts.ready.then(() => { signKey = ''; sizes = null; draw(); });
tick(); loadTable();
if (new URLSearchParams(location.search).has('mock')) window.tv = { state, chat: m => talk.hear(m), keepOff, S: () => S, table: () => table };
