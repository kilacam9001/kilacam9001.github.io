// The phone: one player's cards and buttons. Everything shown comes from the server's `state`; see party/PROTOCOL.md.
import { connect } from './net.js';
import { h, setText, fit, store, sheet, closeSheet, sheetId, ask, warm, cardName, drawCard, FACES, loadFaces, portrait } from './play-ui.js';
import { stayAwake, letSleep } from './play-awake.js';
import { startChat, chatLines, chatButton, chatRefused, chatNotice, chatOpen, closeChat, forgetChat, chatOnline, chatTurn, chatSecs } from './play-chat.js';
import { money, ladder, nearest, stepAt, picks, betLabel, clampBet } from './play-bets.js';

const $app = document.getElementById('app'), $net = document.getElementById('net'), $say = document.getElementById('say');
const WORLDS = [['skyline', 'Skyline', 'Penthouse at night'], ['riviera', 'Riviera', 'Terrace by the sea'], ['saloon', 'Saloon', 'Frontier at dusk'], ['nightclub', 'Nightclub', 'Table above the dance floor']];
const REACTIONS = [['nice', 'Nice'], ['haha', 'Haha'], ['ouch', 'Ouch'], ['bluff', 'Bluff'], ['hurry', 'Hurry'], ['cheers', 'Cheers']];
const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
const GUARD = 450;      // ms after your turn arrives before a press counts, so a tap meant for something else cannot fold

let link = null, S = null, skew = 0, online = false, view = null, V = {};
let me = { code: '', name: '', face: '' }, key = null;
let swapped = false, peek = false, lockN = null, litAt = 0, lastAct = null, pre = null, reactAt = 0, runout = false, handHold = 0;
let always = !!store.get('always'), buzz = store.get('buzz') !== false;

const send = m => link?.send(m);
const player = seat => S?.players.find(p => p.seat === seat);
const mine = () => player(S?.you?.seat);
const vibrate = p => { if (buzz) try { navigator.vibrate?.(p); } catch { /* not on this phone */ } };
const say = t => { $say.textContent = ''; setTimeout(() => { $say.textContent = t; }, 30); };
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);

// ---- connection
function join() {
  swapped = false;
  link?.close?.();
  online = false;
  let live = true;
  const mineOnly = fn => (...a) => { if (live) fn(...a); };
  const l = connect({
    hello: () => ({ t: 'join', code: me.code, name: me.name, face: me.face, ...(key ? { key } : {}) }),
    on: {
      joined: mineOnly(m => {
        key = m.key; me.code = m.code || me.code;
        store.set('room:' + me.code, { key, at: Date.now() }); store.set('me', me); store.set('last', me.code);
        history.replaceState(history.state, '', location.pathname + '?code=' + me.code);
        lockN = null;
      }),
      state: mineOnly((m, ev) => onState(m, ev || [])),
      chat: mineOnly(m => chatLines(m, me.code)),
      waiting: mineOnly(m => waitView(m.name)),
      error: mineOnly(m => onError(m)),
      status: mineOnly(s => onStatus(s)),
    },
  });
  link = { send: m => l.send(m), close: () => { live = false; l.stop(); } };
}

function onStatus(s) {
  online = s === 'open';
  if (!online) { lockN = null; if (['raise', 'sure'].includes(sheetId())) closeSheet(); }
  if (S) showNet();
}
function showNet() {
  $net.hidden = online || !S;
  setText($net, 'Lost the connection. Getting you back in.');
  document.body.classList.toggle('offline', !online); chatOnline(online);
}

function onError(m) {
  if (m.code === 'bad') { lockN = null; if (S) { render([]); toast(m.text); } else joinView({ form: m.text }); return; }
  if (m.code === 'slow') { if (!chatRefused(m.text)) toast(m.text); return; }
  if (m.code === 'replaced') {
    closeChat(); link.close(); letSleep(); S = null; closeSheet(); $net.hidden = true;
    return blank('Playing on another phone', m.text || 'You opened your seat somewhere else.', 'Play here instead', () => { blank('Getting your seat back', ''); join(); stayAwake(); });
  }
  if (!['noroom', 'kicked', 'name'].includes(m.code)) return toast(m.text);
  forgetChat(); link.close(); letSleep(); S = null; closeSheet(); $net.hidden = true;
  if (m.code !== 'name') { store.del('room:' + me.code); store.del('last'); key = null; }
  joinView(m.code === 'noroom' ? { code: m.text } : m.code === 'name' ? { name: m.text } : { form: m.text });
}

let toastTimer;
function toast(text) {
  document.querySelector('.toast')?.remove();
  document.querySelector('.pop')?.remove();
  if (!text || chatNotice(text)) return;
  const t = h('div', { class: 'toast', role: 'status', text });
  document.body.append(t); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), 3200);
}

function onState(state, events) {
  const first = !S;
  S = state; skew = S.now - Date.now(); online = true; showNet();
  const w = WORLDS.some(x => x[0] === S.setup.world) ? S.setup.world : 'skyline';
  if (document.body.dataset.world !== w) setWorld(w);
  document.querySelector('.toast.wait')?.remove();
  for (const e of events) {
    if (e.t === 'hand') runout = false;
    if (e.t === 'reveal' && e.runout) runout = true;
    // the TV is still turning these cards over: let it finish before naming the new hand
    if (e.t === 'street') handHold = performance.now() + (runout ? { flop: 2200, turn: 2700, river: 3200 } : { flop: 1500, turn: 1200, river: 1300 })[e.street];
  }
  render(first ? [] : events);
  if (!first && S.phase === 'playing' && !!S.ending !== wasEnding) {
    const t = S.ending ? 'This is the last hand. The final count comes next.' : 'Not the last hand after all. The game goes on.';
    if (!sheetId()) toast(t);
    say(t);
  }
  wasEnding = !!S.ending;
}
let wasEnding = false;

// a new message shows for a moment under the top bar. Never while you have a bet to make or a result to read, and it cannot be pressed.
let popTimer;
function pop(l) {
  if (!S || sheetId() || document.hidden || (view === 'play' && (S.you.act || S.table?.results))) return;
  document.querySelector('.pop')?.remove();
  const t = h('div', { class: 'pop' }, portrait(l.face, l.name), h('p', {}, h('b', { text: l.name }), h('span', { text: l.text })));
  document.body.append(t); clearTimeout(popTimer); popTimer = setTimeout(() => t.remove(), 4000);
}

