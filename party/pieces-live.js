// Cards, chips, deck and dealer button for a live game. Things move because of events, but where they end up always comes
// from the state: every batch of events finishes with settle(state), which quietly corrects anything that differs.
import * as THREE from 'three';
import * as T from '../js/tex.js';
import { cardGeometry, chipGeometry } from '../js/geo.js';
import { fx } from '../js/fx.js';
import ART from '../assets/deck/manifest.js';
import { CW, CH, CT, CR, CTH, VALUES, BUTTONS, buttonFace, cardTexture, chipTexture, cache, loading } from '../js/pieces.js';

const PI = Math.PI, CHIP = 1.16, R = CR * CHIP, H = CTH * CHIP, GAP = R * 2.12;
const BIG = [...VALUES].reverse();

// ------------------------------------------------------------------ where everything goes, in metres; +z is toward the viewer
const mirror = ([x, z]) => [-x, z];
const L1 = { cards: [-.63, .5], stack: [-.31, .61], bet: [-.5, .345], label: [-.5, .43], button: [-.78, .345] };
const L2 = { cards: [-.945, .02], stack: [-.98, .29], bet: [-.8, .01], label: [-.81, .135], button: [-.8, -.15] };
const L3 = { cards: [-.62, -.5], stack: [-.95, -.34], bet: [-.625, -.285], label: [-.76, -.285], button: [-.4, -.44] };
const flip = (l, stack) => ({ ...Object.fromEntries(Object.entries(l).map(([k, v]) => [k, mirror(v)])), stack });
export const SEATS = [
  { cards: [0, .585], stack: [.32, .61], bet: [0, .375], label: [.17, .375], button: [-.265, .43] },
  L1, L2, L3,
  { cards: [0, -.575], stack: [-.31, -.61], bet: [0, -.412], label: [.17, -.412], button: [.25, -.47] },
  flip(L3, [.31, -.61]), flip(L2, [.95, -.34]), flip(L1, [.97, .29]),
].map((s, i) => ({ ...s, yaw: [0, -.72, -PI / 2, -2.42, PI, 2.42, PI / 2, .72][i] }));
export const SHOWN_SPAN = { w: CW * 1.28 * 1.88, h: CH * 1.28, tilt: .34 };       // two cards turned up at a seat
export const BOARD = { size: 1.9, gap: .292, z: .08, tilt: .24 };
const BACK = .77, SHOWN = 1.28, SHOWN_TILT = .34;
const DECK = [-.4, -.3], MUCK = [.4, -.3], POT = [-.1, -.305];
const DECO = ['TS', 'JS', 'QS', 'KS', 'AS'];

// ------------------------------------------------------------------ money
const total = chips => chips.reduce((a, c) => a + c.v, 0);
// a good looking handful worth exactly this much: at least `want` chips when the amount allows it
function breakdown(amount, want) {
  const n = {};
  for (const v of BIG) { n[v] = Math.floor(amount / v); amount -= n[v] * v; }
  let count = Object.values(n).reduce((a, b) => a + b, 0);
  for (let guard = 0; count < want && guard < 40; guard++) {
    // break the biggest chip that turns into a sensible number of smaller ones
    const v = BIG.find(b => b > 5 && n[b] > (guard > 20 ? 0 : 1)) || BIG.find(b => b > 5 && n[b]);
    if (!v) break;
    const w = BIG[BIG.indexOf(v) + 1];
    n[v]--; n[w] += v / w; count += v / w - 1;
  }
  return BIG.flatMap(v => Array(n[v]).fill(v));
}
const TALL = 11;       // chips in one column before another is started

const ease = {
  out: k => 1 - (1 - k) ** 3, inOut: k => k < .5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2, toss: k => 1 - (1 - k) ** 1.9, soft: k => k * k * (3 - 2 * k),
  // peel up a corner, wait, then over
  squeeze: k => k < .45 ? .16 * ease.soft(k / .45) : k < .62 ? .16 + .03 * (k - .45) / .17 : .19 + .81 * ease.inOut((k - .62) / .38),
};
const KEYS = ['x', 'y', 'z', 'yaw', 'flip', 'tilt', 'size', 'dim', 'glow'];

