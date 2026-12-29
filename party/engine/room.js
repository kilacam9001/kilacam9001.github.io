// One room: who is in it, how fast it moves, and what each screen is allowed to know. See PROTOCOL.md.
import { randomInt, newKey } from './random.js';
import { best } from './cards.js';
import { Table } from './table.js';
import { choose } from './bot.js';
import { line, hear } from './trash.js';

const WORLDS = ['skyline', 'riviera', 'saloon', 'nightclub'], CHIPS = [2000, 5000, 10000];
const SPEED = { quick: { level: 4, turn: 20 }, normal: { level: 8, turn: 30 }, slow: { level: 12, turn: 45 } };
const STEPS = [1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 100, 150, 200, 300, 400];
const REACTIONS = ['nice', 'haha', 'ouch', 'bluff', 'hurry', 'cheers'];
const SPREAD = [0, 4, 2, 6, 1, 5, 3, 7];       // seat order, so a small group sits spaced out
const WATCHERS = 20;
const BOTS = ['Ace', 'Vegas', 'Tex', 'Jinx', 'River', 'Blaze', 'Dice', 'Domino'];      // names that suit any portrait
export const cleanName = s => typeof s === 'string' ? s.normalize('NFC').replace(/[\p{C}\s\u115F\u1160\u2800\u3164\uFFA0]+/gu, ' ').trim().slice(0, 12).trim() : '';