function setWorld(w) {
  document.body.dataset.world = w; warm(w);
  requestAnimationFrame(() => {
    const m = document.querySelector('meta[name=theme-color]');
    m.content = getComputedStyle(document.body).getPropertyValue('--edge').trim() || '#000';
  });
}

function render(events) {
  const want = S.phase === 'lobby' ? 'lobby' : S.phase === 'podium' ? 'podium' : 'play';
  if (want !== view) { closeSheet(); ({ lobby: lobbyView, podium: podiumView, play: playView })[want](); }
  ({ lobby: lobbyUpdate, podium: podiumUpdate, play: playUpdate })[want](events);
  if (view !== 'play') chatTurn('');
  if (sheetId() === 'menu') menuUpdate();
  if (sheetId() === 'end') endUpdate();
  if (sheetId() === 'faces') facesUpdate();
  knock();
}

function mount(name, ...kids) {
  view = document.body.dataset.view = name; V = {}; turnOn(false); document.body.classList.remove('won');
  document.title = 'Riverhouse';
  const el = h('main', { class: 'view ' + name }, kids);
  for (const x of document.querySelectorAll('.toast,.pop')) if (name !== 'lobby') x.remove();
  $app.replaceChildren(el); $app.inert = chatOpen();
  return el;
}
function blank(title, text, btn, go) {
  mount('blank', h('h1', { text: title }), text && h('p', { text }), btn && h('button', { class: 'btn main', type: 'button', text: btn, onclick: go }));
}

// ---- coming back without the key (another phone, or a cleared one): whoever runs the game has to say it is really you
function waitView(name) {
  forgetChat(); closeSheet(); S = null; $net.hidden = true;
  blank(`Is that you, ${name}?`, `${name} already has a seat, so the VIP has to let you in. Ask them to look at their phone.`, 'Use a different name', () => { link.close(); letSleep(); joinView(); });
  say('Waiting for the VIP to let you in.');
}
// the VIP's side of it. Never on top of a bet, and the seat stays put until they answer
let knocked = 0, later = 0, laterT;
function knock() {
  const a = S?.you.asks?.[0];
  if (!a) { if (sheetId() === 'knock') closeSheet(); return; }
  if (S.you.act) { if (sheetId() === 'knock') { later = 0; closeSheet(); later = 0; } return; }
  if (sheetId() === 'knock' && knocked === a.n) return;
  if (chatOpen()) { if (knocked !== a.n) { knocked = a.n; chatNotice(`${a.name} wants back in. Close the chat to answer.`); } return; }
  if (sheetId() && sheetId() !== 'knock' || performance.now() < later) return;
  const reply = ok => { answered = true; closeSheet(); send({ t: 'admit', seat: a.seat, n: a.n, ok }); };
  let answered = false;
  sheet('knock', `Let ${a.name} back in?`, [
    h('h2', { text: `Let ${a.name} back in?` }),
    h('p', { text: `Someone on another phone says they\u2019re ${a.name}. They\u2019d get ${a.name}\u2019s seat, chips and cards, so check it\u2019s really them.` }),
    h('div', { class: 'pair' }, h('button', { type: 'button', class: 'btn ghost', text: 'Not them', onclick: () => reply(false) }), h('button', { type: 'button', class: 'btn main', text: 'Let them in', onclick: () => reply(true) }))],
    { onclose: () => { if (!answered) { later = performance.now() + 15000; clearTimeout(laterT); laterT = setTimeout(knock, 15100); } } });
  if (knocked !== a.n) { knocked = a.n; vibrate(60); say(`${a.name} wants back in.`); }
}

// ---- join
function faceGrid(sel, taken, pick) {
  const grid = h('div', { class: 'faces', role: 'radiogroup', 'aria-label': 'Character' });
  for (const f of FACES) {
    const by = taken[f.id];
    grid.append(h('button', {
      type: 'button', role: 'radio', class: 'pick', 'aria-checked': String(f.id === sel), 'data-id': f.id, disabled: !!by,
      'aria-label': by ? `${f.name}, taken by ${by}` : f.name, onclick: () => pick(f.id),
    }, portrait(f.id), h('small', { text: by ? by : f.name.replace(/^The /, '') })));
  }
  return grid;
}

