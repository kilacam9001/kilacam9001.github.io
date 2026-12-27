// Small pieces the TV draws: portraits with their countdown ring, reactions, and words for amounts and places.
let faces = new Map();
export const loadFaces = async () => { try { const m = await import('./faces.js'); faces = new Map(m.default.map(f => [f.id, { ...f, src: new URL(f.img, new URL('./faces.js', import.meta.url)).href }])); } catch { /* coloured initials are used instead */ } };

export const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
export const set = (e, text) => { text = String(text); if (e.textContent !== text) e.textContent = text; };
export const num = n => Number(n || 0).toLocaleString('en-US');
export const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
export const names = list => list.length < 2 ? list[0] || '' : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;

// shrink a line of text until it fits, but never below `floor` of its normal size
export function fit(e, max, floor = .5) {
  e.style.fontSize = ''; const w = e.scrollWidth, room = max ?? e.clientWidth;
  if (w > room + 1) e.style.fontSize = Math.max(floor, room / w * .985) * parseFloat(getComputedStyle(e).fontSize) + 'px';
}

const TINTS = ['#8e2018', '#2b4a7a', '#2f6b45', '#94590f', '#6b3277', '#1f6a72', '#a03c5e', '#5b4a2a'];
const SHAPES = {
  skyline: 'M50 1H75L99 25V75L75 99H25L1 75V25L25 1Z',
  riviera: 'M50 1A49 49 0 0 1 99 50V99H1V50A49 49 0 0 1 50 1Z',
  saloon: 'M50 1H99V99H1V1Z',
  nightclub: 'M50 1A49 49 0 0 1 50 99A49 49 0 0 1 50 1Z',
};
const NS = 'http://www.w3.org/2000/svg';
export function portrait(p, world) {
  const e = h('div', 'pic'), box = h('div', 'img');
  const f = p && faces.get(p.face);
  if (p) {
    box.style.setProperty('--tint', f?.tint || TINTS[(p.seat || 0) % 8]);
    box.append(h('span', '', [...(p.name || '?')][0].toUpperCase()));
    if (f) { const i = new Image(); i.alt = ''; i.onerror = () => i.remove(); i.src = f.src; box.append(i); }
  }
  const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 100 100');
  for (const c of ['bed', 'run']) { const q = document.createElementNS(NS, 'path'); q.setAttribute('class', c); q.setAttribute('d', SHAPES[world] || SHAPES.saloon); q.setAttribute('pathLength', '100'); s.append(q); }
  e.append(box, s);
  return e;
}

const REACT = {
  nice: ['Nice!', 'M7 11v9H4v-9zM7 12l4-8c2 0 2.600 1.500 2.200 3.200L12.600 10H19c1.500 0 2 1.200 1.700 2.400l-1.600 6c-.3 1-1 1.600-2.100 1.600H7'],
  haha: ['Ha ha!', 'M4 9.500l3-2 2 2M15 9.500l2-2 3 2M4.500 13h15c-.5 4.500-3.300 7-7.500 7s-7-2.500-7.500-7z'],
  ouch: ['Ouch!', 'M12 2l2 6 6-3-3 6 5 3-6 1 1 6-5-4-5 4 1-6-6-1 5-3-3-6 6 3z'],
  bluff: ['Bluff?', 'M2 12c3-5 6.300-7 10-7s7 2 10 7c-3 5-6.300 7-10 7s-7-2-10-7zM12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z'],
  hurry: ['Hurry up!', 'M6 2.500h12M6 21.500h12M7.500 2.500c0 5 4.500 6.500 4.500 9.500s-4.500 4.500-4.500 9.500M16.500 2.500c0 5-4.500 6.500-4.500 9.500s4.500 4.500 4.500 9.500M10 18.500h4'],
  cheers: ['Cheers!', 'M3 5l7 2-1.500 5.500c-.5 1.500-2 2-3.300 1.600S3 12.500 3.300 11zM5.500 14.500L4 20.500M2 20l4.500 1.200M21 5l-7 2 1.500 5.500c.5 1.500 2 2 3.300 1.600S21 12.500 20.700 11zM18.500 14.500l1.500 6M22 20l-4.500 1.200M12 1.500v2M8.500 2.500l.7 1.500M15.500 2.500l-.7 1.500'],
};
export function reaction(id) {
  const [word, d] = REACT[id] || []; if (!word) return null;
  const e = h('div', 'react'), i = h('div'), s = document.createElementNS(NS, 'svg'), q = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); q.setAttribute('d', d); s.append(q); i.append(s, h('span', '', word)); e.append(i);
  return e;
}

const SUIT = {
  S: 'M12 2C9 7 3 10 3 14.800c0 4.400 5.600 5.600 8 2.200-.2 2.200-1.200 3.800-2.800 5h7.600c-1.600-1.200-2.600-2.800-2.800-5 2.400 3.400 8 2.200 8-2.200C21 10 15 7 12 2z',
  H: 'M12 21.500C8 17.500 2.500 13.500 2.500 8.300 2.500 2.800 9.500 1.800 12 6.500c2.500-4.700 9.500-3.700 9.500 1.800 0 5.200-5.500 9.200-9.500 13.200z',
  D: 'M12 1.500L20 12l-8 10.500L4 12z',
  C: 'M12 2a4.700 4.700 0 0 1 3.900 7.300 4.700 4.700 0 1 1-2.900 7.400c.2 2.300 1.200 4 2.800 5.300H8.200c1.600-1.300 2.600-3 2.800-5.300a4.700 4.700 0 1 1-2.900-7.400A4.700 4.700 0 0 1 12 2z',
};
// a card said in one glance: rank and suit, big enough for the far end of the sofa
export function index(card) {
  const e = h('span', `idx ${'HD'.includes(card[1]) ? 'red' : 'black'}`, card[0] === 'T' ? '10' : card[0]);
  const s = document.createElementNS(NS, 'svg'), q = document.createElementNS(NS, 'path'); s.setAttribute('viewBox', '0 0 24 24'); q.setAttribute('d', SUIT[card[1]]); s.append(q); e.append(s);
  return e;
}
