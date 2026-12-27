// Cards, chips and the scripted hand. Everything is a pure function of deal time.
import * as THREE from 'three';
import * as T from './tex.js';
import { cardGeometry, chipGeometry } from './geo.js';
import { fx } from './fx.js';
import ART from '../assets/deck/manifest.js';

export const END = 14.4;
export const CW = .148, CH = .207, CT = .0011, CR = .037, CTH = .0069;
export const VALUES = [5, 25, 100, 500, 1000, 5000];
const PI = Math.PI;

export function layout(portrait) {
  // seat: card centre [x,z], yaw, chip stacks [x,z]
  const S = portrait ? [
    { c: [0, .66], yaw: 0, s: [-.35, .65], wide: .247 },
    { c: [-.39, .35], yaw: -PI / 2, s: [-.39, .55] },
    { c: [-.38, -.43], yaw: -PI / 2, s: [-.35, -.64] },
    { c: [0, -.87], yaw: PI, s: [.22, -.85] },
    { c: [.38, -.43], yaw: PI / 2, s: [.37, -.22] },
    { c: [.39, .35], yaw: PI / 2, s: [.39, .55] },
  ] : [
    { c: [0, .3], yaw: 0, s: [-.34, .34], wide: .178 },
    { c: [-.9, .08], yaw: -PI / 2, s: [-.84, .26] },
    { c: [-.6, -.34], yaw: PI, s: [-.79, -.27] },
    { c: [.38, -.39], yaw: PI, s: [.6, -.37] },
    { c: [.76, -.25], yaw: PI * .8, s: [.92, -.09] },
    { c: [.7, .27], yaw: .25, s: [.9, .13] },
  ];
  const chairs = (portrait
    ? [[-.92, .42, -PI / 2], [-.92, -.46, -PI / 2], [0, -1.6, 0], [.92, -.46, PI / 2], [.92, .42, PI / 2]]
    : [[-1.56, 0, -PI / 2], [-.62, -.92, 0], [.2, -.94, 0], [.98, -.86, -.3], [1.56, .1, PI / 2]]
  ).map(([x, z, yaw]) => ({ x, z, yaw }));
  return {
    seats: S, chairs,
    board: Array.from({ length: 5 }, (_, i) => [(i - 2) * (portrait ? .186 : .157), portrait ? .08 : -.04]),
    boardSize: portrait ? 1.2 : 1,        // bigger on an upright phone, where the corner suits are only a few pixels wide
    pot: portrait ? [0, -.24] : [0, -.24],
    deck: portrait ? [-.215, -.405] : [-.34, -.38],
    button: portrait ? [-.165, -.85] : [.25, -.285],
    drinks: portrait ? [[.33, .7], [-.3, -.82]] : [[.42, .36], [-1.0, -.1]],
  };
}

export const cache = new Map();
export const loading = new Set();
// one atlas of cards and one of chips per world, fetched when that world is first opened
const atlases = new Map();
function atlas(path) {
  if (!atlases.has(path)) atlases.set(path, new Promise((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img); img.onerror = () => { atlases.delete(path); no(new Error('missing ' + path)); };
    img.src = new URL(path, import.meta.url);
  }));
  return atlases.get(path);
}
// paint the atlas cell over the drawn stand-in
function swapIn(t, path, sx, sy, sw, sh) {
  const token = {};
  loading.add(token);
  atlas(path).then(img => {
    const c = t.image;
    c.width = sw; c.height = sh;
    c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    t.dispose(); t.needsUpdate = true; t.userData.painted = true;
  }).catch(e => console.warn(e.message)).finally(() => loading.delete(token));
  return t;
}
export function chipTexture(theme, v, side) {
  const key = `chip-${theme}-${v}-${side ? 's' : 'f'}`;
  if (cache.has(key)) return cache.get(key);
  const t = T.tex(side ? T.chipSide(v) : T.chipFace(v, theme));
  t.userData.keep = true; cache.set(key, t);
  const i = VALUES.indexOf(v);
  if (!ART.chips.includes(theme)) return t;
  const path = `../assets/chips/${theme}.webp`;
  return side ? swapIn(t, path, 0, 512 + i * 32, 512, 32) : swapIn(t, path, (i % 3) * 256, (i / 3 | 0) * 256, 256, 256);
}
export function cardTexture(theme, face) {
  const key = theme + face;
  if (cache.has(key)) return cache.get(key);
  const t = T.tex(T.standIn(face, theme));
  t.userData.keep = true;
  cache.set(key, t);
  const i = ART.cards[theme]?.indexOf(face) ?? -1;
  if (i >= 0) swapIn(t, `../assets/deck/${theme}.webp`, (i % 9) * 360, (i / 9 | 0) * 503, 360, 503);
  return t;
}