function joinView(err = {}) {
  const el = mount('join');
  if (!FACES.some(f => f.id === me.face)) me.face = FACES[Math.random() * FACES.length | 0].id;
  const hero = h('div', { class: 'hero' });
  const field = (id, label, value, attrs, msg) => {
    const input = h('input', { id, name: id, value, autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-describedby': id + '-e', 'aria-invalid': msg ? 'true' : null, ...attrs });
    const e = h('p', { id: id + '-e', class: 'err', text: msg || '', role: msg ? 'alert' : null });
    return { input, e, box: h('div', { class: 'field f-' + id }, h('label', { for: id, text: label }), input, e) };
  };
  const code = field('code', 'Room code', me.code, { autocapitalize: 'characters', maxlength: 8, enterkeyhint: 'next', placeholder: 'On the TV' }, err.code);
  const name = field('name', 'Your name', me.name, { autocapitalize: 'words', maxlength: 12, enterkeyhint: 'go', placeholder: 'Up to 12 letters' }, err.name);
  const fail = (f, t) => { setText(f.e, t); f.input.setAttribute('aria-invalid', t ? 'true' : 'false'); };
  code.input.addEventListener('input', () => { const v = code.input.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4); if (v !== code.input.value) code.input.value = v; fail(code, ''); if (v.length === 4 && !name.input.value) name.input.focus(); });
  name.input.addEventListener('input', () => fail(name, ''));
  const showHero = () => { const f = FACES.find(x => x.id === me.face); hero.replaceChildren(portrait(me.face), h('p', { text: f?.name || '' })); };
  const grid = faceGrid(me.face, {}, id => {
    me.face = id; showHero();
    for (const b of grid.children) b.setAttribute('aria-checked', String(b.dataset.id === id));
  });
  const go = h('button', { class: 'btn main big', type: 'submit', text: 'Join the table' });
  const form = h('form', { novalidate: true, onsubmit: e => {
    e.preventDefault();
    const c = code.input.value.toUpperCase().trim(), n = name.input.value.replace(/\s+/g, ' ').trim();
    if (c.length !== 4) { fail(code, 'Type the four letters shown on the TV.'); code.input.focus(); return; }
    if (!n) { fail(name, 'Type a name so people know it\u2019s you.'); name.input.focus(); return; }
    if (c !== me.code) key = null;
    me.code = c; me.name = n; key ||= store.get('room:' + c)?.key || null;
    document.activeElement?.blur?.();
    go.disabled = true; setText(go, 'Joining');
    setTimeout(() => { if (view === 'join' && go.isConnected && go.disabled) { go.disabled = false; setText(go, 'Join the table'); setText(bad, 'No answer yet. Put this phone on the same Wi-Fi as the computer on the TV, and turn off any VPN.'); } }, 6000);
    join(); stayAwake();
  } });
  const bad = h('p', { class: 'err', role: 'alert', text: err.form || '' });
  showHero();
  form.append(
    h('div', { class: 'scroll' },
      h('h1', { text: 'Riverhouse' }),
      h('div', { class: 'who' }, hero, h('div', { class: 'fields' }, code.box, name.box)),
      h('h2', { text: 'Pick your character' }), grid),
    h('div', { class: 'foot' }, bad, go));
  el.append(form);
  if (err.code) code.input.focus(); else if (err.name) name.input.focus();
}

// ---- lobby
function seg(label, value, opts, pick, cls = '') {
  return h('fieldset', { class: 'seg ' + cls }, h('legend', { text: label }),
    h('div', { class: 'segrow' }, opts.map(([v, t, sub]) => h('button', { type: 'button', 'aria-pressed': String(v === value), onclick: () => pick(v) }, h('span', { text: t }), sub && h('small', { text: sub })))));
}
function rooms(value) {
  return h('div', { class: 'rooms', role: 'group', 'aria-label': 'Room' }, WORLDS.map(([id, name, sub], i) => {
    const pic = h('i', { class: 'pic' }); pic.style.backgroundPositionX = i * 100 / 3 + '%';
    return h('button', { type: 'button', class: 'roomcard', 'data-room': id, 'aria-pressed': String(id === value), 'aria-label': `${name}. ${sub}`, onclick: () => send({ t: 'setup', world: id }) }, pic, h('b', { text: name }));
  }));
}
function people(canRemove, confirmFirst) {
  return h('ul', { class: 'people' }, S.players.map(p => h('li', { class: p.online || p.bot ? '' : 'gone' },
    portrait(p.face, p.name),
    h('span', { class: 'nm' }, h('b', { text: p.name }), h('small', { text: p.seat === S.you.seat ? 'You' : p.bot ? 'Computer player' : !p.online ? 'Phone asleep' : p.vip ? 'Runs the game' : 'Ready' })),
    canRemove && p.seat !== S.you.seat && h('button', { type: 'button', class: 'btn small ghost', text: 'Remove', 'aria-label': `Remove ${p.name}`, onclick: () => {
      const go = () => send({ t: 'kick', seat: p.seat });
      p.bot && !confirmFirst ? go() : ask('sure', `Remove ${p.name}?`, 'They leave the table and lose their seat.', 'Remove', 'Keep', go);
    } }))));
}
function keyed(el, k, build) { if (el.dataset.k !== k) { el.dataset.k = k; el.replaceChildren(...[build()].flat().filter(Boolean)); } }

function lobbyView() {
  const el = mount('lobby');
  V.head = h('div', { class: 'me' }); V.setup = h('div', { class: 'setup' }); V.people = h('div'); V.foot = h('div', { class: 'foot' });
  el.append(h('div', { class: 'scroll' }, V.head, V.setup, V.people), V.foot);
}
function lobbyUpdate() {
  const { you, setup } = S, vip = you.vip, p = mine(), n = S.players.length;
  const boss = S.players.find(x => x.vip);
  if (p?.face) me.face = p.face;
  else if (p && !swapped) {      // someone else already had the one we asked for
    const f = freeFace(); swapped = true;
    if (f) { send({ t: 'face', face: f.id }); toast(`Someone already picked that character, so you got ${f.name}.`); }
  }
  keyed(V.head, [p?.face, p?.name, you.watching].join(), () => [
    p && h('button', { type: 'button', class: 'facebtn', 'aria-label': 'Change character', onclick: facesSheet }, portrait(p.face, p.name)),
    h('div', {}, h('h1', { text: you.watching ? 'You\u2019re watching' : 'You\u2019re in' }), h('p', { text: you.watching ? 'Every seat is taken.' : 'Look at the TV.' }),
      p && h('button', { type: 'button', class: 'btn small ghost', text: 'Change character', onclick: facesSheet }))]);
  V.setup.hidden = !vip;
  if (vip) keyed(V.setup, JSON.stringify(setup), () => [
    h('h2', { text: 'Room' }), rooms(setup.world),
    seg('Starting chips', setup.chips, [2000, 5000, 10000].map(v => [v, money(v)]), chips => send({ t: 'setup', chips })),
    seg('Speed', setup.speed, [['quick', 'Quick'], ['normal', 'Normal'], ['slow', 'Slow']], speed => send({ t: 'setup', speed })),
    seg('When someone runs out', !!setup.rebuy, [[false, 'Out', 'Last one standing wins'], [true, 'Buy back in', 'Nobody has to sit out']], rebuy => send({ t: 'setup', rebuy }), 'two')]);
  keyed(V.people, JSON.stringify([vip, you.seat, S.setup.trash, S.players.map(x => [x.seat, x.name, x.face, x.online, x.vip])]), () => [
    h('h2', { text: `At the table, ${n} of 8` }), people(vip),
    vip && n < 8 && h('button', { type: 'button', class: 'btn ghost wide', text: 'Add a computer player', onclick: addBot }), vip && trashTalk()]);
  keyed(V.foot, [vip, n > 1, boss?.name].join(), () => vip
    ? [n < 2 && h('p', { class: 'hint', text: 'You need one more player to start.' }),
      h('div', { class: 'footrow' }, chatButton('btn ghost big'), h('button', { type: 'button', class: 'btn main big', disabled: n < 2, text: 'Everybody\u2019s in', onclick: e => { const b = e.currentTarget; b.disabled = true; send({ t: 'start' }); setTimeout(() => { b.disabled = false; }, 2500); } }))]
    : [h('p', { class: 'hint', text: boss ? `Waiting for ${boss.name} to start the game.` : 'Waiting for the game to start.' }), chatButton('btn main big')]);
}
const taken = () => Object.fromEntries(S.players.filter(p => p.seat !== S.you.seat).map(p => [p.face, p.name]));
let facesBox;
function facesSheet() {
  facesBox = h('div');
  sheet('faces', 'Pick your character', [h('h2', { text: 'Pick your character' }), facesBox, h('div', { class: 'sheetfoot' }, h('button', { class: 'btn main', type: 'button', text: 'Done', onclick: closeSheet }))], { cls: 'tall' });
  facesUpdate();
}
function facesUpdate() {
  if (S.phase !== 'lobby') return closeSheet();
  const t = taken(), sel = mine()?.face;
  keyed(facesBox, JSON.stringify([t, sel]), () => faceGrid(sel, t, face => send({ t: 'face', face })));
}

// ---- playing
function playView() {
  const el = mount('play');
  V.cards = [0, 1].map(i => { const face = h('canvas', { class: 'front' }), back = h('canvas', { class: 'back' }), corner = h('canvas', { class: 'corner' }); return { face, back, corner, el: h('div', { class: 'card c' + i }, h('div', { class: 'turn' }, back, face), h('div', { class: 'flap' }, corner)) }; });
  V.hand = h('button', { type: 'button', class: 'hand', 'aria-pressed': 'false' }, V.cards.map(c => c.el));
  V.panel = h('div', { class: 'panel', hidden: true });
  V.chips = h('b'); V.chipsFace = h('span', { class: 'mini' }); V.pot = h('b');
  V.big = h('h1'); V.sub = h('p');
  V.best = h('p', { class: 'best' });
  V.react = h('div', { class: 'react', role: 'group', 'aria-label': 'Reactions' }, REACTIONS.map(([id, t]) => h('button', { type: 'button', 'data-r': id, text: t, onclick: e => react(id, e.currentTarget) })));
  V.bar = h('i'); V.secs = h('b');
  V.time = h('div', { class: 'time', 'aria-hidden': 'true' }, h('span', { class: 'track' }, V.bar), V.secs);
  V.fold = h('button', { type: 'button', class: 'btn ghost', onclick: () => press('fold') });
  V.call = h('button', { type: 'button', class: 'btn main', onclick: () => press('call') });
  V.raise = h('button', { type: 'button', class: 'btn alt', onclick: () => press('raise') });
  V.acts = h('div', { class: 'acts' }, V.fold, V.call, V.raise);
  V.pre = h('button', { type: 'button', class: 'pre', role: 'checkbox', 'aria-checked': 'false', onclick: togglePre }, h('i', { class: 'tick' }), h('span'));
  V.show = h('button', { type: 'button', class: 'btn main', text: 'Show my cards', onclick: () => { V.show.disabled = true; send({ t: 'show' }); } });
  V.slot = h('div', { class: 'slot' }, V.acts, V.pre, V.show);
  V.over = h('div', { class: 'over', hidden: true });
  el.append(
    h('header', { class: 'top' }, V.chipsFace, h('p', { class: 'stack' }, h('small', { text: 'Your chips' }), V.chips), h('p', { class: 'pot' }, h('small', { text: 'Pot' }), V.pot), V.end = h('button', { type: 'button', class: 'menu two', onclick: endSheet }), V.last = h('p', { class: 'menu two last', text: 'Last hand' }), chatButton('menu'), h('button', { type: 'button', class: 'menu', text: 'Menu', onclick: menuSheet })),
    h('div', { class: 'status' }, V.big, V.sub),
    h('div', { class: 'stage' }, V.hand, V.panel), V.best,
    V.dock = h('div', { class: 'dock' }, V.react, V.time, V.slot), V.over);

  // Swipe down on the cards to peel up their top edge, only as far as the finger goes; let go and they lie flat again.
  // The suit comes into sight first, then the number. A tap turns the cards right over until the next tap.
  let t0 = 0, y0 = 0, id = null, moved = false, want = 0, lift = 0, frame = 0, then = 0;
  const peel = t => {
    const dt = Math.min(50, t - then || 16); then = t;
    lift += (want - lift) * (1 - Math.exp(-dt / (want > lift ? 110 : 70)));
    if (Math.abs(want - lift) < .004) lift = want;
    V.hand.style.setProperty('--peel', lift.toFixed(4)); V.hand.classList.toggle('peeling', lift > 0);
    frame = lift === want ? 0 : requestAnimationFrame(peel);
  };
  const pull = n => { want = n; if (!frame && lift !== want) { then = performance.now(); frame = requestAnimationFrame(peel); } };
  V.hand.addEventListener('pointerdown', e => {
    if (e.button || id !== null || !S.you.cards) return;
    id = e.pointerId; t0 = e.timeStamp; y0 = e.clientY; moved = false;      // when the finger really moved, even if the phone was busy
    try { V.hand.setPointerCapture(id); } catch { /* fine */ }
  });
  V.hand.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return;
    const d = e.clientY - y0; if (Math.abs(d) > 7) moved = true;
    if (moved && !peek && !always) pull(Math.max(0, Math.min(1, (d - 7) / (V.cards[0].el.offsetWidth * .5))));
  });
  const up = e => {
    if (e.pointerId !== id) return;
    id = null; pull(0);
    if (e.type === 'pointerup' && !moved && e.timeStamp - t0 < 400) { peek = !peek; showCards(); }
  };
  V.hand.addEventListener('pointerup', up); V.hand.addEventListener('pointercancel', up); V.hand.addEventListener('lostpointercapture', up);
  V.hand.addEventListener('click', e => { if (e.detail === 0 && S.you.cards) { peek = !peek; showCards(); } });   // keyboard and screen readers
  V.release = () => { id = null; peek = false; cancelAnimationFrame(frame); frame = want = lift = 0; V.hand.style.setProperty('--peel', 0); V.hand.classList.remove('peeling'); };
  size();
}