// Two names that look the same on the TV count as the same name: other alphabets' twins, accents, I and l, O and 0.
const TWINS = Object.fromEntries([['a', 'аα'], ['b', 'вβ'], ['c', 'сϲ'], ['d', 'ԁ'], ['e', 'еε'], ['h', 'нһη'], ['j', 'ј'], ['k', 'кκ'], ['l', 'iі1|ιӏı'], ['m', 'мμ'], ['n', 'ո'], ['o', '0оοօ'], ['p', 'рρ'], ['q', 'ԛ'], ['s', 'ѕ'], ['t', 'тτ'], ['u', 'υ'], ['v', 'ν'], ['w', 'ԝω'], ['x', 'хχ'], ['y', 'уγү'], ['z', 'ζ']].flatMap(([to, from]) => [...from].map(c => [c, to])));
export const skel = s => [...s.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')].map(c => TWINS[c] || c).join('');

export const cleanChat = s => typeof s === 'string' ? [...s.normalize('NFC').replace(/[\p{Cc}\p{Zl}\p{Zp}\u202A-\u202E\u2066-\u2069\s]+/gu, ' ').trim()].slice(0, 120).join('').trim() : '';

export class Fault extends Error { constructor(code, text) { super(text); this.code = code; } }

export class Room {
  constructor(code, { pace = 1 } = {}) {
    Object.assign(this, { code, pace, key: newKey(), phase: 'lobby', paused: false, screens: new Set(), watchers: new Set(), claims: new Map(), players: [], podium: null, ending: false, chat: [], touched: Date.now() });
    this.setup = { world: 'saloon', chips: 5000, speed: 'normal', rebuy: false, trash: 'dirty' };
    this.table = new Table(randomInt);
    this.open = false;       // true while a player is being asked to act
  }

  // ---- who is here
  bySeat(seat) { return this.players.find(p => p.seat === seat); }
  humans() { return this.players.filter(p => !p.bot && !p.gone); }
  freeSeat() { return SPREAD.find(s => !this.bySeat(s)); }
  get startSmall() { return this.setup.chips / 100; }

  addScreen(sock, join) { this.screens.add(sock); this.join = join; this.tell(sock); this.catchUp(sock); }

  join_(sock, { name, face, key }) {
    let p = typeof key === 'string' && this.players.find(q => q.key === key && !q.gone);
    // a watcher whose phone blinked: the new line takes over from the old one
    const blink = !p && typeof key === 'string' && [...this.watchers].find(w => w.key === key);
    if (blink) { this.watchers.delete(blink); const old = blink.sock; if (old && old !== sock) { old.seatOf = null; old.say({ t: 'error', code: 'replaced', text: 'You opened the game on another screen.' }); } }
    if (!p) {
      name = cleanName(name);
      if (!name) throw new Fault('name', 'Type a name first.');
      const same = [...this.players, ...this.watchers].find(q => !q.gone && skel(q.name) === skel(name));
      // a name is on the TV for anyone to read, so it never wins a seat by itself: without the key, the VIP has to say yes
      if (same && !same.bot && !same.sock && Date.now() - same.lostAt > 20000 && Date.now() - (same.refused || 0) > 15000 && !this.claims.has(same)) {
        if (this.humans().some(q => q !== same)) return this.knock(same, sock, face);
        same.key = newKey(); p = same;      // nobody else is playing, so there is nobody to ask and nobody to fool
      } else if (same) throw new Fault('name', 'Someone already has that name. Try another one.');
      else if (this.watchers.size >= WATCHERS) throw new Fault('kicked', 'This table is full.');
    }
    if (p) return this.sitBack(p, sock);
    const w = { name, face: this.goodFace(face), key: newKey(), sock };
    sock.seatOf = w; this.watchers.add(w);
    const seated = this.seatWatcher(w);
    sock.say({ t: 'joined', code: this.code, key: w.key, seat: seated ? w.seat : null });
    this.nudge();
    this.send(seated ? [{ t: 'joined', seat: w.seat }] : [], sock);
    this.catchUp(sock);
  }
  sitBack(p, sock) {
    const asking = this.claims.get(p);
    if (asking) { this.claims.delete(p); if (asking.sock !== sock) this.refuse(asking); }
    if (p.sock && p.sock !== sock) { const old = p.sock; p.sock = null; old.seatOf = null; old.say({ t: 'error', code: 'replaced', text: 'You opened the game on another screen.' }); }
    p.sock = sock; p.away = false; p.missed = 0; sock.seatOf = p;
    sock.say({ t: 'joined', code: this.code, key: p.key, seat: p.seat });
    this.pickVip(); this.nudge(); this.send([], sock); this.catchUp(sock);
  }

  // ---- somebody without the key says a missing player's seat is theirs
  knock(p, sock, face) {
    this.claims.set(p, { sock, face, n: this.knocks = (this.knocks || 0) + 1 });
    sock.say({ t: 'waiting', name: p.name }); this.pickVip(); this.send();
  }
  asking(sock) { return [...this.claims.values()].some(c => c.sock === sock); }
  refuse(c) { c.sock.say({ t: 'error', code: 'name', text: 'That seat is taken. Try another name.' }); }
  admit(seat, n, ok) {
    const p = this.bySeat(seat), c = this.claims.get(p);
    if (!c || c.n !== n) return;
    this.claims.delete(p);
    if (ok === true) { p.key = newKey(); return this.sitBack(p, c.sock); }
    p.refused = Date.now(); this.refuse(c); this.send();
  }
  // the seat they were asking about is gone: they can simply join
  freeClaims() {
    for (const [p, c] of [...this.claims]) if (p.gone || !this.players.includes(p)) {
      this.claims.delete(p);
      try { this.join_(c.sock, { name: p.name, face: c.face }); } catch (e) { c.sock.say({ t: 'error', code: e.code || 'bad', text: e.message }); }
    }
  }

  // ---- chat: its own small message, so the whole picture is not sent again for every line
  catchUp(sock) { sock.say({ t: 'chat', all: true, list: this.chat }); }
  talk(w, text) {
    text = cleanChat(text); const now = Date.now();
    w.talked = (w.talked || []).filter(t => now - t < 10000);
    if (!text) return;
    if (w.talked.length >= 6) throw new Fault('slow', 'Easy there. Give it a few seconds.');
    w.talked.push(now);
    this.post(w, text); this.answer(w, text);
  }
  post(w, text) {
    const line = { id: (this.chat.at(-1)?.id || 0) + 1, seat: w.seat ?? null, name: w.name, face: w.face, text, at: Date.now() };
    this.chat = [...this.chat.slice(-49), line];
    for (const s of [...this.screens, ...[...this.players, ...this.watchers].map(p => p.sock)]) s?.say({ t: 'chat', list: [line] });
  }

  // ---- computer players talking back (trash.js). One at a time, and never on their own for long.
  mouth(p, kind, to, ms) {
    if (!p || this.mouthing) return;
    this.mouthing = setTimeout(() => {
      this.mouthing = 0;
      if (this.setup.trash === 'off' || this.paused || p.gone || !this.players.includes(p)) return;
      const text = line(kind, p.name, to?.name, this.used ??= [], this.setup.trash);
      if (text) { this.spoke = Date.now(); this.post(p, text); }
    }, ms * this.pace); this.mouthing.unref?.();
  }
  answer(w, text) {
    const bots = this.players.filter(p => p.bot && !p.gone); if (this.setup.trash === 'off' || !bots.length) return;
    const low = text.toLowerCase(), named = bots.find(p => new RegExp(`\\b${p.name.toLowerCase()}\\b`).test(low));
    if (named || Math.random() < .6) this.mouth(named || bots[randomInt(bots.length)], hear(text), w, 1400 + randomInt(1800));
  }
  // something happened at the table: now and then somebody has to say something about it
  gloat(win) {
    if (this.setup.trash === 'off' || Date.now() - (this.spoke || 0) < 9000) return;
    const bots = this.players.filter(p => p.bot && !p.gone), any = l => l[randomInt(l.length)], some = n => Math.random() < n;
    const best = win.pots.flatMap(p => p.winners).sort((a, b) => b.amount - a.amount)[0], champ = best && this.bySeat(best.seat);
    if (!champ) return;      // with no small blind, everybody folding to the big blind leaves no pot to win
    const gone = this.players.filter(p => p.out && this.table.inHand(p.seat) && this.table.at(p.seat).total === 0 && this.stacks.get(p.seat) > 0);
    const lostBot = gone.find(p => p.bot), lostHuman = gone.find(p => !p.bot), others = bots.filter(p => !gone.includes(p));
    if (lostHuman && others.length && some(.75)) return this.mouth(champ.bot ? champ : any(others), 'bust', lostHuman, 3600);
    if (lostBot && some(.6)) return this.mouth(lostBot, 'out', null, 3600);
    const paid = this.players.filter(p => p !== champ && this.stacks.get(p.seat) - this.table.at(p.seat).chips >= this.table.bb * 4);
    if (champ.bot && paid.length && some(.45)) return this.mouth(champ, 'win', any(paid), win.contested ? 3400 : 1500);
    const sore = paid.filter(p => p.bot && !p.out); if (!champ.bot && sore.length && some(.45)) this.mouth(any(sore), 'lost', champ, win.contested ? 3400 : 1500);
  }

  goodFace(f) { return typeof f === 'string' && /^[a-z]+_[A-Z0-9]{2}$/.test(f) ? f : null; }

  seatWatcher(w) {
    const seat = this.freeSeat();
    // late arrivals get a full stack, but not once a last-one-standing game is well under way
    if (seat === undefined || this.phase === 'podium' || (this.phase === 'playing' && !this.setup.rebuy && this.level() > 2)) return false;
    this.watchers.delete(w);
    Object.assign(w, { seat, bot: !!w.bot, away: false, missed: 0, out: false, place: null, buys: 1, lostAt: 0, won: null });
    if (w.face && this.players.some(p => p.face === w.face)) w.face = null;
    this.players.push(w); this.players.sort((a, b) => a.seat - b.seat);
    if (this.phase === 'playing') this.table.sit(seat, w.name, this.setup.chips);
    this.pickVip();
    return true;
  }

  pickVip() {
    const now = this.players.find(p => p.vip && !p.gone);
    if (now?.sock || (now && Date.now() - now.lostAt < 20000)) return;
    const next = this.humans().find(p => p.sock);
    if (!next) return;
    if (now) now.vip = false;
    next.vip = true;
  }

  drop(sock) {
    this.screens.delete(sock); this.touched = Date.now();
    for (const [q, c] of this.claims) if (c.sock === sock) { this.claims.delete(q); return this.send(); }
    const p = sock.seatOf; if (!p) return;
    if (this.watchers.delete(p)) return this.send();
    if (p.sock !== sock) return;
    p.sock = null; p.lostAt = Date.now();
    setTimeout(() => {
      if (p.sock || p.gone) return;
      if (this.phase === 'lobby') setTimeout(() => { if (!p.sock && !p.gone && this.phase === 'lobby') this.remove(p); }, 40000).unref?.();
      this.pickVip(); this.send();
    }, 20500).unref?.();
    // give a sleeping phone a moment, but do not hold the table for the whole clock
    if (this.open && this.table.turn === p.seat && !this.paused && this.due - Date.now() > 20000) this.wait(20000, () => this.timeUp());
    this.send();
  }

  remove(p) {
    if (p.gone) return;
    const ev = this.phase === 'playing' ? this.table.quit(p.seat) : [];
    p.gone = true; p.vip = false;
    const sock = p.sock; p.sock = null;
    if (sock) { sock.seatOf = null; sock.say({ t: 'error', code: 'kicked', text: 'The VIP took you out of the game.' }); }
    this.pickVip();
    if (this.phase !== 'playing') { this.players = this.players.filter(q => q !== p); this.fillSeats(); this.send([{ t: 'left', seat: p.seat }]); return this.freeClaims(); }
    if (!this.table.inHand(p.seat) || this.table.phase === 'over') { this.table.seats[p.seat] = null; this.players = this.players.filter(q => q !== p); }
    ev.push({ t: 'left', seat: p.seat }); setTimeout(() => this.freeClaims(), 0);
    // the turn may have moved, or the hand may be decided
    if (this.open && ev[0].t === 'act' && (this.table.phase !== 'bet' || this.table.turn !== this.asked)) { this.open = false; this.send(ev); return this.wait(600, () => this.advance()); }
    this.send(ev);
  }
  fillSeats() { for (const w of [...this.watchers]) if (!this.seatWatcher(w)) break; }

  // ---- time
  wait(ms, fn) {
    clearTimeout(this.timer); this.fn = fn; this.due = Date.now() + ms;
    if (this.paused) { this.left = ms; return; }
    this.timer = setTimeout(() => { this.fn = null; fn(); }, ms * (this.open ? 1 : this.pace)); this.timer.unref?.();
  }
  setPaused(on) {
    if (this.phase !== 'playing' || on === this.paused) return;
    if (on) { clearTimeout(this.timer); this.left = Math.max(300, this.due - Date.now()); this.pausedAt = Date.now(); this.paused = true; }
    else { this.levelStart += Date.now() - this.pausedAt; this.paused = false; if (this.fn) this.wait(this.left, this.fn); }
  }
  level() { return this.setup.rebuy ? 0 : Math.min(STEPS.length - 1, Math.floor(((this.paused ? this.pausedAt : Date.now()) - this.levelStart) / (SPEED[this.setup.speed].level * 60000))); }
  blinds(l) { const sb = Math.round(this.startSmall * STEPS[l] / 5) * 5; return { sb, bb: sb * 2 }; }

  // ---- the game
  startGame() {
    if (this.phase !== 'lobby') throw new Fault('bad', 'The game already started.');
    if (this.players.length < 2) throw new Fault('bad', 'You need at least two players.');
    this.phase = 'playing'; this.paused = this.ending = false; this.table = new Table(randomInt); this.levelStart = Date.now(); this.lastLevel = 0;
    this.table.button = randomInt(8);
    for (const p of this.players) { Object.assign(p, { out: false, place: null, buys: 1, won: null, missed: 0 }); this.table.sit(p.seat, p.name, this.setup.chips); }
    this.newHand();
  }

  newHand() {
    const T = this.table;
    for (const p of this.players.filter(q => q.gone)) T.seats[p.seat] = null;
    this.players = this.players.filter(p => !p.gone);
    if (this.ending) return this.finish();
    this.fillSeats();
    for (const p of this.players) {
      p.won = null;
      const s = T.at(p.seat);
      if (this.setup.rebuy && p.bot && !s.chips) this.buyIn(p);
      s.away = this.setup.rebuy && (p.away || (!p.bot && !p.sock));      // sitting out costs nothing when you can buy back in
    }
    if (!this.setup.rebuy && T.seats.filter(s => s?.chips > 0).length < 2) return this.finish();
    if (T.ready().length < 2) { T.clear(); T.phase = 'idle'; for (const s of T.seats) if (s) Object.assign(s, { cards: null, last: null }); this.idle = true; return this.send(); }
    this.idle = false;
    if (!this.humans().some(p => p.sock)) { this.sleeping = true; return; }      // nobody is here: wait for someone to come back
    const l = this.level(), { sb, bb } = this.blinds(l), ev = [];
    if (l > this.lastLevel) { ev.push({ t: 'blinds', sb, bb }); this.lastLevel = l; }
    this.stacks = new Map(this.players.map(p => [p.seat, T.at(p.seat).chips]));
    ev.push(...T.start(sb, bb));
    this.send(ev);
    this.wait(1200 + 220 * T.live().length, () => this.advance());
  }
  // someone sat down, came back or bought in while the table was waiting
  nudge() { if (this.phase === 'playing' && (this.idle || this.sleeping) && !this.paused) { this.sleeping = false; this.newHand(); } }

  advance() {
    const T = this.table, ev = [];
    while (T.phase !== 'bet' && T.phase !== 'over') {
      ev.push(...T.step());
      const big = ev.find(e => ['reveal', 'street', 'win'].includes(e.t));
      if (!big) continue;
      if (big.t === 'win') this.settle(big);
      this.send(ev);
      if (big.t === 'win') this.gloat(big);
      const slow = T.runout;
      const ms = big.t === 'reveal' ? 2200 : big.t === 'win' ? (big.contested ? 6000 : 3500) : { flop: slow ? 2600 : 1900, turn: slow ? 3000 : 1500, river: slow ? 3600 : 1600 }[big.street];
      return this.wait(ms, () => this.advance());
    }
    if (T.phase === 'over') return this.newHand();
    this.ask(ev);
  }

  ask(ev = []) {
    const T = this.table, p = this.bySeat(T.turn);
    this.open = true; this.asked = T.turn;
    if (p.bot) this.wait(900 + randomInt(1500) * this.pace, () => {
      const s = T.at(p.seat);
      const m = choose({ cards: s.cards, board: T.board, rivals: T.live().length - 1, legal: T.legal(), pot: this.potAll(), bb: T.bb });
      this.move(p, m.kind, m.to);
    });
    else this.wait(p.away ? 1200 : p.sock ? SPEED[this.setup.speed].turn * 1000 : 12000, () => this.timeUp());
    this.clockTotal = this.due - Date.now();
    this.send(ev);
  }
  timeUp() {
    const p = this.bySeat(this.table.turn);
    if (++p.missed >= 2 && !p.bot) p.away = true;
    this.move(p, this.table.legal().check ? 'check' : 'fold');
  }
  move(p, kind, to) {
    const ev = this.table.act(p.seat, kind, to);      // throws if it is not allowed
    this.open = false;
    this.send(ev);
    if (ev[0].allIn && ev[0].kind !== 'call' && !p.bot && this.setup.trash !== 'off' && Math.random() < .4) this.mouth(this.players.filter(q => q.bot && !q.gone && q !== p)[0], 'allin', p, 1200);
    this.wait(ev[0].allIn ? 1300 : 600, () => this.advance());
  }
  potAll() { return this.table.seats.reduce((a, s) => a + (s ? s.total : 0), 0); }

  settle(win) {
    for (const pot of win.pots) for (const w of pot.winners) { const p = this.bySeat(w.seat); p.won = (p.won || 0) + w.amount; }
    const T = this.table, broke = this.players.filter(p => T.at(p.seat).chips === 0 && !p.out);
    // two out in the same hand: the bigger stack places higher
    let place = this.players.filter(p => T.at(p.seat).chips > 0).length + broke.length;
    broke.sort((a, b) => this.stacks.get(a.seat) - this.stacks.get(b.seat));
    for (const p of broke) { p.out = true; p.place = this.setup.rebuy ? null : place--; }
  }
  buyIn(p) { this.table.at(p.seat).chips = this.setup.chips; p.out = false; p.buys++; }

  finish(early = this.ending) {
    clearTimeout(this.timer); this.fn = null; this.open = false; this.idle = this.sleeping = this.paused = this.ending = false;
    const T = this.table, chips = p => T.at(p.seat)?.chips || 0, net = p => chips(p) - (this.setup.rebuy ? p.buys * this.setup.chips : 0);
    const list = this.players.filter(p => !p.gone).sort((a, b) => (a.place || 0) - (b.place || 0) || net(b) - net(a));
    const spot = p => 1 + list.findIndex(q => q === p || (!p.place && !q.place && net(q) === net(p)));      // level on chips: they share the place
    this.podium = list.map(p => ({ seat: p.seat, name: p.name, face: p.face, place: spot(p), chips: chips(p), ...(this.setup.rebuy && { net: net(p), buys: p.buys }) }));
    this.early = early && (this.setup.rebuy || list.filter(p => chips(p) > 0).length > 1);      // one player left is a proper win, called or not
    this.phase = 'podium'; this.send();
  }
  // the VIP calls it: after this hand, right now, or never mind
  end(when = 'now') {
    if (this.phase !== 'playing') return;
    if (when === 'cancel') { this.ending = false; return this.send(); }
    if (when === 'hand' && !this.idle && !this.sleeping) { this.ending = true; return this.send(); }
    // an unfinished hand is called off and everyone gets their chips back
    for (const s of this.table.seats) if (s && this.table.phase !== 'over') { s.chips += s.total; s.total = s.bet = 0; }
    for (const p of this.players) if (this.table.at(p.seat)?.chips) p.place = null;
    this.finish(true);
  }
  again() {
    if (this.phase !== 'podium') return;
    this.phase = 'lobby'; this.podium = null; this.early = false; this.players = this.players.filter(p => !p.gone && (p.bot || p.sock));
    for (const p of this.players) Object.assign(p, { out: false, place: null, won: null, away: false });
    this.fillSeats(); this.pickVip(); this.send(); this.freeClaims();
  }

  // ---- messages from phones
  handle(sock, m) {
    this.touched = Date.now();
    const p = sock.seatOf;
    if (!p || p.gone) return;
    if (m.t === 'chat') return this.talk(p, m.text);
    if (this.watchers.has(p)) return;
    const vip = () => { if (!p.vip) throw new Fault('bad', 'Only the VIP can do that.'); };
    switch (m.t) {
      case 'setup': {
        vip(); const s = this.setup, lobby = this.phase === 'lobby';
        if (WORLDS.includes(m.world)) s.world = m.world;
        if (['off', 'clean', 'dirty'].includes(m.trash)) s.trash = m.trash;
        if (lobby && CHIPS.includes(m.chips)) s.chips = m.chips;
        if (lobby && Object.hasOwn(SPEED, m.speed)) s.speed = m.speed;
        if (lobby && typeof m.rebuy === 'boolean') s.rebuy = m.rebuy;
        return this.send();
      }
      case 'bot': {
        vip(); const name = BOTS.find(n => ![...this.players, ...this.watchers].some(q => skel(q.name) === skel(n))) || 'Lucky';
        const b = { name, face: typeof m.face === 'string' ? this.goodFace(m.face) : null, key: newKey(), sock: null, bot: true };
        if (!this.seatWatcher(b)) throw new Fault('bad', 'No free seat right now.');
        this.nudge(); return this.send([{ t: 'joined', seat: b.seat }]);
      }
      case 'kick': { vip(); const q = this.bySeat(m.seat); if (q && q !== p) this.remove(q); return; }
      case 'admit': vip(); return this.admit(m.seat, m.n, m.ok);
      case 'start': vip(); return this.startGame();
      case 'pause': vip(); this.setPaused(true); return this.send();
      case 'resume': vip(); this.setPaused(false); this.nudge(); return this.send();
      case 'end': vip(); return this.end(m.when);
      case 'again': vip(); return this.again();
      case 'face': { const f = this.goodFace(m.face); if (this.phase === 'lobby' && f && !this.players.some(q => q !== p && q.face === f)) p.face = f; return this.send(); }
      case 'act':
        if (this.phase !== 'playing' || this.paused || !this.open || this.table.turn !== p.seat || m.n !== this.table.actionNo) return this.tell(sock);
        try { this.move(p, m.kind, m.to); p.missed = 0; p.away = false; } catch (e) { sock.say({ t: 'error', code: 'bad', text: 'That move is not allowed right now.' }); this.tell(sock); }
        return;
      case 'react':
        if (!REACTIONS.includes(m.id) || Date.now() - (p.reacted || 0) < 1500) return;
        p.reacted = Date.now(); return this.send([{ t: 'react', seat: p.seat, id: m.id }]);
      case 'show': if (this.canShow(p)) this.send(this.table.show(p.seat)); return;
      case 'rebuy': if (this.canRebuy(p)) { this.buyIn(p); this.nudge(); this.send(); } return;
      case 'back':
        if (Date.now() - (p.backed || 0) < 1500) return;
        p.backed = Date.now(); p.away = false; p.missed = 0; this.nudge(); return this.send();
    }
  }
  canShow(p) { const s = this.table.at(p.seat); return this.phase === 'playing' && this.table.phase === 'over' && !!s?.cards && !s.shown; }
  canRebuy(p) { return this.phase === 'playing' && this.setup.rebuy && p.out && ['over', 'idle'].includes(this.table.phase) || (this.phase === 'playing' && this.setup.rebuy && p.out && !this.table.inHand(p.seat)); }

  // ---- what each screen may see
  common() {
    const T = this.table, playing = this.phase === 'playing', now = Date.now();
    const lvl = playing ? this.level() : 0, len = SPEED[this.setup.speed].level * 60000;
    return {
      code: this.code, phase: this.phase, paused: this.paused, setup: this.setup, now, watchers: this.watchers.size, podium: this.podium, early: this.phase === 'podium' && !!this.early, ending: this.ending,
      players: this.players.filter(p => !p.gone || T.inHand(p.seat)).map(p => {
        const s = playing ? T.at(p.seat) : null, shown = !!(s?.cards && s.shown);
        return {
          seat: p.seat, name: p.name, face: p.face, bot: p.bot, vip: !!p.vip, online: p.bot || !!p.sock, away: p.away, chips: s ? s.chips : this.setup.chips,
          dealt: !!s?.cards, folded: !!(s?.cards && s.folded), allIn: !!(s?.cards && !s.folded && s.chips === 0 && T.phase !== 'over'), bet: s?.bet || 0, last: s?.last || null,
          cards: shown ? s.cards : null, hand: shown ? best([...s.cards, ...T.board]).name : null, out: p.out, place: p.place,
        };
      }),
      table: !playing ? null : {
        handNo: T.handNo, step: T.phase, button: T.button, ...this.blinds(this.lastLevel),
        nextBlinds: this.setup.rebuy || lvl >= STEPS.length - 1 ? null : { ...this.blinds(lvl + 1), at: this.levelStart + (lvl + 1) * len + (this.paused ? now - this.pausedAt : 0) },
        board: T.board, street: T.street, pot: T.potTotal(), pots: T.phase === 'over' || T.phase === 'idle' ? [] : T.pots(true),
        turn: this.open ? T.turn : null, clock: this.open ? { ends: this.paused ? now + this.left : this.due, total: this.clockTotal } : null, results: T.phase === 'over' ? T.results : null,
      },
    };
  }
  you(w) {
    if (this.watchers.has(w)) return { seat: null, vip: false, watching: true, away: false, cards: null, folded: false, hand: null, act: null, canShow: false, canRebuy: false, won: null };
    const T = this.table, s = this.phase === 'playing' ? T.at(w.seat) : null;
    const act = this.open && !this.paused && T.turn === w.seat ? { n: T.actionNo, ...T.legal(), pot: this.potAll(), bb: T.bb } : null;
    return { seat: w.seat, vip: !!w.vip, watching: false, away: w.away, cards: s?.cards || null, folded: !!(s?.cards && s.folded), hand: s?.cards ? best([...s.cards, ...T.board]).name : null,
      act, canShow: this.canShow(w), canRebuy: this.canRebuy(w), won: T.phase === 'over' ? w.won : null,
      ...(w.vip && this.claims.size && { asks: [...this.claims].map(([p, c]) => ({ seat: p.seat, name: p.name, n: c.n })) }) };
  }
  // The board, showdown hands and results' cards belong to the TV. A phone is sent no cards but its owner's.
  view(sock, base) { return sock.seatOf ? { ...this.noCards(base), you: this.you(sock.seatOf) } : { ...base, join: this.join }; }
  noCards(b) {
    const { board, ...table } = b.table || {};
    if (table.results) table.results = table.results.map(({ cards, ...r }) => r);
    return { ...b, table: b.table && table, players: b.players.map(({ cards, ...p }) => p) };
  }
  phoneEvents(ev) { return ev.map(({ cards, hands, pots, ...e }) => ({ ...e, ...(hands && { hands: hands.map(h => ({ seat: h.seat, name: h.name })) }), ...(pots && { pots: pots.map(({ cards, ...q }) => q) }) })); }
  tell(sock) { sock.say({ t: 'state', state: this.view(sock, this.common()), events: [] }); }
  send(events = [], fresh) {      // fresh: a phone that just arrived gets the picture, not the replay
    const base = this.common();
    const forPhones = this.phoneEvents(events);
    for (const s of this.screens) s.say({ t: 'state', state: this.view(s, base), events });
    for (const p of [...this.players, ...this.watchers]) p.sock?.say({ t: 'state', state: this.view(p.sock, base), events: p.sock === fresh ? [] : forPhones });
  }
  close() { clearTimeout(this.timer); clearTimeout(this.mouthing); }

  // ---- surviving a page refresh, when the TV's own browser runs the room (online/)
  save() {
    const { rand, ...table } = this.table, people = l => [...l].map(({ sock, ...p }) => p);
    const keep = Object.fromEntries(['code', 'key', 'phase', 'paused', 'podium', 'setup', 'levelStart', 'lastLevel', 'idle', 'sleeping', 'pausedAt', 'ending', 'early', 'chat'].map(k => [k, this[k]]));
    return JSON.stringify({ keep, table, players: people(this.players), stacks: [...(this.stacks || [])], at: Date.now() });
  }
  static load(text) {
    const d = JSON.parse(text), r = new Room(d.keep.code);
    Object.assign(r, d.keep); r.setup.trash ??= 'dirty'; Object.assign(r.table, d.table); r.stacks = new Map(d.stacks);
    const gap = Date.now() - d.at; if (r.levelStart) r.levelStart += gap; if (r.pausedAt) r.pausedAt += gap;
    r.players = d.players.map(p => ({ ...p, sock: null, lostAt: p.bot ? 0 : Date.now() }));
    if (r.phase === 'playing' && !r.idle && !r.sleeping) {
      const go = () => r.table.phase === 'bet' ? r.ask() : r.advance();
      if (r.table.phase === 'bet' && r.paused) { r.open = true; r.asked = r.table.turn; r.clockTotal = 30000; r.wait(30000, () => r.timeUp()); }
      else r.wait(3000, go);      // a moment for the phones to find their way back
    }
    // the VIP's phone may not be one of those that come back
    setTimeout(() => { r.pickVip(); r.send(); }, 20500).unref?.();
    return r;
  }
}