const ease = {
  out: k => 1 - (1 - k) ** 3,
  inOut: k => k < .5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2,
  toss: k => 1 - (1 - k) ** 1.8,
};

function track(init) {
  return { init, segs: [], to(t0, d, v, arc = 0, fn = ease.out) { const from = this.segs.length ? this.segs.at(-1).v : this.init; this.segs.push({ t0, d, from, v: { ...from, ...v }, arc, fn }); return this; } };
}
function evaluate(tr, t, out) {
  let seg = null;
  for (const s of tr.segs) { if (t < s.t0) break; seg = s; }
  if (!seg) return Object.assign(out, tr.init, { k: 0, lift: 0 });
  const k = Math.min(1, (t - seg.t0) / seg.d), e = seg.fn(k);
  for (const key in seg.v) out[key] = seg.from[key] + (seg.v[key] - seg.from[key]) * e;
  out.k = k; out.lift = Math.sin(PI * k) * seg.arc;
  out.y += out.lift;
  return out;
}

// a dealer button per room: one big letter on a dark face, readable from across the table
export const BUTTONS = {
  saloon: { rim: '#b9b4a6', side: '#a39c8b', face: '#2b120a', ring: '#d9a85c', ink: '#f8e8c4', font: 'Rye', size: 150, flutes: 28 },
  nightclub: { rim: '#dfe2ee', side: '#c4c8d8', face: '#050409', ring: '#ff2d95', ink: '#ffffff', font: 'Unbounded', size: 128 },
};
export function buttonFace(b) {
  return T.canvas(256, 256, c => {
    const disc = (r, col) => { c.fillStyle = col; c.beginPath(); c.arc(128, 128, r, 0, 7); c.fill(); };
    c.fillStyle = b.rim; c.fillRect(0, 0, 256, 256);
    if (b.flutes) for (let i = 0; i < b.flutes; i++) { const a = i / b.flutes * Math.PI * 2; c.fillStyle = '#6f685a'; c.beginPath(); c.arc(128 + Math.cos(a) * 117, 128 + Math.sin(a) * 117, 5, 0, 7); c.fill(); }
    disc(104, b.ring); disc(95, b.face);
    c.fillStyle = b.ink; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = `${b.size}px ${b.font}`;
    const m = c.measureText('D');
    c.fillText('D', 128 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, 128 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  });
}

export function createPieces(world, lay, seed) {
  const group = new THREE.Group();
  // painted art when this world has it, otherwise the skyline set
  const theme = ART.cards[world.id] ? world.id : 'skyline';
  const paint = theme === world.id && world.own || { card: world.card, edge: '#d8d2c4' };
  const chipTheme = ART.chips.includes(world.id) ? world.id : 'skyline';

  // ---- cards
  const cg = cardGeometry(CW, CH, .0115, CT);
  const flat = cg.attributes.position.array.slice();
  // sample the card art a little sharper than the default, so small corner suits keep their shape
  const crisp = m => { m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, vMapUv, -.6 )')); }; m.customProgramCacheKey = () => 'card'; return m; };
  const paper = map => crisp(new THREE.MeshPhysicalMaterial({ map, roughness: .6, specularIntensity: .3, clearcoat: .04, clearcoatRoughness: .35, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: paint.card[1], envMapIntensity: .15, color: paint.card[0] }));
  const back = paper(cardTexture(theme, 'back'));
  const edge = new THREE.MeshStandardMaterial({ color: paint.edge, roughness: .8 });
  const unseen = new THREE.MeshBasicMaterial({ visible: false });
  const blobT = T.tex(T.canvas(64, 64, c => { c.shadowColor = '#000'; c.shadowBlur = 9; c.shadowOffsetX = 100; c.fillStyle = '#000'; c.fillRect(-88, 12, 40, 40); }));
  const blobM = new THREE.MeshBasicMaterial({ map: blobT, transparent: true, depthWrite: false, opacity: .5 });
  const cards = Array.from({ length: lay.seats.length * 2 + 5 }, () => {
    const geo = cg.clone();
    const face = paper(cardTexture(theme, 'AS'));
    const sides = { both: [face, back, edge], up: [face, unseen, edge], down: [unseen, back, edge] };
    const mesh = new THREE.Mesh(geo, sides.both);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.rotation.order = 'YXZ';
    group.add(mesh);
    return { mesh, face, sides, tr: null, bend: 0 };
  });

  const under = new THREE.InstancedMesh(new THREE.PlaneGeometry(CW * 1.45, CH * 1.34).rotateX(-PI / 2), blobM, cards.length);
  under.frustumCulled = false; under.renderOrder = -.5; group.add(under);

  const contactT = T.tex(T.radial([[0, 'rgba(0,0,0,1)'], [.45, 'rgba(0,0,0,.75)'], [1, 'rgba(0,0,0,0)']]));
  const contacts = [0, 1].map(() => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: contactT, transparent: true, depthWrite: false, opacity: 0 }));
    group.add(m); return m;
  });

  // resting deck and dealer button
  const deck = new THREE.Mesh(cardGeometry(CW * .985, CH * .985, .0113, .028), [back, edge, edge]);
  deck.position.set(lay.deck[0], .014, lay.deck[1]); deck.rotation.y = .06; deck.castShadow = true; group.add(deck);
  const B = BUTTONS[world.id];
  const btnT = T.tex(B ? buttonFace(B) : T.canvas(128, 128, c => { c.fillStyle = '#f2ead8'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#1a1412'; c.font = 'bold 30px Georgia'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('DEALER', 64, 66); c.strokeStyle = '#b4893f'; c.lineWidth = 5; c.beginPath(); c.arc(64, 64, 50, 0, 7); c.stroke(); }));
  // the room buttons skip the moving light, like the cards, so the letter never washes out
  const btnM = B
    ? [new THREE.MeshPhysicalMaterial({ map: btnT, roughness: .45, envMapIntensity: .4, emissive: '#ffffff', emissiveMap: btnT, emissiveIntensity: .12 }), new THREE.MeshPhysicalMaterial({ color: B.side, roughness: .35, metalness: .5 })]
    : [fx(new THREE.MeshPhysicalMaterial({ map: btnT, roughness: .3, clearcoat: .8 })), fx(new THREE.MeshPhysicalMaterial({ color: '#efe6d2', roughness: .3 }))];
  const button = new THREE.Mesh(chipGeometry(B ? .049 : .036, .012), btnM);
  button.position.set(lay.button[0], .006, lay.button[1]); button.castShadow = true; group.add(button);

  // ---- drinks on coasters
  const glass = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: .03, metalness: 0, transparent: true, opacity: .13, clearcoat: 1, envMapIntensity: 2.2, side: THREE.DoubleSide, depthWrite: false });
  const liquid = fx(new THREE.MeshPhysicalMaterial({ color: world.drink, roughness: .08, clearcoat: 1, emissive: world.drink, emissiveIntensity: .12 }));
  const coaster = fx(new THREE.MeshStandardMaterial({ color: world.coaster, roughness: .6, metalness: .3 }));
  const lathe = pts => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 36);
  for (const [x, z] of lay.drinks) {
    const d = new THREE.Group(); d.position.set(x, 0, z);
    const add = (g, m, y, cast) => { const o = new THREE.Mesh(g, m); o.position.y = y; o.castShadow = cast; o.receiveShadow = true; d.add(o); };
    add(new THREE.CylinderGeometry(.052, .054, .006, 40), coaster, .003, true);
    add(lathe([[0, 0], [.03, 0], [.034, .004], [.036, .05], [0, .05]]), liquid, .009, true);
    add(lathe([[0, 0], [.033, 0], [.037, .006], [.041, .098], [.039, .099], [.0355, .008], [0, .008]]), glass, .007, false);
    add(new THREE.BoxGeometry(.028, .026, .028), glass, .058, false);
    group.add(d);
  }

  // ---- chips, instanced per denomination
  const geo = chipGeometry(CR, CTH, 40);
  const inst = {};
  for (const v of VALUES) {
    const mats = [chipTexture(chipTheme, v), chipTexture(chipTheme, v, true)].map(map => fx(new THREE.MeshPhysicalMaterial({ map, roughness: .4, clearcoat: .35, clearcoatRoughness: .25, envMapIntensity: .8 })));
    const m = new THREE.InstancedMesh(geo, mats, 90);
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0;
    inst[v] = m; group.add(m);
  }
  const blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(CR * 3, CR * 3).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: T.tex(T.radial([[0, 'rgba(0,0,0,.9)'], [.55, 'rgba(0,0,0,.5)'], [1, 'rgba(0,0,0,0)']])), transparent: true, depthWrite: false, opacity: .2 }), 600);
  blobs.frustumCulled = false; group.add(blobs);

  let chips = [], hand = [], potEvents = [];

  // force puts chosen cards on show, for test shots: { hole: ['KS', 'QH'], board: ['JD'] }
  function shuffle(s, force) {
    const r = T.rng(s);
    const deckList = [];
    for (const suit of 'SHDC') for (const rank of 'A23456789TJQK') deckList.push(rank + suit);
    for (let i = deckList.length - 1; i > 0; i--) { const j = r() * (i + 1) | 0; [deckList[i], deckList[j]] = [deckList[j], deckList[i]]; }
    const put = (i, card) => { const j = deckList.indexOf(card); [deckList[i], deckList[j]] = [deckList[j], deckList[i]]; };
    force?.hole?.forEach((c, i) => put(i, c)); force?.board?.forEach((c, i) => put(lay.seats.length * 2 + i, c));
    hand = deckList.slice(0, cards.length);        // drawn without replacement: no repeats

    const jit = a => (r() - .5) * a;
    const n = lay.seats.length;
    const from = { x: lay.deck[0], y: .03, z: lay.deck[1], yaw: 0, flip: PI, tilt: 0 };
    cards.forEach((c, i) => {
      const map = cardTexture(theme, hand[i]);
      c.face.map = c.face.emissiveMap = map;
      c.tr = track(from);
      c.size = i < 2 ? (lay.seats[1].c[0] > -.5 ? 1.57 : 1.1) : i < n * 2 ? .72 : lay.boardSize;
    });
    // hole cards: two rounds, starting left of the button
    for (let round = 0; round < 2; round++) for (let k = 0; k < n; k++) {
      const seat = (k + 1) % n, p = lay.seats[seat], c = cards[seat * 2 + round];
      const off = (round - .5) * (seat === 0 ? (p.wide || .205) : .055), yaw = p.yaw - (round - .5) * (seat === 0 ? .09 : .2) + jit(seat === 0 ? .01 : .05);
      const x = p.c[0] + Math.cos(p.yaw) * off, z = p.c[1] - Math.sin(p.yaw) * off;
      c.tr.to(.35 + (round * n + k) * .11, .5, { x, z, y: .0012 + round * .0022, yaw, tilt: 0 }, .1, ease.toss);
      c.spin = .5 + jit(.4);
    }
    for (const round of [0, 1]) {
      const c = cards[round], tilt = lay.seats[1].c[0] > -.5 ? .5 : .26;
      c.tr.to(2.35 + round * .16, .55, { flip: 0 }, .09, ease.inOut)
        .to(3.02 + round * .08, .5, { tilt, y: Math.sin(tilt) * CH * c.size / 2 + .0022 }, .02, ease.inOut);
    }
    // board: slide, then turn over
    const slide = [4.3, 4.42, 4.54, 7.0, 9.3], turn = [5.0, 5.15, 5.3, 7.6, 10.45];
    for (let i = 0; i < 5; i++) {
      const c = cards[n * 2 + i];
      c.tr.to(slide[i], .55, { x: lay.board[i][0] + jit(.004), z: lay.board[i][1] + jit(.006), y: .0012, yaw: jit(.07) }, .012)
        .to(turn[i], i === 4 ? 1.15 : .5, { flip: 0 }, i === 4 ? .045 : .065, ease.inOut);
      c.spin = 0;
    }

    // chips: every seat has three stacks; bets leave from the top of a stack
    chips = []; potEvents = [];
    const stacks = lay.seats.map((p, si) => {
      const tx = Math.cos(p.yaw), tz = -Math.sin(p.yaw);
      const vals = si === 0 ? [100, 25, 500, 1000, 5] : [[100, 25, 5], [500, 100, 25], [1000, 100, 25], [25, 5, 100]][(si + (r() * 4 | 0)) % 4];
      return vals.slice(0, si === 0 ? 4 : 3).map((v, j) => {
        const col = si === 0 ? j % 2 + .5 : j, rowZ = si === 0 ? j >> 1 : 0;
        const along = (col - 1) * .08, inw = rowZ * .08;
        const x = p.s[0] + tx * along + Math.sin(p.yaw) * inw, z = p.s[1] + tz * along + Math.cos(p.yaw) * inw;
        const count = (si === 0 ? 7 : 4) + (r() * 7 | 0);
        return Array.from({ length: count }, (_, k) => {
          const c = { v, tr: track({ x: x + jit(.0028), y: CTH / 2 + k * CTH, z: z + jit(.0028), yaw: r() * 6.28, tilt: 0 }) };
          chips.push(c); return c;
        });
      });
    });
    // pot: separate piles spaced wider than a chip, so nothing intersects
    const piles = [[0, 0], [-.084, .015], [.083, -.01], [-.038, -.078], [.045, .08], [.051, -.083], [-.051, .08], [-.162, -.02], [.162, .047], [.149, -.088], [-.14, .075]]
      .map(([x, z]) => ({ x: lay.pot[0] + x + jit(.003), z: lay.pot[1] + z + jit(.003), n: 0 }));
    let slot = 0;
    const bet = (t0, count, seats) => seats.forEach((si, k) => {
      for (let j = 0; j < count; j++) {
        const st = stacks[si].filter(s => s.length).sort((a, b) => b.length - a.length)[j % 2];
        if (!st) return;
        const c = st.pop();
        const order = [0, 1, 2, 3, 4, 5, 6, 0, 1, 2, 7, 3, 8, 4, 0, 9, 1, 10];
        const p = piles[order[slot++ % order.length]];
        const at = t0 + k * .13 + j * .055, dur = .55 + r() * .12;
        const y = CTH / 2 + p.n++ * CTH;
        c.tr.to(at, dur, { x: p.x + jit(.003), z: p.z + jit(.003), y, yaw: r() * 12, tilt: 0 }, .12 + r() * .09, ease.toss)
          .to(at + dur, .16, {}, .009, k => k);   // little settling hop
        potEvents.push([at + dur, c.v]);
      }
    });
    bet(2.95, 2, [1, 2, 3, 4, 5, 0]);
    bet(5.85, 2, [1, 3, 5, 0]);
    bet(8.05, 3, [1, 3, 0]);
    for (const v of VALUES) inst[v].count = 0;
    const slots = {};
    chips.forEach((c, i) => { c.i = slots[c.v] = (slots[c.v] ?? -1) + 1; inst[c.v].count = c.i + 1; c.blob = i; });
    blobs.count = chips.length;
  }

  const o = new THREE.Object3D(), s = {};
  function seek(t) {
    cards.forEach((c, i) => {
      evaluate(c.tr, t, s);
      const dealing = s.k > 0 && s.k < 1;
      const lift = Math.abs(Math.sin(s.flip)) * CW * c.size * .52;       // keep the turning edge above the felt
      c.mesh.position.set(s.x, s.y + lift, s.z);
      c.mesh.scale.setScalar(c.size);
      const spin = dealing && c.tr.segs[0].t0 + c.tr.segs[0].d > t ? (1 - s.k) ** 2 * (c.spin || 0) * 3 : 0;
      c.mesh.rotation.set(s.tilt || 0, s.yaw + spin, s.flip);
      c.mesh.visible = t >= c.tr.segs[0].t0;
      o.position.set(s.x, .0004, s.z); o.rotation.set(0, s.yaw, 0);
      o.scale.set(Math.max(.15, Math.abs(Math.cos(s.flip))), 1, Math.cos(s.tilt || 0)).multiplyScalar(c.mesh.visible ? c.size * (1 + s.y * 2) : 0);
      o.updateMatrix(); under.setMatrixAt(i, o.matrix);
      const bend = dealing ? Math.sin(PI * s.k) * (s.flip > .01 && s.flip < PI - .01 ? .011 : .004) : 0;
      if (bend !== c.bend) {
        c.bend = bend;
        const a = c.mesh.geometry.attributes.position, sign = Math.cos(s.flip) >= 0 ? 1 : -1;
        for (let i = 0; i < a.count; i++) {
          const x = flat[i * 3];
          a.array[i * 3 + 1] = flat[i * 3 + 1] + sign * bend * (1 - (2 * x / CW) ** 2);
        }
        a.needsUpdate = true;
        c.mesh.geometry.computeVertexNormals();
      }
    });
    under.instanceMatrix.needsUpdate = true;
    contacts.forEach((m, i) => {
      const c = cards[i];
      evaluate(c.tr, t, s);
      const k = Math.min(1, (s.tilt || 0) / .2), foot = CH * c.size / 2 * Math.cos(s.tilt || 0);
      m.material.opacity = .85 * k;
      m.position.set(s.x + Math.sin(s.yaw) * foot, .0007 + i * .0001, s.z + Math.cos(s.yaw) * foot);
      m.rotation.y = s.yaw;
      m.scale.set(CW * c.size * 1.35, 1, .075);
    });
    for (const c of chips) {
      evaluate(c.tr, t, s);
      const air = s.lift > .012 ? Math.sin(PI * s.k) : 0;
      o.position.set(s.x, s.y, s.z); o.rotation.set(air * .9 * Math.sin(c.blob), s.yaw, air * .9 * Math.cos(c.blob)); o.scale.setScalar(1); o.updateMatrix();
      inst[c.v].setMatrixAt(c.i, o.matrix);
      o.position.set(s.x, .0006 + c.blob * 1e-7, s.z); o.rotation.set(0, 0, 0); o.scale.setScalar(1 + s.y * 4); o.updateMatrix();
      blobs.setMatrixAt(c.blob, o.matrix);
    }
    for (const v of VALUES) inst[v].instanceMatrix.needsUpdate = true;
    blobs.instanceMatrix.needsUpdate = true;
  }

  // a card lying flat hides one side: skip it, except in frames that redraw the shadows, which need both
  function hideUnseen(on) {
    for (const c of cards) { const f = Math.cos(c.mesh.rotation.z); c.mesh.material = c.sides[!on || Math.abs(f) < .99 ? 'both' : f > 0 ? 'up' : 'down']; }
  }

  shuffle(seed);
  return {
    group, shuffle, seek, hideUnseen,
    pot: t => potEvents.reduce((a, [at, v]) => at <= t ? a + v : a, 0),
    riverPos: new THREE.Vector3(lay.board[3][0], 0, lay.board[2][1]),
  };
}