// the cards take all the room the layout leaves them
function size() {
  if (view !== 'play') return;
  const s = V.hand.parentElement, W = s.clientWidth - 40, H = s.clientHeight - 16;
  // on a tall phone the second card covers more of the first, so both can be bigger
  const lap = Math.max(.7, Math.min(.92, W / (H / 1.46) - 1.03)), cw = Math.max(60, Math.min(W / (1.03 + lap), H / 1.46, 260));
  V.hand.style.setProperty('--cw', cw.toFixed(1) + 'px'); V.hand.style.setProperty('--lap', lap.toFixed(3));
  V.big._fit = null; fit(V.big, bigSize());
}
const bigSize = () => ({ skyline: 38, riviera: 40, saloon: 36, nightclub: 28 })[document.body.dataset.world] * (innerHeight < 600 ? .85 : innerHeight > 740 && innerWidth < innerHeight ? 1.3 : 1);
new ResizeObserver(size).observe($app);

function showCards() {
  if (view !== 'play') return;
  const { you } = S, up = !!you.cards && (always || peek);
  V.hand.classList.toggle('up', up);
  V.hand.setAttribute('aria-pressed', String(up));
  V.hand.setAttribute('aria-label', !you.cards ? 'No cards yet' : up ? you.cards.map(cardName).join(' and ') : 'Your cards, face down. Tap to look.');
  V.hand.disabled = !you.cards;
  const wait = handHold - performance.now();
  if (wait > 0 && !you.act) { clearTimeout(V.bestT); V.bestT = setTimeout(showCards, wait + 20); if (up && V.wasUp) return; }
  V.wasUp = up;
  const name = wait > 0 && !you.act ? '' : you.hand;
  setText(V.best, !you.cards ? '' : up ? name || '' : 'Swipe down to peek, tap to flip');
  V.best.classList.toggle('named', up);
}

