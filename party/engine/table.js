// No-limit Texas Hold'em for 2 to 8 seats. No clocks and no network in here: the room calls start(), act() and
// step(), and gets back a list of events describing what just happened.
//
// phase: idle -> dealing -> bet <-> collect -> (reveal) -> street -> bet ... -> showdown -> award -> over
// 'bet' waits for act(). Every other phase moves on with step(), so the room decides how long each moment lasts.
import { best, compare, shuffled } from './cards.js';

export const UNIT = 5;       // the smallest chip; every stack and bet is a multiple of it
const STREETS = ['preflop', 'flop', 'turn', 'river'];

export class Table {
  constructor(rand) { this.rand = rand; this.seats = Array(8).fill(null); this.button = -1; this.handNo = 0; this.phase = 'idle'; this.clear(); }

  clear() { this.board = []; this.street = null; this.turn = -1; this.currentBet = 0; this.minRaise = 0; this.runout = false; this.results = null; this.actionNo ??= 0; }

  sit(seat, id, chips) { this.seats[seat] = { id, seat, chips, cards: null, bet: 0, total: 0, folded: true, last: null, shown: false, away: false }; }
  leave(seat) {      // only between hands; mid-hand the room folds them first
    if (this.inHand(seat) && !['idle', 'over'].includes(this.phase)) throw new Error('still in the hand');
    this.seats[seat] = null;
  }

  at(seat) { return this.seats[seat]; }
  inHand(seat) { return !!this.seats[seat]?.cards; }
  live() { return this.seats.filter(p => p?.cards && !p.folded); }
  ready() { return this.seats.filter(p => p && p.chips > 0 && !p.away); }
  after(seat, ok) { for (let i = 1; i <= 8; i++) { const p = this.seats[(seat + i + 8) % 8]; if (p && ok(p)) return p; } return null; }

  start(sb, bb) {
    if (!['idle', 'over'].includes(this.phase)) throw new Error('hand in progress');
    const ready = this.ready();
    if (ready.length < 2) throw new Error('need two players');
    this.clear();
    for (const p of this.seats) if (p) Object.assign(p, { cards: null, bet: 0, total: 0, folded: true, last: null, acted: null, shown: false });
    const plays = p => ready.includes(p);
    this.handNo++; this.sb = sb; this.bb = bb;
    const { small, big } = this.moveBlinds(ready, plays);
    this.deck = shuffled(this.rand);
    for (const p of ready) { p.cards = []; p.folded = false; }
    const order = []; let q = this.after(this.button, plays);
    for (let i = 0; i < ready.length; i++) { order.push(q.seat); q = this.after(q.seat, plays); }
    for (let r = 0; r < 2; r++) for (const s of order) this.seats[s].cards.push(this.deck.pop());
    if (small) this.pay(small, sb);
    this.pay(big, bb);
    this.street = 'preflop'; this.currentBet = bb; this.minRaise = bb; this.bigSeat = big.seat;
    this.aggressor = -1;
    this.phase = 'dealing';
    return [
      { t: 'hand', no: this.handNo, button: this.button, sb, bb },
      ...(small ? [{ t: 'blind', seat: small.seat, kind: 'small', amount: small.bet, allIn: !small.chips }] : []),
      { t: 'blind', seat: big.seat, kind: 'big', amount: big.bet, allIn: !big.chips },
      { t: 'deal', order },
    ];
  }

  // The big blind always moves on to the next player, so nobody skips it or pays it twice. The small blind follows it and the
  // button follows that, even onto the seat of someone who has just been knocked out (a "dead" small blind or button).
  moveBlinds(ready, plays) {
    const two = ready.length === 2;
    let small, big;
    if (this.lastBig === undefined) {      // first hand
      this.button = this.after(this.button, plays).seat;
      small = two ? this.seats[this.button] : this.after(this.button, plays);
      big = this.after(small.seat, plays);
      this.lastSmall = small.seat;
    } else {
      big = this.after(this.lastBig, plays);
      if (two) { small = this.after(big.seat, plays); this.button = this.lastSmall = small.seat; }      // the button posts the small blind
      else {
        this.button = this.lastSmall; this.lastSmall = this.lastBig;
        small = plays(this.seats[this.lastSmall]) ? this.seats[this.lastSmall] : null;
        // going from two players to more, the old button may be the new big blind: put it just before the small blind
        const from = (a, b) => (b - a + 7) % 8;
        if (this.button === big.seat || this.button === this.lastSmall || from(this.button, this.lastSmall) > from(this.button, big.seat)) this.button = this.before(this.lastSmall, plays).seat;
      }
    }
    this.lastBig = big.seat;
    return { small, big };
  }
  before(seat, ok) { for (let i = 1; i <= 8; i++) { const p = this.seats[(seat - i + 8) % 8]; if (p && ok(p)) return p; } return null; }

