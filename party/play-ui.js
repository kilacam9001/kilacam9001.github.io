// Small building blocks for the phone screen: elements, sheets, card art, characters. Text always goes in as text, never as HTML.
import ART from '../assets/deck/manifest.js';

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false));
  return el;
}
export const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
// shrink a one-line heading until it fits its fixed slot
export function fit(el, max, min = 17) {
  const key = el.textContent + el.clientWidth + max + document.body.dataset.world;
  if (el._fit === key) return;
  el._fit = key;
  let s = max; el.style.fontSize = s + 'px';
  while (s > min && el.scrollWidth > el.clientWidth) el.style.fontSize = (s -= 1) + 'px';
}

// localStorage can throw in private browsing
export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('riverhouse:' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('riverhouse:' + k, JSON.stringify(v)); } catch { /* play on without it */ } },
  del(k) { try { localStorage.removeItem('riverhouse:' + k); } catch { /* nothing saved */ } },
};

// ---- sheets
let open = null;
export function closeSheet() {
  if (!open) return;
  const s = open; open = null;
  s.wrap.remove(); document.getElementById('app').inert = false;
  dispatchEvent(new Event('sheetclosed'));
  s.back?.focus?.({ preventScroll: true }); s.onclose?.();
}
export const sheetId = () => open?.id || null;
export function sheet(id, title, body, { onclose, cls = '', focus } = {}) {
  closeSheet();
  const back = document.activeElement;
  const born = performance.now();
  document.querySelector('.toast')?.remove();
  const box = h('div', { class: 'sheet ' + cls, role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' }, body);
  const wrap = h('div', { class: 'veil', onclick: e => { if (e.target === wrap && performance.now() - born > 350) closeSheet(); } }, box);
  // a second tap meant for the button underneath must not land on something in the sheet
  wrap.addEventListener('click', e => { if (performance.now() - born < 350 && e.detail) { e.stopPropagation(); e.preventDefault(); } }, true);
  document.body.append(wrap);
  document.getElementById('app').inert = true;
  open = { id, wrap, back, onclose };
  (focus || box).focus({ preventScroll: true });
}
export function ask(id, title, detail, yes, no, go, opts) {
  sheet(id, title, [
    h('h2', { text: title }), detail && h('p', { text: detail }),
    h('div', { class: 'pair' },
      h('button', { class: 'btn ghost', type: 'button', text: no, onclick: closeSheet }),
      h('button', { class: 'btn main', type: 'button', text: yes, onclick: () => { closeSheet(); go(); } })),
  ], opts);
}
addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

// ---- card art
const sheets = {};
const deckFor = world => ART.cards[world] ? world : 'skyline';
function art(world) {
  const d = deckFor(world);
  return sheets[d] ||= new Promise((ok, no) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => { delete sheets[d]; no(new Error('no deck')); };
    im.src = new URL(`../assets/deck/${d}.webp`, import.meta.url).href;
  });
}
export const warm = world => { art(world).catch(() => {}); };
const SUIT = { S: ['\u2660\uFE0E', 'Spades'], H: ['\u2665\uFE0E', 'Hearts'], D: ['\u2666\uFE0E', 'Diamonds'], C: ['\u2663\uFE0E', 'Clubs'] };
const RANK = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack', T: 'Ten', 9: 'Nine', 8: 'Eight', 7: 'Seven', 6: 'Six', 5: 'Five', 4: 'Four', 3: 'Three', 2: 'Two' };
export const cardName = c => `${RANK[c[0]]} of ${SUIT[c[1]][1]}`;
export function drawCard(cv, world, id) {
  const key = world + id;
  if (cv.dataset.key === key) return;
  cv.dataset.key = key; cv.width = 360; cv.height = 503;
  const c = cv.getContext('2d');
  // a plain card shows straight away, and stays if the art cannot load
  c.fillStyle = id === 'back' ? '#5a2330' : '#f3ecdc'; c.fillRect(0, 0, 360, 503);
  if (id !== 'back') {
    c.fillStyle = 'HD'.includes(id[1]) ? '#a3202c' : '#1d1720'; c.textAlign = 'center';
    c.font = 'bold 84px Georgia,serif'; c.fillText(id[0] === 'T' ? '10' : id[0], 62, 90);
    c.font = '170px Georgia,serif'; c.fillText(SUIT[id[1]][0], 180, 320);
  }
  art(world).then(im => {
    if (cv.dataset.key !== key) return;
    const i = ART.cards[deckFor(world)].indexOf(id);
    if (i >= 0) c.drawImage(im, (i % 9) * 360, (i / 9 | 0) * 503, 360, 503, 0, 0, 360, 503);
  }).catch(() => { if (cv.dataset.key === key) cv.dataset.key = ''; });
}

// ---- characters. Until the portraits exist, coloured initials stand in with the same kind of ids.
const TINTS = ['#2b4a7a', '#8d2f3c', '#2f6b57', '#8a5a1e', '#5b3a86', '#1f6d7d'];
export let FACES = ['saloon', 'nightclub'].flatMap((w, i) => 'SHDC'.split('').flatMap((s, j) => 'KQJ'.split('').map((r, k) =>
  ({ id: `${w}_${r}${s}`, name: `${RANK[r]} of ${SUIT[s][1]}`, img: null, tint: TINTS[(i * 3 + j + k * 2) % 6], short: r }))));
export async function loadFaces() {
  try {
    const list = (await import('./faces.js')).default;
    if (list?.length) FACES = list.map(f => ({ ...f, img: f.img && new URL(f.img, new URL('./faces.js', import.meta.url)).href }));
  } catch { /* initials it is */ }
}
export function portrait(id, name) {
  const f = FACES.find(x => x.id === id);
  const words = String(name || f?.name || '?').replace(/^The /, '').split(/\s+/).filter(w => w !== 'of');
  const el = h('span', { class: 'face', 'aria-hidden': 'true' }, h('b', { text: words.slice(0, 2).map(w => [...w][0]).join('').toUpperCase() }));
  el.style.setProperty('--tint', f?.tint || '#5a4a66');
  if (f?.img) {
    const im = h('img', { alt: '', draggable: 'false', decoding: 'async' });
    im.onerror = () => im.remove();
    im.src = f.img; el.append(im);
  }
  return el;
}