const now = () => Date.now() + skew;
const level = () => Math.max(0, ...S.players.map(p => p.bet || 0));

function turnOn(on) { document.body.classList.toggle('myturn', on); if (!on) document.body.classList.remove('hurry'); }
const freeFace = () => { const used = S.players.map(p => p.face), free = FACES.filter(f => !used.includes(f.id)); return free[Math.random() * free.length | 0]; };
const hasBot = () => S.players.some(p => p.bot);
const trashTalk = () => hasBot() && seg('Computer players\u2019 trash talk', S.setup.trash, [['dirty', 'Dirty'], ['clean', 'Clean'], ['off', 'Off']], trash => send({ t: 'setup', trash }));
const addBot = () => send({ t: 'bot', face: freeFace()?.id });

function playUpdate(events) {
  const { you, table } = S, p = mine(), act = you.act, world = document.body.dataset.world;
  if (!table) return;
  // your chips and the pot
  setText(V.chips, p ? money(p.chips) : '0');
  V.chips.parentElement.style.visibility = p ? '' : 'hidden';
  setText(V.pot, money(act ? act.pot : table.pot + S.players.reduce((s, x) => s + (x.bet || 0), 0)));
  keyed(V.chipsFace, [p?.face, p?.name].join(), () => p ? portrait(p.face, p.name) : []);

  // cards
  const cardKey = you.cards ? table.handNo + you.cards.join() : '';
  if (V.cardKey !== cardKey) {
    const fresh = V.cardKey !== undefined && events.some(e => e.t === 'hand');
    V.cardKey = cardKey; V.release(); V.wasUp = false; pre = null; V.show.disabled = false;
    V.hand.classList.remove('deal');
    if (fresh && cardKey) { void V.hand.offsetWidth; V.hand.classList.add('deal'); }
  }
  if (you.cards) you.cards.forEach((c, i) => { drawCard(V.cards[i].face, world, c); drawCard(V.cards[i].back, world, 'back'); drawCard(V.cards[i].corner, world, c); });
  V.hand.classList.toggle('none', !you.cards);
  V.hand.classList.toggle('folded', !!you.folded);
  showCards();

  // turn
  const n = act && !S.paused && !you.away ? act.n : null;
  if (n !== lastAct) {
    if (['raise', 'sure', 'menu'].includes(sheetId()) && (n !== null || sheetId() !== 'menu')) { if (sheetId() !== 'sure' || n !== null || lastAct !== null) closeSheet(); }
    lastAct = n; lockN = null; litAt = performance.now(); V.acts.dataset.did = '';
    if (n !== null) {      // the cards stay as their owner left them, even mid-peek
      if (!pre) { vibrate([90, 70, 90]); say(act.check ? 'Your turn. You can check.' : `Your turn. ${money(act.toCall)} to call.`); }
    }
  }
  turnOn(n !== null);
  document.title = n !== null ? 'Your turn' : 'Riverhouse';

  // a choice made early is dropped as soon as the bet changes
  const turnName = player(table.turn)?.name;
  const inHand = !!you.cards && !you.folded && !p?.allIn && !table.results;
  if (pre && (!inHand || pre.level !== level() || pre.street !== table.street || pre.hand !== table.handNo)) {
    const told = inHand && pre.level < level();
    pre = null; clearTimeout(V.preT); if (told) toast('The bet changed, so your early choice was cleared.');
  }
  const owe = p ? level() > p.bet : false;
  if (n !== null && pre) {
    const kind = pre.kind, forN = n;
    if (kind === 'check' ? act.check : !act.check) { clearTimeout(V.preT); V.preT = setTimeout(() => { if (pre && S?.you.act?.n === forN) { pre = null; doAct(kind); } }, 700); } else pre = null;
  }
  const auto = n !== null && !!pre;

  // the way to call the game, and the sign that somebody has
  V.end.hidden = !you.vip; V.last.hidden = you.vip || !S.ending;
  setText(V.end, S.ending ? 'Last hand' : 'End game'); V.end.classList.toggle('last', !!S.ending);
  V.end.setAttribute('aria-label', S.ending ? 'This is the last hand. Change that' : 'End the game');
  V.end.parentElement.classList.toggle('full', !!(you.vip || S.ending));
  chatTurn(n !== null && !auto ? act.check ? 'Your turn. Nothing to call.' : `Your turn. ${money(act.toCall)} to call.` : '');
  if (n !== null) document.querySelector('.pop')?.remove();

  // buttons
  if (act) {
    const allCall = p && act.toCall >= p.chips;
    btn(V.fold, 'Fold');
    btn(V.call, act.check ? 'Check' : `Call ${money(act.toCall)}`, allCall && !act.check ? 'all in' : '');
    btn(V.raise, act.minTo >= act.maxTo ? 'All in' : act.isBet ? 'Bet' : 'Raise', act.minTo >= act.maxTo ? money(act.maxTo) : '');
    V.acts.classList.toggle('two', !act.canRaise);
    V.raise.hidden = !act.canRaise;
  }
  const canPre = inHand && n === null && table.turn !== null && table.turn !== you.seat && !S.paused && !you.away;
  V.acts.classList.toggle('on', n !== null && !auto); V.pre.classList.toggle('on', canPre || auto); V.show.classList.toggle('on', !!you.canShow && n === null);
  for (const x of [V.acts, V.pre, V.show]) x.inert = !x.classList.contains('on');
  setText(V.pre.lastChild, auto ? (pre.kind === 'fold' ? 'Folding for you. Tap to stop' : 'Checking for you. Tap to stop') : owe ? 'Fold when it\u2019s my turn' : 'Check when it\u2019s my turn');
  V.pre.setAttribute('aria-checked', String(!!pre));
  locks();

  // what is happening
  const [big, sub, mood] = headline(turnName);
  setText(V.big, big); setText(V.sub, sub); fit(V.big, bigSize());
  document.body.classList.toggle('won', mood === 'won');
  if (mood === 'won' && V.wonHand !== table.handNo) { V.wonHand = table.handNo; if (events.length) { vibrate([60, 50, 60, 50, 160]); say(big); } }

  clock();
  panels(p);
}