  pay(p, amount) { const a = Math.min(amount, p.chips); p.chips -= a; p.bet += a; p.total += a; return a; }

  // what the player whose turn it is may do
  legal(seat = this.turn) {
    const p = this.seats[seat];
    if (this.phase !== 'bet' || !p || seat !== this.turn) return null;
    const toCall = Math.min(p.chips, Math.max(0, this.currentBet - p.bet)), max = p.bet + p.chips;
    const someoneLeft = this.live().some(q => q !== p && q.chips > 0);
    // a short all-in does not reopen the raising for someone who has already acted
    const open = p.acted === null || this.currentBet - p.acted >= this.minRaise;
    const canRaise = open && someoneLeft && max > this.currentBet;
    return { check: toCall === 0, toCall, canRaise, isBet: this.currentBet === 0, minTo: Math.min(max, this.currentBet + this.minRaise), maxTo: max };
  }

  act(seat, kind, to) {
    const L = this.legal(seat), p = this.seats[seat];
    if (!L) throw new Error('not your turn');
    let ev;
    if (kind === 'fold') { p.folded = true; ev = { kind: 'fold', amount: 0 }; }
    else if (kind === 'check') { if (!L.check) throw new Error('there is a bet to call'); ev = { kind: 'check', amount: 0 }; }
    else if (kind === 'call') { if (L.check) throw new Error('nothing to call'); ev = { kind: 'call', amount: this.pay(p, L.toCall) }; }
    else if (kind === 'raise') {
      if (!L.canRaise) throw new Error('no raise allowed');
      if (!Number.isInteger(to) || to > L.maxTo || to < L.minTo || (to % UNIT && to !== L.maxTo)) throw new Error('bad amount');
      const by = to - this.currentBet;
      ev = { kind: L.isBet ? 'bet' : 'raise', amount: this.pay(p, to - p.bet) };
      if (by >= this.minRaise) this.minRaise = by;
      this.currentBet = to; this.aggressor = seat;
    } else throw new Error('unknown move');
    p.acted = this.currentBet;
    ev = { t: 'act', seat, ...ev, to: p.bet, allIn: kind !== 'fold' && p.chips === 0 };
    p.last = { kind: ev.kind, to: p.bet, allIn: ev.allIn };
    this.actionNo++;
    this.next(seat);
    return [ev];
  }

  next(from) {
    const live = this.live(), can = live.filter(p => p.chips > 0);
    this.turn = -1; this.phase = 'collect';
    if (live.length < 2) return;
    // one player with chips left, already matching everyone: nothing to decide
    if (can.length === 0 || (can.length === 1 && can[0].bet >= Math.max(...live.filter(p => p !== can[0]).map(p => p.bet)))) return;
    const p = this.after(from, q => can.includes(q) && (q.acted === null || q.bet < this.currentBet));
    if (p) { this.turn = p.seat; this.phase = 'bet'; }
  }

  // someone walks away mid-hand: their cards are folded, whoever's turn it is
  quit(seat) {
    const p = this.seats[seat];
    if (['idle', 'over'].includes(this.phase) || !p?.cards || p.folded || this.live().length < 2) return [];
    if (this.phase === 'bet' && this.turn === seat) return this.act(seat, 'fold');
    p.folded = true; p.last = { kind: 'fold', to: p.bet, allIn: false };
    if (this.phase === 'bet') this.actionNo++;
    if (this.phase === 'bet' && this.live().length < 2) { this.turn = -1; this.phase = 'collect'; }
    return [{ t: 'act', seat, kind: 'fold', amount: 0, to: p.bet, allIn: false }];
  }

  step() {
    switch (this.phase) {
      case 'dealing': this.next(this.bigSeat); return [];
      case 'collect': return this.collect();
      case 'reveal': return this.dealStreet();
      case 'street':
        if (this.runout) { if (this.street === 'river') { this.phase = 'award'; return []; } return this.dealStreet(); }
        this.next(this.button); return [];
      case 'showdown': { this.phase = 'award'; return this.reveal(); }
      case 'award': return this.award();
      default: throw new Error('nothing to step in ' + this.phase);
    }
  }

