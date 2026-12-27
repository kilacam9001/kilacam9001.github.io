// The room's chat, on a page of its own over the game. Built once and then hidden or shown, so half-typed words are never lost.
// Everything anyone typed goes in as plain text (h's `text`), never as HTML.
import { h, setText, store, portrait } from './play-ui.js';

const MAX = 120, KEEP = 300;
let hooks = {}, open = false, lines = [], seen = 0, code = '', stick = true, pending = null, onlineNow = true, turnKey = '';

const same = (a, b) => String(a).normalize('NFC').toLowerCase() === String(b).normalize('NFC').toLowerCase();
const own = l => same(l.name, hooks.myName());
const bots = new Set();       // computer players talk too, but quietly: a dot instead of a number, and nothing pops up
const real = l => !own(l) && !bots.has(l.name);

// ---- the page
const log = h('div', { class: 'lines', role: 'log', 'aria-label': 'Messages', tabindex: '0' });
const pile = h('div', { class: 'pile' });
const empty = h('p', { class: 'empty', text: 'Nobody has said anything yet. Go first.' });
log.append(pile);
const input = h('input', { type: 'text', maxlength: MAX, enterkeyhint: 'send', autocomplete: 'off', autocapitalize: 'sentences', placeholder: 'Say something', 'aria-label': 'Message' });
const left = h('small', { class: 'left', 'aria-hidden': 'true' });
const go = h('button', { type: 'submit', class: 'btn main', text: 'Send' });
const note = h('p', { class: 'note', role: 'status' });
const fresh = h('button', { type: 'button', class: 'btn main fresh', text: 'New messages', hidden: true, onclick: () => bottom() });
const turnText = h('span'), turnSecs = h('b', { 'aria-hidden': 'true' });
const turnBar = h('div', { class: 'turnbar', hidden: true }, h('p', {}, turnText, turnSecs), h('button', { type: 'button', class: 'btn', text: 'Play my hand', onclick: () => hide() }));
const form = h('form', { novalidate: true, onsubmit: e => { e.preventDefault(); post(); } }, note, h('div', { class: 'say' }, h('div', { class: 'box' }, input, left), go));
const page = h('section', { class: 'chat', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Chat', tabindex: '-1', hidden: true },
  h('header', {}, h('h2', { text: 'Chat' }), h('button', { type: 'button', class: 'menu', text: 'Close', onclick: () => hide() })),
  turnBar, h('div', { class: 'mid' }, log, fresh), form);

// ---- drawing lines
function row(l, before) {
  const mine = own(l), more = before && same(before.name, l.name) && before.seat === l.seat && l.at - before.at < 180000;
  const el = h('div', { class: `line${mine ? ' own' : ''}${more ? ' more' : ''}` },
    !mine && (more ? h('i', { class: 'gap' }) : portrait(l.face, l.name)),
    h('div', { class: 'said' }, h('small', { class: more || mine ? 'sr' : 'by', text: mine ? 'You' : l.name }), h('p', { text: l.text })));
  el.dataset.id = l.id + '@' + l.at;
  return el;
}
const bottom = () => { stick = true; fresh.hidden = true; log.scrollTop = log.scrollHeight; };
function redraw() {
  // remember which line the reader was on, and put it back in the same spot
  const top = log.scrollTop, held = !stick && [...pile.children].find(e => e.offsetTop + e.offsetHeight > top), gap = held ? held.offsetTop - top : 0;
  pile.replaceChildren(...(lines.length ? lines.map((l, i) => row(l, lines[i - 1])) : [empty]));
  if (stick) return bottom();
  const again = held && [...pile.children].find(e => e.dataset.id === held.dataset.id);
  if (again) log.scrollTop = again.offsetTop - gap;
}

export function chatLines(m, room) {
  const list = (Array.isArray(m.list) ? m.list : []).filter(l => l && typeof l.text === 'string');
  if (room !== code) { code = room; lines = []; const s = store.get('seen'); seen = s?.code === code ? s.id : 0; stick = true; }
  for (const l of list) if (hooks.isBot(l)) bots.add(l.name); else if (l.seat !== null) bots.delete(l.name);
  if (m.all) {
    lines = list; if (seen > (lines.at(-1)?.id || 0)) seen = 0;       // the numbers only go up, so this is a new table
    redraw(); settle(list);
  } else {
    const last = lines.at(-1)?.id || 0, add = list.filter(l => l.id > last);
    if (!add.length) return;
    const at = lines.length; lines.push(...add);
    settle(add);
    if (lines.length > KEEP && stick) { lines = lines.slice(-KEEP / 2); redraw(); }
    else {
      if (!at) pile.replaceChildren();
      pile.append(...add.map((l, i) => row(l, lines[at + i - 1])));
      if (stick || add.some(own)) bottom(); else fresh.hidden = false;
    }
    const other = add.filter(real).at(-1);
    if (other && !open) hooks.peek?.(other);
  }
  count();
}

// ---- how many are waiting
function count() {
  const last = lines.at(-1)?.id || 0;
  if (open && !document.hidden && last !== seen) { seen = last; store.set('seen', { code, id: seen }); }
  for (const b of document.querySelectorAll('.chatbtn')) dress(b);
}
function dress(b) {
  const waiting = lines.filter(l => l.id > seen && !own(l)), n = waiting.filter(real).length, c = b.lastChild;
  setText(c, n > 99 ? '99+' : n ? String(n) : ''); c.hidden = !waiting.length; c.classList.toggle('dot', !n);
  b.setAttribute('aria-label', n ? `Chat, ${n} new` : 'Chat');
}
export function chatButton(cls, text = 'Chat') {
  const b = h('button', { type: 'button', class: cls + ' chatbtn', onclick: show }, h('span', { text }), h('i', { class: 'count', hidden: true }));
  dress(b);
  return b;
}

// ---- sending. The words stay in the box until the room has them.
function post() {
  const text = input.value.replace(/\s+/g, ' ').trim();
  input.focus({ preventScroll: true });
  if (!text || pending) return;
  if (!onlineNow || hooks.send({ t: 'chat', text }) === false) return notice('No connection right now. Your message is still here.');
  notice('');
  pending = { raw: input.value, text, after: lines.at(-1)?.id || 0, timer: setTimeout(() => { pending = null; go.classList.remove('busy'); notice('That didn\u2019t send. Try again.'); }, 5000) };
  go.classList.add('busy');
}
function settle(list) {
  if (!pending || !list.some(l => l.id > pending.after && own(l))) return;
  if (input.value.startsWith(pending.raw)) input.value = input.value.slice(pending.raw.length);      // keep anything typed since
  freed(); stick = true; room();
}
function freed() { clearTimeout(pending?.timer); pending = null; go.classList.remove('busy'); }
export function chatRefused(text) { if (!pending) return false; freed(); notice(text); return true; }
let noteTimer;
function notice(t) { setText(note, t); clearTimeout(noteTimer); if (t && onlineNow) noteTimer = setTimeout(() => setText(note, ''), 4500); }
export function chatNotice(t) { if (open) notice(t); return open; }
function room() { const n = MAX - input.value.length; setText(left, n <= 20 ? String(n) : ''); }
input.addEventListener('input', room);
// pressing Send must not take the keyboard away
go.addEventListener('mousedown', e => e.preventDefault());

// ---- open and close
export const chatOpen = () => open;
function show() {
  if (open) return;
  open = true; page.hidden = false; page.classList.remove('kb');
  place(); redraw(); bottom(); count(); notice(onlineNow ? '' : LOST);
  page.focus({ preventScroll: true });
  try { history.pushState({ chat: 1 }, ''); } catch { /* the Close button still works */ }      // the phone's own Back button closes the chat
  hooks.opened?.();
}
function hide(popped) {
  if (!open) return;
  open = false; input.blur(); page.hidden = true; count();
  if (popped !== true && history.state?.chat) history.back();
  scrollTo(0, 0);
  hooks.closed?.();
}
export const closeChat = () => hide();
export function forgetChat() { hide(); freed(); lines = []; code = ''; input.value = ''; redraw(); }
addEventListener('popstate', () => hide(true));
addEventListener('keydown', e => { if (e.key === 'Escape' && open) hide(); });
document.addEventListener('visibilitychange', count);
log.addEventListener('scroll', () => { if (!open) return; stick = log.scrollHeight - log.scrollTop - log.clientHeight < 48; if (stick) fresh.hidden = true; }, { passive: true });

// the list gets shorter when a notice, your turn or the keyboard takes some of it: stay with the newest line
new ResizeObserver(() => { if (open && stick) log.scrollTop = log.scrollHeight; }).observe(log);

// ---- the keyboard. iPhones do not shrink the page for it: they slide the page about underneath. visualViewport is the part
// still in sight, so the chat is kept exactly there.
const vv = window.visualViewport;
let full = 0, wide = 0;       // the tallest the page has been at this width, to tell the keyboard from browser bars
function place() {
  if (!open || (vv && vv.scale > 1.02)) return;
  const height = vv ? vv.height : innerHeight;
  if (innerWidth !== wide) { wide = innerWidth; full = 0; }
  full = Math.max(full, height);
  page.style.top = (vv ? Math.max(0, vv.offsetTop) : 0) + 'px'; page.style.height = height + 'px';
  page.classList.toggle('kb', document.activeElement === input && height < full - 120);
}
for (const t of ['resize', 'scroll']) vv?.addEventListener(t, place);
addEventListener('resize', place);
for (const t of ['focus', 'blur']) input.addEventListener(t, () => { place(); setTimeout(place, 350); });

// ---- what the game tells the chat
const LOST = 'Lost the connection. Getting you back in.';
export function chatOnline(on) {
  if (on === onlineNow) return;
  onlineNow = on; if (!on && pending) { clearTimeout(pending.timer); pending.timer = setTimeout(() => { freed(); notice('That didn\u2019t send. Try again.'); }, 9000); }
  notice(on ? '' : LOST);
}
export function chatTurn(text) {      // '' when it is not your turn
  if (text === turnKey) return;
  turnKey = text; turnBar.hidden = !text; setText(turnText, text); if (!text) setText(turnSecs, '');
}
export const chatSecs = s => setText(turnSecs, s);
export function startChat(h_) { hooks = h_; document.body.append(page); redraw(); }