function headline(turnName) {
  const { you, table } = S, p = mine(), act = you.act;
  const res = table.results;
  if (res) {
    if (you.won) return [`You won ${money(you.won)}`, res.find(r => r.winners.some(w => w.seat === you.seat))?.name || 'Everyone else folded', 'won'];
    const r = res[0], names = r ? r.winners.map(w => player(w.seat)?.name || 'Someone') : [];
    if (!r) return ['Hand over', ''];
    return [names.length > 1 ? `${list(names)} split it` : `${names[0]} won ${money(r.winners[0].amount)}`, r.name || 'Everyone else folded'];
  }
  if (act) return ['Your turn', act.check ? 'Nothing to call' : `${money(act.toCall)} to call`];
  const turn = turnName && table.turn !== you.seat ? `${turnName}\u2019s turn` : '';
  if (!p || !you.cards) return [turn || 'Watch the TV', turn ? 'You\u2019re not in this hand' : ''];
  if (you.folded) return ['You folded', turn || 'Watch the TV'];
  if (p.allIn) return ['You\u2019re all in', turn || 'Watch the TV'];
  return [turn || 'Watch the TV', turn ? 'Look at the TV' : ''];
}

function btn(b, t, sub = '') {
  const k = t + '|' + sub;
  if (b.dataset.k === k) return;
  b.dataset.k = k; b.replaceChildren(h('span', { text: t }), ...(sub ? [h('small', { text: sub })] : []));
}
function locks() {
  const locked = lockN !== null || !online;
  V.acts.classList.toggle('sent', lockN !== null);
  for (const b of [V.fold, V.call, V.raise]) b.setAttribute('aria-disabled', String(locked));
}

function ready() { return S?.you.act && lockN === null && online && !S.paused && performance.now() - litAt > GUARD; }
function press(what) {
  if (!ready()) return;
  const a = S.you.act, p = mine();
  if (what === 'fold') {
    if (!a.check) return doAct('fold');
    return sure('Fold now?', 'Checking is free, and you keep your cards.', 'Fold anyway', 'Go back', () => doAct('fold'));
  }
  if (what === 'call') {
    if (a.check) return doAct('check');
    if (a.toCall >= p.chips) return sure('Go all in?', `Calling takes every chip you have: ${money(a.toCall)}.`, `All in ${money(a.toCall)}`, 'Go back', () => doAct('call'));
    return doAct('call');
  }
  if (a.minTo >= a.maxTo) return allIn(a);
  raiseSheet(a, p);
}
const sure = (t, d, y, no, go) => { const n = S.you.act.n; ask('sure', t, d, y, no, () => { if (S?.you.act?.n === n) go(); }, { cls: 'hot' }); };
const allIn = a => sure('Go all in?', `That\u2019s every chip you have: ${money(mine().chips)}.`, `All in ${money(mine().chips)}`, 'Go back', () => doAct('raise', a.maxTo));
function doAct(kind, to) {
  const a = S?.you.act;
  if (!a || lockN !== null || !online) return;
  lockN = a.n; vibrate(20);
  V.acts.dataset.did = kind;
  send({ t: 'act', n: a.n, kind, ...(to ? { to } : {}) });
  locks();
  setTimeout(() => { if (lockN === a.n && S?.you.act?.n === a.n) { lockN = null; if (view === 'play') locks(); } }, 4000);   // never leave someone stuck
}

function raiseSheet(a, p) {
  const steps = ladder(a), quick = picks(a, p.bet || 0);
  let to = a.minTo, rep;
  const amount = h('output', { class: 'amount' }), cost = h('p', { class: 'cost' });
  const slider = h('input', { type: 'range', min: 0, max: steps.length - 1, step: 1, value: 0, 'aria-label': a.isBet ? 'Bet' : 'Raise to' });
  const go = h('button', { type: 'button', class: 'btn main', onclick: () => { if (to >= a.maxTo) allIn(a); else { closeSheet(); doAct('raise', to); } } });
  const chips = quick.map(q => h('button', { type: 'button', class: 'quick', disabled: !q.ok, onclick: () => set(q.to) }, h('span', { text: q.label }), h('small', { text: q.ok ? money(q.to) : '\u2013' })));
  const set = (v, fromSlider) => {
    to = clampBet(v, a);
    if (!fromSlider) slider.value = nearest(steps, to);
    slider.style.setProperty('--at', slider.value / Math.max(1, steps.length - 1));
    slider.setAttribute('aria-valuetext', betLabel(a, to));
    setText(amount, money(to));
    setText(cost, to >= a.maxTo ? 'Every chip you have' : `Leaves you ${money(a.maxTo - to)}`);
    setText(go, betLabel(a, to));
    chips.forEach((c, i) => c.setAttribute('aria-pressed', String(quick[i].ok && quick[i].to === to)));
    minus.disabled = to <= a.minTo; plus.disabled = to >= a.maxTo;
    if (minus.disabled || plus.disabled) stop();
  };
  const nudge = d => { const s = Math.max(5, Math.min(stepAt(to), Math.round(a.bb / 10) * 5 || 5)); set(d > 0 ? Math.floor(to / s) * s + s : Math.ceil(to / s) * s - s); };
  const stop = () => { clearTimeout(rep); };
  const hold = d => ({
    onpointerdown: () => { stop(); const go = ms => { rep = setTimeout(() => { nudge(d); go(80); }, ms); }; go(420); },
    onpointerup: stop, onpointercancel: stop, onpointerleave: stop, onclick: () => nudge(d),
  });
  const minus = h('button', { type: 'button', class: 'round', 'aria-label': 'Less', ...hold(-1) }, h('i', { class: 'ic minus' }));
  const plus = h('button', { type: 'button', class: 'round', 'aria-label': 'More', ...hold(1) }, h('i', { class: 'ic plus' }));
  slider.addEventListener('input', () => set(steps[+slider.value], true));
  sheet('raise', a.isBet ? 'Bet' : 'Raise', [
    h('div', { class: 'sizer' }, minus, h('div', { class: 'num' }, amount, cost), plus),
    slider, h('div', { class: 'quicks' }, chips),
    h('div', { class: 'pair' }, h('button', { type: 'button', class: 'btn ghost', text: 'Go back', onclick: closeSheet }), go),
  ], { cls: 'hot raise', onclose: stop, focus: go });
  set(a.minTo);
}