  collect() {
    const ev = [], bets = this.seats.filter(p => p?.bet > 0).sort((a, b) => b.bet - a.bet);
    if (bets.length) {      // money nobody matched goes back, unless its owner left the table
      const extra = bets[0].bet - (bets[1]?.bet || 0);
      if (extra > 0 && !bets[0].folded) { const p = bets[0]; p.bet -= extra; p.total -= extra; p.chips += extra; ev.push({ t: 'refund', seat: p.seat, amount: extra }); }
    }
    const from = this.seats.filter(p => p?.bet > 0).map(p => ({ seat: p.seat, amount: p.bet }));
    for (const p of this.seats) if (p) { p.bet = 0; p.acted = null; if (!p.folded && p.last && !p.last.allIn) p.last = null; }
    if (from.length) ev.push({ t: 'collect', from, pot: this.potTotal() });
    this.currentBet = 0; this.minRaise = this.bb;
    const live = this.live();
    if (live.length === 1) { this.phase = 'award'; return ev; }
    if (this.street === 'river') { this.phase = 'showdown'; return ev; }
    if (live.filter(p => p.chips > 0).length < 2) { this.runout = true; this.phase = 'reveal'; return [...ev, ...this.reveal()]; }
    this.aggressor = -1;
    return [...ev, ...this.dealStreet()];
  }

  reveal() {
    const live = this.live(), first = live.find(p => p.seat === this.aggressor) || this.after(this.button, p => live.includes(p));
    const hands = []; let p = first;
    do {
      p.shown = true;
      hands.push({ seat: p.seat, cards: p.cards, name: best([...p.cards, ...this.board]).name });
      p = this.after(p.seat, q => live.includes(q));
    } while (p !== first);
    return [{ t: 'reveal', hands, runout: this.runout }];
  }

  dealStreet() {
    this.street = STREETS[STREETS.indexOf(this.street) + 1];
    this.deck.pop();     // burn
    const cards = Array.from({ length: this.street === 'flop' ? 3 : 1 }, () => this.deck.pop());
    this.board.push(...cards);
    this.phase = 'street';
    return [{ t: 'street', street: this.street, cards }];
  }

  potTotal() { return this.seats.reduce((a, p) => a + (p ? p.total - p.bet : 0), 0); }

  // main pot first, then side pots. settled: only chips already pulled in, not bets still in front of players
  pots(settled = false) {
    const put = p => p.total - (settled ? p.bet : 0);
    const all = this.seats.filter(p => p && put(p) > 0), live = this.live(), out = [];
    let prev = 0;
    for (const level of [...new Set(live.map(put))].filter(x => x > 0).sort((x, y) => x - y)) {
      const amount = all.reduce((sum, p) => sum + Math.max(0, Math.min(put(p), level) - prev), 0);
      out.push({ amount, seats: live.filter(p => put(p) >= level).map(p => p.seat) });
      prev = level;
    }
    const over = all.reduce((sum, p) => sum + Math.max(0, put(p) - prev), 0);
    if (over && out.length) out.at(-1).amount += over;
    return out;
  }

  award() {
    const live = this.live(), pots = this.pots(), contested = live.length > 1, ev = [];
    const rank = contested ? new Map(live.map(p => [p.seat, best([...p.cards, ...this.board])])) : null;
    const results = pots.map(({ amount, seats }, i) => {
      let win = seats;
      if (contested) { const top = seats.map(s => rank.get(s).score).reduce((a, b) => compare(a, b) >= 0 ? a : b); win = seats.filter(s => !compare(rank.get(s).score, top)); }
      // odd chips go to the first winners left of the button
      win = [...win].sort((a, b) => (a - this.button + 7) % 8 - (b - this.button + 7) % 8);
      const each = Math.floor(amount / win.length / UNIT) * UNIT; let odd = amount - each * win.length;
      const winners = win.map(seat => { const x = Math.min(UNIT, odd); odd -= x; this.seats[seat].chips += each + x; return { seat, amount: each + x }; });
      return { amount, side: i, winners, name: rank?.get(win[0]).name || null, cards: rank?.get(win[0]).cards || null };
    });
    for (const p of this.seats) if (p) p.total = 0;
    this.results = results; this.phase = 'over';
    ev.push({ t: 'win', pots: results, contested });
    for (const p of this.seats) if (p?.cards && p.chips === 0) ev.push({ t: 'bust', seat: p.seat });
    return ev;
  }

  // a winner nobody called, or anyone who folded, may show off after the hand
  show(seat) {
    const p = this.seats[seat];
    if (this.phase !== 'over' || !p?.cards || p.shown) throw new Error('nothing to show');
    p.shown = true;
    return [{ t: 'show', seat, cards: p.cards }];
  }
}