export function createLive(world, { still = false } = {}) {
  const group = new THREE.Group();
  const theme = ART.cards[world.id] ? world.id : 'skyline';
  const paint = theme === world.id && world.own || { card: world.card, edge: '#d8d2c4' };
  const chipTheme = ART.chips.includes(world.id) ? world.id : 'skyline';
  const accent = { skyline: '#ffb45c', riviera: '#ffd98a', saloon: '#ffc25e', nightclub: '#ff58c8' }[world.id] || '#ffc25e';
  // drop the painted cards of rooms we have left
  for (const [k, t] of cache) if (!k.startsWith('chip-') && !k.startsWith(theme) || k.startsWith('chip-') && !k.startsWith('chip-' + chipTheme)) { t.dispose(); cache.delete(k); }

  const rnd = T.rng(97), jit = a => (rnd() - .5) * a;
  let clock = 0, busy = 0, jobs = [], order = 0, moving = false, dirty = true;
  const at = (t, fn) => { jobs.push({ t: clock + t, n: order++, fn }); jobs.sort((a, b) => a.t - b.t || a.n - b.n); };

  // ---------------------------------------------------------------- cards
  const cg = cardGeometry(CW, CH, .0115, CT), flat = cg.attributes.position.array.slice(), flatN = cg.attributes.normal.array.slice();
  const crisp = m => { m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, vMapUv, -.6 )')); }; m.customProgramCacheKey = () => 'card'; return m; };
  const tone = new THREE.Color(paint.card[0]);
  const paper = map => crisp(new THREE.MeshPhysicalMaterial({ map, roughness: .6, specularIntensity: .3, clearcoat: .04, clearcoatRoughness: .35, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: paint.card[1], envMapIntensity: .15, color: tone }));
  const back = paper(cardTexture(theme, 'back'));
  const edge = new THREE.MeshStandardMaterial({ color: paint.edge, roughness: .8 });
  const haloT = T.tex(T.canvas(256, 320, (c, w, h) => {
    c.shadowColor = '#fff'; c.fillStyle = '#fff';
    for (const [b, a] of [[34, .9], [12, .8]]) { c.shadowBlur = b; c.globalAlpha = a; c.shadowOffsetX = 1000; c.beginPath(); c.roundRect(48 - 1000, 48, w - 96, h - 96, 14); c.fill(); }
  }));
  const haloG = new THREE.PlaneGeometry(CW * 1.6 * 1.0, CH * 1.43).rotateX(-PI / 2);
  function makeCard() {
    const face = paper(cardTexture(theme, 'back'));
    const mesh = new THREE.Mesh(cg.clone(), [face, back, edge]);
    mesh.castShadow = mesh.receiveShadow = true; mesh.rotation.order = 'YXZ'; mesh.visible = false;
    const halo = new THREE.Mesh(haloG, new THREE.MeshBasicMaterial({ map: haloT, color: new THREE.Color(accent).multiplyScalar(1.15), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.position.y = -.0025; halo.visible = false; mesh.add(halo);
    group.add(mesh);
    return { mesh, face, halo, id: null, on: false, bend: 0, m: null, p: { x: 0, y: 0, z: 0, yaw: 0, flip: PI, tilt: 0, size: 1, dim: 0, glow: 0 } };
  }
  const board = Array.from({ length: 5 }, makeCard);
  const hole = Array.from({ length: 8 }, () => [makeCard(), makeCard()]);
  const all = [...board, ...hole.flat()];
  const shade = new THREE.InstancedMesh(new THREE.PlaneGeometry(CW * 1.45, CH * 1.34).rotateX(-PI / 2),
    new THREE.MeshBasicMaterial({ map: T.tex(T.canvas(64, 64, c => { c.shadowColor = '#000'; c.shadowBlur = 9; c.shadowOffsetX = 100; c.fillStyle = '#000'; c.fillRect(-88, 12, 40, 40); })), transparent: true, depthWrite: false, opacity: .5 }), all.length);
  shade.frustumCulled = false; shade.renderOrder = -.5; group.add(shade);

  // The same painted card with its own corner index printed larger, so a couch can read it.
  const big = new Map();
  const [grow, growX, w, h] = { saloon: [1.75, 1.6, 60, 100], skyline: [1.34, 1.28, 68, 122], riviera: [1.34, 1.28, 68, 122] }[theme] || [1.2, 1.2, 68, 122];
  function jumbo(id) {
    if (big.has(id)) return big.get(id);
    const src = cardTexture(theme, id), t = T.tex(T.canvas(360, 503, c => c.drawImage(src.image, 0, 0, 360, 503)));
    big.set(id, t);
    const paint = () => {
      if (!big.has(id)) return;
      const a = src.image; if (loading.size) return void setTimeout(paint, 40);       // still the plain stand-in
      if (!src.userData.painted) return;      // the picture never came: the stand-in is already plain and clear
      const c = t.image.getContext('2d'), y0 = 8, k = id[0] === 'T' ? Math.min(growX, theme === 'saloon' ? 1.36 : 1.24) : growX;
      c.drawImage(a, 0, 0, 360, 503);
      // lift only the ink off the paper: how much darker is each dot than the bare paper lower down the same margin?
      const ink = T.canvas(w, h, g => {
        g.drawImage(a, 0, y0, w, h, 0, 0, w, h);
        const im = g.getImageData(0, 0, w, h), d = im.data, bare = a.getContext('2d').getImageData(0, y0 + h + 6, w, 40).data;
        for (let x = 0; x < w; x++) {
          const P = [0, 0, 0]; for (let y = 0; y < 40; y++) for (let q = 0; q < 3; q++) P[q] += bare[(y * w + x) * 4 + q] / 40;
          for (let y = 0; y < h; y++) { const n = (y * w + x) * 4; let m = 0; for (let q = 0; q < 3; q++) m = Math.max(m, (P[q] - d[n + q]) / P[q]); m = Math.max(0, Math.min(1, (m - .24) / .22)); if (x < 4) m = 0; d[n + 3] = 255 * m * m * (3 - 2 * m); }
        }
        g.putImageData(im, 0, 0);
      });
      // rub out the small index with paper cut to its own shape, then print the large one
      const rub = T.canvas(w, h, g => { for (let q = 0; q < 16; q++) g.drawImage(ink, Math.cos(q * .785) * (q < 8 ? 2 : 4), Math.sin(q * .785) * (q < 8 ? 2 : 4)); g.globalCompositeOperation = 'source-in'; g.drawImage(a, 0, y0 + h + 6, w, 60, 0, 0, w, h); });
      c.drawImage(rub, 0, y0); c.imageSmoothingQuality = 'high'; c.drawImage(ink, 0, y0 - 2, w * k, h * grow);
      t.needsUpdate = true;
    };
    paint(); return t;
  }
  const setFace = (c, id) => { if (c.id !== id) { c.id = id; c.face.map = c.face.emissiveMap = jumbo(id); } };
  // current pose of a card part way through a move
  const tmp = {};
  function pose(c, out = tmp) {
    const m = c.m;
    if (!m) { Object.assign(out, c.p); out.k = 1; out.air = 0; return out; }
    const k = Math.max(0, Math.min(1, (clock - m.t) / m.d)), e = m.ease(k), f = m.flipEase ? m.flipEase(k) : e;
    for (const key of KEYS) out[key] = m.from[key] + (c.p[key] - m.from[key]) * (key === 'flip' ? f : e);
    out.k = k; out.air = Math.sin(PI * k); out.y += out.air * m.arc;
    if (m.spin) out.yaw += (1 - k) ** 2 * m.spin;
    return out;
  }
  function move(c, d, to, o = {}) {
    const from = { ...pose(c, {}) };
    if (still) o = { ...o, spin: 0, arc: (o.arc || 0) * .4, flipEase: null };
    if (Math.abs(to.yaw - from.yaw) > PI) from.yaw += Math.round((to.yaw - from.yaw) / (2 * PI)) * 2 * PI;
    c.m = { t: clock, d, from, arc: o.arc || 0, ease: o.ease || ease.out, flipEase: o.flipEase, spin: o.spin || 0 };
    Object.assign(c.p, to); c.on = true; moving = true;
  }
  const put = (c, to) => { c.m = null; Object.assign(c.p, { dim: 0, glow: 0 }, to); c.on = true; dirty = true; };
  const hide = c => { if (c.on) { c.on = false; c.m = null; dirty = true; } };

  const rest = Array.from({ length: 8 }, () => [jit(.05), jit(.05), jit(1.5), jit(.05), jit(.05), jit(1.5)]);
  const POSE = {
    deck: () => ({ x: DECK[0], y: .03, z: DECK[1], yaw: .06, flip: PI, tilt: 0, size: BACK, dim: 0, glow: 0 }),
    board: (i, up = true, lit = 0) => { const s = BOARD.size, y = Math.sin(BOARD.tilt) * CH * s / 2 + .003;
      return { x: (i - 2) * BOARD.gap, y: up ? y + (lit > 0 ? .03 : 0) : .0012, z: BOARD.z - (lit > 0 ? .012 : 0), yaw: 0, flip: up ? 0 : PI, tilt: up ? BOARD.tilt : 0, size: s * (lit > 0 ? 1.03 : 1), dim: lit < 0 ? 1 : 0, glow: lit > 0 ? 1 : 0 }; },
    back: (s, r) => { const p = SEATS[s], o = (r - .5) * .066; return { x: p.cards[0] + Math.cos(p.yaw) * o, y: .0012 + r * .0024, z: p.cards[1] - Math.sin(p.yaw) * o, yaw: p.yaw - (r - .5) * .2, flip: PI, tilt: 0, size: BACK, dim: 0, glow: 0 }; },
    shown: (s, r, lit = 0) => { const p = SEATS[s], up = lit > 0 ? .026 : 0; return { x: p.cards[0] + (r - .5) * CW * SHOWN * .88, y: Math.sin(SHOWN_TILT) * CH * SHOWN / 2 + .003 + up + r * .004, z: p.cards[1], yaw: 0, flip: 0, tilt: SHOWN_TILT, size: SHOWN, dim: lit < 0 ? 1 : 0, glow: lit > 0 ? 1 : 0 }; },
    muck: (s, r) => { const j = rest[s], i = r * 3; return { x: MUCK[0] + j[i], y: .0012 + (s * 2 + r) * .0013, z: MUCK[1] + j[i + 1], yaw: j[i + 2], flip: PI, tilt: 0, size: BACK * .86, dim: 0, glow: 0 }; },
  };

  // ---------------------------------------------------------------- deck in two halves, so it can riffle
  const halves = [0, 1].map(i => {
    const m = new THREE.Mesh(cardGeometry(CW, CH, .0113, .0135), [back, edge, edge]);
    m.scale.setScalar(BACK); m.scale.y = 1; m.castShadow = m.receiveShadow = true; group.add(m); return m;
  });
  let riffle = -9;

  const B = BUTTONS[world.id];
  const btnT = T.tex(B ? buttonFace(B) : T.canvas(256, 256, c => {
    c.fillStyle = '#f2ead8'; c.fillRect(0, 0, 256, 256); c.fillStyle = '#1a1412'; c.font = 'bold 150px Georgia'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('D', 128, 138);
    c.strokeStyle = '#b4893f'; c.lineWidth = 10; c.beginPath(); c.arc(128, 128, 104, 0, 7); c.stroke();
  }));
  const button = new THREE.Mesh(chipGeometry(.047, .012), [
    new THREE.MeshPhysicalMaterial({ map: btnT, roughness: .45, envMapIntensity: .4, emissive: '#ffffff', emissiveMap: btnT, emissiveIntensity: B ? .12 : .02, color: B ? '#ffffff' : '#b9ad98' }),
    new THREE.MeshPhysicalMaterial({ color: B?.side || '#efe6d2', roughness: .35, metalness: B ? .5 : 0 })]);
  button.castShadow = true; button.visible = false; group.add(button);
  let btn = { seat: null, from: null, t: -9 };

  // ---------------------------------------------------------------- chips: each one is its own object with a place to be
  const MAX = 420, geo = chipGeometry(R, H, 36), inst = {};
  for (const v of VALUES) {
    const mats = [chipTexture(chipTheme, v), chipTexture(chipTheme, v, true)].map(map => fx(new THREE.MeshPhysicalMaterial({ map, roughness: .4, clearcoat: .35, clearcoatRoughness: .25, envMapIntensity: .8 })));
    const m = new THREE.InstancedMesh(geo, mats, MAX);
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; inst[v] = m; group.add(m);
  }
  const blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(R * 3, R * 3).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: T.tex(T.radial([[0, 'rgba(0,0,0,.9)'], [.55, 'rgba(0,0,0,.5)'], [1, 'rgba(0,0,0,0)']])), transparent: true, depthWrite: false, opacity: .3 }), 400);
  blobs.frustumCulled = false; group.add(blobs);

  // kinds of pile and how their columns spread out
  const spread = {
    stack(i, n, pile) {        // two abreast along the rail, then inward
      const s = SEATS[pile.seat], len = Math.hypot(...s.stack), side = Math.abs(s.stack[0]) > .6;
      const u = side ? [0, 1] : [1, 0], inn = side ? [-Math.sign(s.stack[0]), 0] : [0, -Math.sign(s.stack[1])];
      const row = i >> 1, col = n - row * 2 === 1 ? 0 : i % 2 - .5;
      return [s.stack[0] + (u[0] * col + inn[0] * row) * GAP, s.stack[1] + (u[1] * col + inn[1] * row) * GAP];
    },
    bet(i, n, pile) {
      const s = SEATS[pile.seat], up = Math.abs(s.bet[0]) > .72, o = (i - (n - 1) / 2) * GAP;
      return up ? [s.bet[0], s.bet[1] - o] : [s.bet[0] + o, s.bet[1]];
    },
    pot(i, n, pile) {
      return [pile.x + (i - (n - 1) / 2) * GAP, POT[1]];
    },
  };
  const room = { stack: 6, bet: 1, pot: 5 };
  const mk = (kind, seat) => ({ kind, seat, chips: [], x: POT[0], cols: 0 });
  const stacks = Array.from({ length: 8 }, (_, i) => mk('stack', i)), bets = Array.from({ length: 8 }, (_, i) => ({ ...mk('bet', i), mixed: 8 }));
  const pots = Array.from({ length: 7 }, (_, i) => mk('pot', i));
  const piles = [...stacks, ...bets, ...pots];
  const chip = v => ({ v, x: 0, y: 0, z: 0, yaw: rnd() * 6.28, jx: jit(.0032), jz: jit(.0032), m: null });
  function chipAt(c, out) {
    const m = c.m;
    if (!m) { out.x = c.x; out.y = c.y; out.z = c.z; out.yaw = c.yaw; out.air = 0; return out; }
    const k = Math.max(0, Math.min(1, (clock - m.t) / m.d)), e = ease.toss(k), air = Math.sin(PI * k);
    // hop clear of the pile first, then come down onto the new one
    out.x = m.x + (c.x - m.x) * e; out.z = m.z + (c.z - m.z) * e; out.y = m.y + (c.y - m.y) * e + air * m.arc; out.yaw = c.yaw + (1 - e) * m.spin; out.air = m.arc > .02 ? air : 0;
    return out;
  }
  function columns(pile) {
    const cols = [];
    if (pile.mixed) { for (let i = 0; i < pile.chips.length; i += pile.mixed) cols.push(pile.chips.slice(i, i + pile.mixed)); return cols; }
    for (const v of BIG) { const l = pile.chips.filter(c => c.v === v); for (let i = 0; i < l.length; i += TALL) cols.push(l.slice(i, i + TALL)); }
    return cols;
  }
  // give every chip in the pile its place. With d, chips that change place travel there.
  const q = {};
  function arrange(pile, d = 0, moved = null, o = {}) {
    const cols = columns(pile); pile.cols = cols.length;
    let j = 0;
    cols.forEach((col, i) => {
      const [x, z] = spread[pile.kind](i, cols.length, pile);
      col.forEach((c, k) => {
        const nx = x + c.jx, nz = z + c.jz, ny = H / 2 + k * H;
        if (Math.abs(nx - c.x) + Math.abs(nz - c.z) + Math.abs(ny - c.y) < 1e-6) return;
        const flying = moved?.has(c);
        if (d && !still || flying) {
          chipAt(c, q);
          const lag = flying ? Math.min(j++ * .022, .2) : 0;
          c.m = { t: clock + lag, d: flying ? d : .22, x: q.x, y: q.y, z: q.z, arc: flying ? (o.arc ?? .09) * (still ? .4 : 1) : 0, spin: flying ? jit(5) : 0 };
        } else c.m = null;
        c.x = nx; c.y = ny; c.z = nz;
      });
    });
    moving = true; dirty = true;
  }
  function setPile(pile, amount, x, mixed = 0) {
    if (pile.kind === 'pot' && mixed !== (pile.mixed || 0)) { pile.mixed = mixed; arrange(pile, .2); }
    if (x !== undefined && Math.abs(x - pile.x) > 1e-6) { pile.x = x; if (total(pile.chips) === amount) arrange(pile, 0); }
    if (total(pile.chips) === amount && columns(pile).length <= room[pile.kind]) return;
    let want = pile.kind === 'stack' ? 17 : pile.kind === 'pot' ? mixed ? 5 : 9 : 3;
    let vals = breakdown(amount, want);
    // huge amounts: show as many of the biggest chips as fit
    const cap = pile.kind === 'bet' ? 14 : room[pile.kind] * TALL - 20;
    if (vals.length > cap) vals = vals.slice(0, cap);
    pile.chips = vals.map(chip); pile.over = amount - total(pile.chips);
    arrange(pile, 0);
  }
  const worth = p => total(p.chips) + (p.over || 0);
  // take this much out of a pile, making change if needed
  function take(pile, amount) {
    if (amount >= worth(pile)) { const a = pile.chips; pile.chips = []; pile.over = 0; return a; }
    const out = []; let left = amount;
    const grab = v => { const i = pile.chips.findLastIndex(c => c.v === v); if (i < 0) return false; out.push(pile.chips.splice(i, 1)[0]); left -= v; return true; };
    const nice = breakdown(amount, 3), have = v => pile.chips.filter(c => c.v === v).length;
    if (nice.every(v => have(v) >= nice.filter(w => w === v).length)) nice.forEach(grab);
    for (const v of BIG) while (left >= v && grab(v));
    while (left > 0) {
      const big = [...pile.chips].reverse().find(c => c.v > left);
      if (!big) break;
      pile.chips.splice(pile.chips.indexOf(big), 1); chipAt(big, q);
      const near = v => Object.assign(chip(v), { x: q.x, y: q.y, z: q.z });
      const pay = breakdown(left, 1); pay.forEach(v => out.push(near(v)));
      breakdown(big.v - left, 1).forEach(v => pile.chips.push(near(v)));
      left = 0;
    }
    return out;
  }
  function pass(from, to, amount, d = .5, o) {
    if (amount <= 0) return;
    const got = take(from, amount);
    to.chips.push(...got); arrange(from, .2); arrange(to, d, new Set(got), o);
  }

  // ---------------------------------------------------------------- light on the felt for whoever is thinking
  const glowT = T.tex(T.radial([[0, 'rgba(255,255,255,.85)'], [.35, 'rgba(255,255,255,.42)'], [.7, 'rgba(255,255,255,.1)'], [1, 'rgba(255,255,255,0)']], 256));
  const lamps = [0, 1].map(() => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: glowT, color: accent, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.renderOrder = -1; m.position.y = .0009; m.visible = false; group.add(m);
    return { mesh: m, seat: null, level: 0 };
  });
  let active = null, lampI = 0;
  function setActive(seat) {
    if (seat === active) return;
    active = seat;
    if (seat === null) return;
    lampI ^= 1; const l = lamps[lampI], s = SEATS[seat];
    l.seat = seat; l.level = 0;
    const x = s.cards[0] * .92, z = s.cards[1] * .88;
    l.mesh.position.set(x, .0009, z); l.mesh.rotation.y = s.yaw; l.mesh.scale.set(.74, 1, .62);
  }

  // ---------------------------------------------------------------- state -> where everything belongs
  let known = null, runout = false, drama = 0, showing = null;
  function litFrom(pot) {       // which cards made this pot, counting equal hands in a split
    if (!pot?.cards) return null;
    const lit = new Set(pot.cards);
    if (pot.winners.length > 1) { const ranks = new Set(pot.cards.map(c => c[0])); for (const w of pot.winners) for (const c of player(w.seat)?.cards || []) if (ranks.has(c[0])) lit.add(c); }
    return lit;
  }
  const player = s => known?.players.find(p => p.seat === s);
  const mark = (id, lit) => !lit ? 0 : lit.has(id) ? 1 : -1;
  const same = (c, to) => c.on && !KEYS.some(k => k in to && Math.abs((c.p[k] || 0) - to[k]) > 1e-4);
  const place = (c, to, glide) => { if (same(c, to)) return; glide && c.on && !still ? move(c, .3, to) : put(c, to); };

  function settle(state, glide = false) {
    known = state;
    const tb = state?.table, lit = litFrom(tb?.results?.[0]);
    if (!tb) {        // nobody is playing: dress the table
      board.forEach((c, i) => { setFace(c, DECO[i]); place(c, POSE.board(i)); });
      hole.flat().forEach(hide); stacks.forEach((p, i) => setPile(p, 0)); bets.forEach(p => setPile(p, 0));
      pots.forEach((p, i) => setPile(p, i ? 0 : 18640, 0));
      btn = { seat: null, from: null, t: -9 }; setActive(null); drama = 0; runout = false; showing = null; dirty = true;
      return;
    }
    board.forEach((c, i) => { const id = tb.board[i]; if (!id) return hide(c); setFace(c, id); place(c, POSE.board(i, true, mark(id, lit)), glide); });
    for (let s = 0; s < 8; s++) {
      const p = player(s);
      hole[s].forEach((c, r) => {
        if (!p) return hide(c);
        if (p.cards) { setFace(c, p.cards[r]); place(c, POSE.shown(s, r, mark(p.cards[r], lit)), glide); }
        else if (p.dealt && !p.folded) place(c, POSE.back(s, r), glide);
        else if (p.dealt && p.folded) place(c, POSE.muck(s, r));
        else hide(c);
      });
      setPile(stacks[s], p ? p.chips || 0 : 0); setPile(bets[s], p?.bet || 0);
    }
    const done = !!tb.results, split = !done && tb.pots?.length > 1 && tb.pots.reduce((a, p) => a + p.amount, 0) === tb.pot;
    const parts = done ? [] : split ? tb.pots.map(p => p.amount) : [tb.pot || 0];
    const wide = parts.length > 1 ? Math.min(.2, .4 / parts.length) : 0;
    // once side pots exist they stay apart, even while new bets make the sums differ
    if (done || split || pots.reduce((a, p) => a + worth(p), 0) !== tb.pot)
      pots.forEach((p, i) => setPile(p, parts[i] || 0, POT[0] - (wide ? .1 : 0) + i * wide, wide ? wide > .15 ? 6 : 12 : 0));
    if (btn.seat !== tb.button) btn = { seat: tb.button, from: null, t: -9 };
    if (!runout || done || tb.street === 'preflop' && !state.players.some(p => p.cards)) drama = 0;
    if (done) runout = false;
    setActive(done ? null : tb.turn ?? null);
    dirty = true;
  }

  // ---------------------------------------------------------------- events -> movement. Returns how long it takes.
  const flipUp = (c, d, to, o = {}) => move(c, d, to, { arc: .05, ease: ease.inOut, ...o });
  function play(events, state) {
    let t = 0; known = state;
    const tb = state.table, sum = (s, kind) => events.filter(e => e.t === kind && e.seat === s).reduce((a, e) => a + e.amount, 0);
    for (const e of events) {
      if (e.t === 'hand') {
        at(t, () => {
          runout = false; drama = 0; setActive(null);
          for (const c of all) if (c.on) { move(c, .32, { ...POSE.deck(), y: .02 }, { arc: .03, ease: ease.inOut }); }
          pots.forEach(p => setPile(p, 0)); bets.forEach(p => setPile(p, 0));
          for (const p of state.players) setPile(stacks[p.seat], (p.chips || 0) + sum(p.seat, 'blind'));
          for (let s = 0; s < 8; s++) if (!player(s)) setPile(stacks[s], 0);
          btn = { seat: e.button, from: btn.seat, t: clock };
        });
        at(t + .33, () => { all.forEach(hide); riffle = clock; });
        t += .4;
      } else if (e.t === 'blind') { at(t, () => pass(stacks[e.seat], bets[e.seat], e.amount, .42)); t += .1; }
      else if (e.t === 'deal') {
        const n = e.order.length, step = Math.min(.1, .19 / 2);
        const t0 = t + .2;
        for (let r = 0; r < 2; r++) e.order.forEach((s, i) => at(t0 + (r * n + i) * step, () => {
          const c = hole[s][r]; put(c, POSE.deck()); move(c, .36, POSE.back(s, r), { arc: .07, ease: ease.toss, spin: 2.2 + jit(1) });
        }));
        t = t0 + n * 2 * step + .32;
      } else if (e.t === 'act') {
        if (e.kind === 'fold') {
          at(t, () => hole[e.seat].forEach((c, r) => { if (c.on) move(c, .46 + r * .05, POSE.muck(e.seat, r), { arc: .035, ease: ease.toss, spin: jit(3) }); }));
          t += .5;
        } else if (e.kind === 'check') {        // two knuckles on the felt
          at(t, () => hole[e.seat].forEach(c => c.on && move(c, .2, c.p, { arc: .014 }))); at(t + .2, () => hole[e.seat].forEach(c => c.on && move(c, .2, c.p, { arc: .01 })));
          t += .42;
        } else { const d = e.allIn ? .75 : .46; at(t, () => pass(stacks[e.seat], bets[e.seat], e.amount, d, { arc: e.allIn ? .045 : .09 })); t += d + .12; }
      } else if (e.t === 'refund') { at(t, () => pass(bets[e.seat], stacks[e.seat], e.amount, .34)); t += .12; }
      else if (e.t === 'collect') {
        at(t, () => { pots.forEach((p, i) => { if (!i && !pots[1].chips.length) { p.x = POT[0]; p.mixed = 0; } }); for (const f of e.from) pass(bets[f.seat], pots[0], f.amount, .42, { arc: .035 }); });
        t += .4;
      } else if (e.t === 'reveal') {
        at(t, () => { if (e.runout) { runout = true; drama = .35; } setActive(null); });
        const gap = Math.min(.22, .8 / e.hands.length);
        e.hands.forEach((h, i) => h.cards.forEach((id, r) => at(t + .1 + i * gap + r * .08, () => {
          const c = hole[h.seat][r]; if (!c.on) put(c, POSE.back(h.seat, r)); setFace(c, id); flipUp(c, .52, POSE.shown(h.seat, r), { arc: .07 });
        })));
        t += .1 + e.hands.length * gap + .6;
      } else if (e.t === 'street') {
        const slow = runout || state.players.some(p => p.cards && !p.folded) && !tb?.results;
        const first = e.street === 'flop' ? 0 : e.street === 'turn' ? 3 : 4, river = first === 4;
        if (slow) at(t, () => { runout = true; drama = river ? 1 : first === 3 ? .8 : .5; });
        const lead = slow ? .15 : 0, slide = .4, wait = slow ? (first ? .55 : .3) : .08, turn = slow ? (river ? 1.75 : first ? 1.35 : .6) : river ? .55 : .48, gap = first ? 0 : .11;
        e.cards.forEach((id, j) => {
          const i = first + j, c = board[i];
          at(t + lead + j * gap, () => { put(c, { ...POSE.deck() }); setFace(c, id); move(c, slide, POSE.board(i, false), { arc: .02, ease: ease.toss, spin: .6 }); });
          at(t + lead + slide + wait + j * gap * 1.3, () => flipUp(c, turn, POSE.board(i), { arc: slow && first ? .14 : .06, ease: ease.inOut, flipEase: slow && first ? ease.squeeze : null }));
        });
        t += lead + slide + wait + turn + e.cards.length * gap * 1.3;
      } else if (e.t === 'win') {
        const n = e.pots.length, each = e.contested ? Math.min(1.5, 4 / n) : .9;
        // give each pot its own pile, then pay them out: side pots first, the main pot last
        [...e.pots].reverse().forEach((p, j) => {
          const i = n - 1 - j, t0 = t + (e.contested ? .1 : .15) + j * each;
          if (e.contested && p.cards) at(t0, () => { drama = 0; light(litFrom(p)); });
          at(t0 + (e.contested ? Math.min(.75, each * .5) : .05), () => {
            drama = 0; setActive(null);
            const src = worth(pots[i]) >= p.amount && i ? pots[i] : pots[0];
            for (const w of p.winners) pass(src, stacks[w.seat], w.amount, .7, { arc: .1 });
          });
        });
        t += .2 + n * each + .3;
      } else if (e.t === 'show') {
        at(t, () => e.cards.forEach((id, r) => { const c = hole[e.seat][r]; if (!c.on) put(c, POSE.back(e.seat, r)); setFace(c, id); flipUp(c, .55, POSE.shown(e.seat, r, 0), { arc: .06 }); }));
        t += .6;
      }
    }
    return t;
  }
  function light(lit) {
    board.forEach(c => c.on && move(c, .4, POSE.board(board.indexOf(c), true, mark(c.id, lit)), { ease: ease.soft }));
    hole.forEach((h, s) => { if (player(s)?.cards) h.forEach((c, r) => c.on && move(c, .4, POSE.shown(s, r, mark(c.id, lit)), { ease: ease.soft })); });
  }

  // ---------------------------------------------------------------- clock
  function run(to) {
    while (jobs.length && jobs[0].t <= to) { const j = jobs.shift(); clock = Math.max(clock, j.t); j.fn(); }
    clock = Math.max(clock, to);
  }
  const SHOWS = new Set(['hand', 'blind', 'deal', 'act', 'refund', 'collect', 'reveal', 'street', 'win', 'show']);
  let latest = null, ready = false;
  function update(state, events = [], away = false) {
    const ev = events.filter(e => SHOWS.has(e.t));
    const snap = !ready || away || !state.table || !latest?.table || latest.phase !== state.phase && !ev.some(e => e.t === 'hand');
    const start = ev.some(e => e.t === 'hand') && ready && !away && state.table;
    latest = state; ready = true;
    if (snap && !start) { finish(); jobs = []; settle(state); return; }
    if (!ev.length) {
      if (busy <= clock) settle(state, true);        // otherwise the running batch will settle on `latest`
      return;
    }
    if (busy - clock > .9) finish();                 // too far behind: skip ahead rather than lag the game
    const t0 = Math.max(0, busy - clock);
    // one batch at a time; the length is worked out now so the next message can queue behind it
    const mark0 = jobs.length, base = clock; clock += t0;
    const len = play(ev, state); clock = base;
    busy = base + t0 + len;
    const mine = busy;
    jobs.push({ t: busy + .02, n: order++, fn: () => { if (mine === busy) settle(latest, true); } });
    jobs.sort((a, b) => a.t - b.t || a.n - b.n);
  }
  function finish() { if (busy > clock) run(busy + .03); }

  // ---------------------------------------------------------------- draw
  const o = new THREE.Object3D(), s = {};
  let quiet = false;
  function tick(dt, time) {
    run(clock + dt);
    // light on the felt breathes, everything else only needs work while it moves
    lamps.forEach((l, i) => {
      const want = active !== null && i === lampI ? 1 : 0;
      l.level += (want - l.level) * (1 - Math.exp(-dt * 7)); l.mesh.visible = l.level > .01;
      l.mesh.material.opacity = l.level * (.5 + (still ? 0 : .09 * Math.sin(time * 2.6))) * (world.id === 'riviera' ? .95 : world.id === 'saloon' ? .95 : .75);
    });
    if (!moving && !dirty) return false;
    const drew = moving || dirty; moving = dirty = false;
    all.forEach((c, i) => {
      if (c.m && clock >= c.m.t + c.m.d) c.m = null;
      if (c.m) moving = true;
      pose(c, s);
      const m = c.mesh; m.visible = c.on;
      const lift = Math.abs(Math.sin(s.flip)) * CW * s.size * .52;
      m.position.set(s.x, s.y + lift, s.z); m.scale.setScalar(s.size); m.rotation.set(s.tilt, s.yaw, s.flip);
      c.face.color.copy(tone).multiplyScalar(1 - .62 * s.dim); c.face.emissiveIntensity = paint.card[1] * (1 - .7 * s.dim);
      c.halo.visible = s.glow > .01 && Math.cos(s.flip) > .5; c.halo.material.opacity = s.glow * .85;
      o.position.set(s.x, .0004 + i * 1e-6, s.z); o.rotation.set(0, s.yaw, 0);
      o.scale.set(Math.max(.15, Math.abs(Math.cos(s.flip))), 1, Math.cos(s.tilt)).multiplyScalar(c.on ? s.size * (1 + s.y * 1.5) : 0);
      o.updateMatrix(); shade.setMatrixAt(i, o.matrix);
      const half = Math.abs(Math.sin(s.flip)), bend = c.m && !still ? .005 * s.air * (c.m.arc > .03 ? 1 : .4) + half * .012 : 0;
      if (Math.abs(bend - c.bend) > 1e-5) {
        c.bend = bend;
        const a = m.geometry.attributes.position, sign = Math.cos(s.flip) >= 0 ? 1 : -1;
        for (let i = 0; i < a.count; i++) { const x = flat[i * 3]; a.array[i * 3 + 1] = flat[i * 3 + 1] + sign * bend * (1 - (2 * x / CW) ** 2); }
        a.needsUpdate = true;
        if (bend) m.geometry.computeVertexNormals(); else { m.geometry.attributes.normal.array.set(flatN); m.geometry.attributes.normal.needsUpdate = true; }
      }
    });
    shade.instanceMatrix.needsUpdate = true;
    const n = Object.fromEntries(VALUES.map(v => [v, 0])); let b = 0;
    for (const p of piles) for (const c of p.chips) {
      if (c.m && clock >= c.m.t + c.m.d) c.m = null;
      if (c.m) moving = true;
      chipAt(c, s);
      if (n[c.v] < MAX) {
        o.position.set(s.x, s.y, s.z); o.rotation.set(s.air * .5 * Math.sin(c.yaw), s.yaw, s.air * .5 * Math.cos(c.yaw)); o.scale.setScalar(1); o.updateMatrix();
        inst[c.v].setMatrixAt(n[c.v]++, o.matrix);
      }
      if ((c.y < H || c.m) && b < 400) {        // one soft shadow under each column, and one under each flying chip
        o.position.set(s.x, .0006 + b * 1e-7, s.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1 + s.y * 4); o.updateMatrix(); blobs.setMatrixAt(b++, o.matrix);
      }
    }
    for (const v of VALUES) { inst[v].count = n[v]; inst[v].instanceMatrix.needsUpdate = true; }
    blobs.count = b; blobs.instanceMatrix.needsUpdate = true;
    // deck: two halves part and slide back together, twice
    const u = still ? 1 : Math.min(1, Math.max(0, (clock - riffle) / .5)), part = u < 1 ? Math.abs(Math.sin(u * PI * 2)) : 0;
    if (u < 1) moving = true;
    halves.forEach((h, i) => { const g = i ? 1 : -1; h.position.set(DECK[0] + g * part * .085, .0068 + (i ? .0136 : 0) * (1 - part * .55) + part * .012 * i, DECK[1]); h.rotation.set(0, .06 + g * part * .22, g * part * .16); });
    // dealer button
    button.visible = btn.seat !== null && btn.seat >= 0;
    if (button.visible) {
      const k = Math.min(1, Math.max(0, (clock - btn.t) / .55)), e = ease.inOut(k), to = SEATS[btn.seat].button, from = btn.from !== null && btn.from >= 0 ? SEATS[btn.from].button : to;
      if (k < 1) moving = true;
      button.position.set(from[0] + (to[0] - from[0]) * e, .0062 + Math.sin(PI * k) * .03, from[1] + (to[1] - from[1]) * e);
    }
    return drew;
  }

  // where the pot's own number should sit: just right of its chips
  function potSpot() {
    let right = POT[0];
    pots.forEach(p => { if (p.chips.length) right = Math.max(right, p.x + Math.max(1, p.cols) * GAP / 2); });
    return [right + .11, POT[1]];
  }
  settle(null);
  return {
    group, update, tick, finish, potSpot, theme,
    get drama() { return drama; }, get busy() { return busy > clock || moving; }, get table() { return !!latest?.table; },
    dispose() { for (const t of big.values()) t.dispose(); big.clear(); jobs = []; },
    // carry the game into a new room
    adopt(state) { if (state) { latest = state; ready = true; settle(state); } },
    debug: { piles, stacks, bets, pots, hole, board, worth, get clock() { return clock; } },
  };
}