function togglePre() {
  if (pre) { pre = null; clearTimeout(V.preT); litAt = performance.now(); return playUpdate([]); }
  if (S.you.act) return;
  const p = mine(), l = level();
  pre = { kind: l > p.bet ? 'fold' : 'check', level: l, street: S.table.street, hand: S.table.handNo };
  playUpdate([]);
}

function react(id, b) {
  if (performance.now() - reactAt < 1500 || !online) return;
  reactAt = performance.now(); send({ t: 'react', id }); vibrate(15);
  b.classList.add('sent'); V.react.classList.add('cool');
  setTimeout(() => { b.classList.remove('sent'); V.react?.classList.remove('cool'); }, 1500);
}

// ---- the clock: a bar that empties, with seconds on your own turn
function clock() {
  const c = !S.paused && S.table?.clock;
  const k = c ? c.ends + '/' + c.total : '';
  if (V.clockKey === k) return;
  V.clockKey = k; V.anim?.cancel(); V.anim = null; V.warned = false;
  V.time.classList.toggle('on', !!c); setText(V.secs, '');
  if (!c) return;
  const left = Math.max(0, c.ends - now());
  V.anim = V.bar.animate([{ transform: `scaleX(${Math.min(1, left / c.total)})` }, { transform: 'scaleX(0)' }], { duration: Math.max(1, left), fill: 'forwards' });
  tick();
}
function tick() {
  if (view !== 'play' || !S?.table?.clock || S.paused) return;
  const s = Math.max(0, Math.ceil((S.table.clock.ends - now()) / 1000)), my = document.body.classList.contains('myturn');
  setText(V.secs, my ? String(s) : ''); chatSecs(my ? String(s) : '');
  const hot = my && s <= 5;
  document.body.classList.toggle('hurry', hot);
  if (hot && !V.warned) { V.warned = true; vibrate([40, 60, 40]); say('Five seconds left.'); }
}
setInterval(tick, 200);

// ---- everything that is not a hand of cards
function panels(p) {
  const { you, setup } = S, boss = S.players.find(x => x.vip);
  let k = '', build;
  if (you.canRebuy) { k = 'rebuy' + setup.chips; build = () => [h('h2', { text: 'You\u2019re out of chips' }), h('p', { text: 'Get a fresh stack and you\u2019re in the next hand.' }), h('button', { type: 'button', class: 'btn main', text: `Buy back in for ${money(setup.chips)}`, onclick: e => { const b = e.currentTarget; b.disabled = true; send({ t: 'rebuy' }); setTimeout(() => { b.disabled = false; }, 3000); } })]; }
  else if (p?.out) { k = 'out' + p.place; build = () => [portrait(p.face, p.name), h('h2', { text: p.place ? `You finished ${ORDINAL[p.place]}` : 'You\u2019re out' }), h('p', { text: 'Stay for the finish. You can still heckle.' }), chatButton('btn main', 'Open the chat')]; }
  else if (you.watching) { k = 'watch'; build = () => [h('h2', { text: 'You\u2019re watching' }), h('p', { text: 'The action is on the TV. You can take a seat when this game is over, if one is free.' }), chatButton('btn main', 'Open the chat')]; }
  const showPanel = !!k && !you.cards;
  V.panel.hidden = !showPanel; V.hand.hidden = showPanel;
  if (showPanel) keyed(V.panel, k, build);
  V.dock.hidden = !!you.watching;

  k = S.paused ? 'paused' + !!you.vip + boss?.name : you.away ? 'away' : '';
  V.over.hidden = !k;
  if (k) keyed(V.over, k, () => S.paused
    ? [h('h1', { text: 'Paused' }), h('p', { text: you.vip ? 'Everyone\u2019s clock is stopped.' : boss ? `${boss.name} can start it again.` : 'Back soon.' }), you.vip && h('button', { type: 'button', class: 'btn main big', text: 'Carry on', onclick: () => send({ t: 'resume' }) }), chatButton('btn ghost wide'), you.vip && h('button', { type: 'button', class: 'btn ghost wide', text: 'Menu', onclick: menuSheet })]
    : [h('h1', { text: 'Still there?' }), h('p', { text: 'You missed your turn, so your hands are being folded for you.' }), h('button', { type: 'button', class: 'btn main big', text: 'I\u2019m back', onclick: () => send({ t: 'back' }) }), chatButton('btn ghost wide')]);
  else V.over.dataset.k = '';
}

// ---- menu
let menuBox;
function toggle(label, note, value, set) {
  const b = h('button', { type: 'button', class: 'toggle', role: 'switch', 'aria-checked': String(value), onclick: () => { value = !value; b.setAttribute('aria-checked', String(value)); set(value); } }, h('span', {}, h('b', { text: label }), h('small', { text: note })), h('i'));
  return b;
}
function menuSheet() {
  menuBox = h('div');
  sheet('menu', 'Menu', [
    toggle('Always show my cards', 'Fine if nobody can see your phone', always, v => { always = v; store.set('always', v); showCards(); }),
    navigator.vibrate && toggle('Buzz on my turn', 'This phone vibrates', buzz, v => { buzz = v; store.set('buzz', v); vibrate(40); }),
    menuBox,
    h('div', { class: 'sheetfoot' }, h('button', { type: 'button', class: 'btn main', text: 'Close', onclick: closeSheet })),
  ].filter(Boolean), { cls: 'tall' });
  menuUpdate();
}
function menuUpdate() {
  const vip = S.you.vip && S.phase === 'playing';
  keyed(menuBox, JSON.stringify([vip, S.paused, S.setup.world, S.setup.trash, S.players.map(x => [x.seat, x.name, x.online])]), () => !vip ? [] : [
    h('h2', { text: 'Run the game' }),
    h('div', { class: 'pair' },
      h('button', { type: 'button', class: 'btn alt', text: S.paused ? 'Carry on' : 'Pause', onclick: () => { send({ t: S.paused ? 'resume' : 'pause' }); closeSheet(); } }),
      h('button', { type: 'button', class: 'btn ghost', text: 'End the game', onclick: endSheet })),
    h('h2', { text: 'Room' }), rooms(S.setup.world),
    h('h2', { text: 'Players' }), people(true, true),
    S.players.length < 8 && h('button', { type: 'button', class: 'btn ghost wide', text: 'Add a computer player', onclick: addBot }), vip && trashTalk()]);
}

// ---- calling the game early
let endBox;
function endSheet() {
  if (!S?.you.vip || S.phase !== 'playing') return;
  endBox = h('div', { class: 'calls' });
  sheet('end', 'End the game', [endBox]);
  endUpdate();
}
function endUpdate() {
  if (!S.you.vip || S.phase !== 'playing') return closeSheet();
  const call = (cls, t, sub, when) => h('button', { type: 'button', class: 'btn ' + cls, onclick: () => { closeSheet(); if (when) send({ t: 'end', when }); } }, h('span', { text: t }), sub && h('small', { text: sub }));
  const over = !!S.table?.results;
  keyed(endBox, [S.ending, over].join(), () => S.ending
    ? [h('h2', { text: 'This is the last hand' }), h('p', { text: 'When it\u2019s over, the chips are counted and the TV shows who won.' }),
      call('main', 'Keep playing', 'It\u2019s not the last hand after all', 'cancel'),
      call('ghost', 'End it right now', over ? 'Go straight to the count' : 'This hand stops and its bets go back', 'now'),
      call('plain', 'Leave it as the last hand')]
    : [h('h2', { text: 'Ready to call it?' }), h('p', { text: 'The chips are counted and the TV shows who won. You can start another game after.' }),
      call('main', 'After this hand', 'Finish this one, then count up', 'hand'),
      call('ghost', 'Right now', over ? 'Go straight to the count' : 'This hand stops and its bets go back', 'now'),
      call('plain', 'Keep playing')]);
}

// ---- podium
function podiumView() {
  const el = mount('podium');
  V.head = h('div', { class: 'me col' }); V.places = h('ol', { class: 'people places' }); V.foot = h('div', { class: 'foot' });
  el.append(h('div', { class: 'scroll' }, V.head, S.early && h('h2', { text: 'Final count' }), V.places), V.foot);
}
const swing = n => n > 0 ? `Won ${money(n)}` : n < 0 ? `Lost ${money(-n)}` : 'Broke even';
function podiumUpdate() {
  const all = [...(S.podium || [])].sort((a, b) => a.place - b.place), my = all.find(x => x.seat === S.you.seat), boss = S.players.find(x => x.vip);
  const score = x => x.net ?? x.chips, level = S.early && all.length > 1 && all.every(x => score(x) === score(all[0]));     // called before anyone won anything
  const title = !my || level ? 'That\u2019s the game' : my.place === 1 ? 'You won the night' : `You finished ${ORDINAL[my.place]}`;
  const line = level ? 'Everybody finished level.' : !my ? all[0] ? `${all[0].name} won it.` : ''
    : my.net !== undefined ? my.net > 0 ? `You\u2019re up ${money(my.net)}.` : my.net < 0 ? `You\u2019re down ${money(-my.net)}.` : 'You broke even.'
    : S.early ? my.chips ? `You had ${money(my.chips)} at the final count.` : 'You were out of chips before the final count.'
    : my.place === 1 ? `With ${money(my.chips)} in chips.` : my.chips ? `You left with ${money(my.chips)}.` : 'You played every chip you had.';
  keyed(V.head, JSON.stringify([my || 0, title, line]), () => [my && portrait(my.face, my.name), h('h1', { text: title }), h('p', { text: line })]);
  keyed(V.places, JSON.stringify([all, S.early]), () => all.map(x => h('li', { class: x === my ? 'mine' : '' }, h('b', { class: 'pl', text: ORDINAL[x.place] }), portrait(x.face, x.name),
    h('span', { class: 'nm' }, h('b', { text: x.name }), x.buys > 1 && h('small', { text: x.buys === 2 ? 'Bought back in once' : `Bought back in ${x.buys - 1} times` })),
    h('span', { class: 'ch' }, x.net !== undefined ? [h('b', { text: swing(x.net) }), h('small', { text: `${money(x.chips)} in chips` })] : money(x.chips)))));
  keyed(V.foot, [S.you.vip, boss?.name].join(), () => S.you.vip
    ? h('div', { class: 'footrow' }, chatButton('btn ghost big'), h('button', { type: 'button', class: 'btn main big', text: 'Play again', onclick: () => send({ t: 'again' }) }))
    : [h('p', { class: 'hint', text: boss ? `${boss.name} can start another game.` : '' }), chatButton('btn main big')]);
}

// ---- phone manners
document.addEventListener('contextmenu', e => { if (!e.target.closest('input')) e.preventDefault(); });
document.addEventListener('gesturestart', e => e.preventDefault());
// whatever was covering the buttons has just gone: a second tap meant for it must not fold or call
addEventListener('sheetclosed', () => { litAt = performance.now(); setTimeout(knock, GUARD); });
startChat({
  send: m => send(m), myName: () => mine()?.name || me.name, isBot: l => !!player(l.seat)?.bot && player(l.seat).name === l.name, peek: pop,
  opened: () => { $app.inert = true; document.querySelector('.pop')?.remove(); },
  closed: () => { litAt = performance.now(); setTimeout(() => { if (!chatOpen() && !sheetId()) $app.inert = false; knock(); }, GUARD); },
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { if (view === 'play') { V.release(); showCards(); } } else { V.clockKey = null; if (view === 'play' && S?.table) clock(); }
});

// ---- begin
setWorld('skyline');
await loadFaces();
{
  const saved = store.get('me') || {}, asked = (new URLSearchParams(location.search).get('code') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  me = { code: asked || store.get('last') || '', name: saved.name || '', face: saved.face || '' };
  key = me.code ? store.get('room:' + me.code)?.key || null : null;
  if (key && me.name) { blank('Finding your seat', 'One moment.'); join(); stayAwake(); setTimeout(() => { if (view === 'blank' && !S) blank('Can\u2019t reach the game', 'Put this phone on the same Wi-Fi as the computer on the TV, and turn off any VPN. We\u2019ll keep trying.', 'Start over', () => { link?.close(); key = null; joinView(); }); }, 7000); }
  else joinView();
}
