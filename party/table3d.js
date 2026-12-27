// The live table on the TV: the showroom's rooms, seen from higher up, with eight equal seats.
import * as THREE from 'three';
import { createPost } from '../js/post.js';
import { WORLDS } from '../js/worlds.js';
import { materials, buildTable, buildChairs } from '../js/table.js';
import { loading } from '../js/pieces.js';
import * as T from '../js/tex.js';
import { FX, fx } from '../js/fx.js';
import { createLive, SEATS, BOARD, SHOWN_SPAN } from './pieces-live.js';

const rad = THREE.MathUtils.degToRad, clamp = THREE.MathUtils.clamp;
// a deeper table than the showroom's, so that eight players and a big board fit
const SHAPE = {
  skyline: { size: [.8, 1.18] }, riviera: { size: [.8, 1.18], shape: 2.5 },
  saloon: { size: [.8, 1.17], shape: 2.5 }, nightclub: { size: [.78, 1.16] },
};
// what the page keeps clear for a name plate, measured from the screen's edges on a 1920 x 1080 screen
const PLATE = { w: 312, h: 162, mx: 58, my: 40, sign: 168, side: 372, low: 204, high: 332 };
const PLAY = { elev: 44, fov: 34 };
// chair yaw 0 sits on the far side facing us; none in front, where they would block the view
const CHAIRS = [[-1.66, .05, Math.PI / 2], [-.86, -1.17, .3], [0, -1.27, 0], [.86, -1.17, -.3], [1.66, .05, -Math.PI / 2]].map(([x, z, yaw]) => ({ x, z, yaw }));
const FONTS = [['Josefin Sans', 'josefin-sans-latin-700-normal'], ['Marcellus', 'marcellus-latin-400-normal'], ['Rye', 'rye-latin-400-normal'], ['Unbounded', 'unbounded-latin-600-normal']];
const wait = ms => new Promise(r => setTimeout(r, ms));

function freeTextures(m) { for (const v of Object.values(m)) if (v?.isTexture && !v.userData.keep) v.dispose(); }
function dispose(s) {
  s?.traverse(o => {
    o.geometry?.dispose();
    for (const m of [o.material].flat()) if (m) { freeTextures(m); m.dispose(); }
    if (o.isInstancedMesh) o.dispose();
    if (o.isLight) { o.shadow?.map?.dispose(); o.map?.dispose?.(); }
  });
}

// printed on the felt: the house name and five places for the board. The cards cover it as they come.
function print(world) {
  const px = 1000, w = 1.5, h = .5;
  const t = T.tex(T.canvas(px * w | 0, px * h | 0, (g, W, H) => {
    g.strokeStyle = g.fillStyle = world.line; g.lineWidth = 3;
    const cw = .148 * BOARD.size * px * .97, ch = .207 * BOARD.size * px * .97;
    g.globalAlpha = .5;
    for (let i = 0; i < 5; i++) { g.beginPath(); g.roundRect(W / 2 + (i - 2) * BOARD.gap * px - cw / 2, H / 2 - ch / 2, cw, ch, 20); g.stroke(); }
    g.globalAlpha = .9; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${world.id === 'nightclub' ? 82 : world.id === 'riviera' ? 132 : 112}px ${world.font}`;
    const word = 'Riverhouse';
    // knock the outlines back where the name crosses them
    g.save(); g.globalCompositeOperation = 'destination-out'; g.globalAlpha = .85; g.lineWidth = 46; g.lineJoin = 'round'; g.strokeText(word, W / 2, H / 2); g.restore();
    g.save(); g.translate(W / 2, H / 2); g.scale(1, 1.25); g.fillText(word, 0, 0); g.restore();
  }));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), fx(new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: .95, envMapIntensity: .2 }), 'soft'));
  m.position.set(0, .0003, BOARD.z); m.receiveShadow = true; m.renderOrder = -2;
  return m;
}


export async function createTable3D(canvas) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('This screen cannot show 3D graphics (WebGL 2 is missing).');
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const post = createPost(renderer), pmrem = new THREE.PMREMGenerator(renderer);
  const view = new THREE.PerspectiveCamera(PLAY.fov, 16 / 9, .1, 90), probe = view.clone(), v3 = new THREE.Vector3();
  const fonts = Promise.all(FONTS.map(([name, file]) => new FontFace(name, `url(${new URL(`../assets/fonts/${file}.woff`, import.meta.url)})`).load().then(f => document.fonts.add(f)).catch(() => {})));

  let W = 0, H = 0, ratio = 1, minRatio = .75;
  let key, rim, hemi, scene, room, live, world, worldId = null, table, envRT, sized = [], shots;
  let state = null, clock = 0, push = 0, idleK = 1, idling = true, fade = 0, fadeTo = 0, swap = 0, fresh = 3, manual = false;
  const listeners = new Set();

  // ---------------------------------------------------------------- a room
  function build(id) {
    live?.dispose(); dispose(scene); envRT?.dispose(); sized = [];
    worldId = id; world = { ...WORLDS[id], ...SHAPE[id], emblem: false };
    scene = new THREE.Scene();
    const env = world.env(); envRT = pmrem.fromScene(env, .04); dispose(env); scene.environment = envRT.texture;
    const L = world.lights; key = new THREE.SpotLight(L.key[0], L.key[1] * 1.12, 0, L.key[3] * 1.2, L.key[4], 2);
    key.position.set(...L.key[2]); key.castShadow = true; key.shadow.mapSize.setScalar(2048);
    key.shadow.bias = -.0002; key.shadow.normalBias = .004; key.shadow.radius = 3; key.shadow.camera.near = .5; key.shadow.camera.far = 9;
    rim = new THREE.DirectionalLight(L.rim[0], L.rim[1]); rim.position.set(...L.rim[2]);
    scene.add(key, key.target, rim, hemi = new THREE.HemisphereLight(...L.hemi));
    const M = materials(world), felt = buildTable(world, M, false);
    table = felt.userData;
    const around = new THREE.Group();
    room = world.build(around, M, key);
    live = createLive(world, { still: still.matches });
    if (state) live.adopt(state);
    scene.add(felt, print(world), buildChairs(world, M, CHAIRS), live.group, around);
    FX.uFx.value = (world.fx || 0) * (still.matches ? .35 : .7);       // calmer than the showroom: people are reading this
    post.u.bloom.value = world.bloom; post.threshold.value = world.thr;
    post.u.lift.value.setRGB(...world.lift); post.u.sat.value = world.sat; post.u.contrast.value = world.contrast;
    post.taps(Math.round(20 * (world.dof < .5 ? .6 : 1)));
    scene.traverse(o => { if (o.material?.uniforms?.h) sized.push(o.material.uniforms.h); });
    frame(); fresh = 3;
  }

  async function setWorld(id) {
    if (!WORLDS[id]) id = 'skyline';
    const mine = ++swap;
    await fonts;
    if (mine !== swap || id === worldId) { if (mine === swap) fadeTo = 1; return; }
    if (scene && !manual && !document.hidden) { fadeTo = 0; await wait(300); if (mine !== swap) return; }
    build(id);
    // the painted cards arrive as one picture; do not lift the curtain on the plain stand-ins
    for (let i = 0; i < 160 && loading.size; i++) await wait(50);
    if (mine === swap) fadeTo = 1;
  }

  // ---------------------------------------------------------------- camera
  function aim(cam, s) {
    cam.fov = s.fov; cam.aspect = W / H; cam.updateProjectionMatrix();
    cam.position.set(Math.sin(s.az) * Math.cos(s.el) * s.d, Math.sin(s.el) * s.d, s.z + Math.cos(s.az) * Math.cos(s.el) * s.d);
    cam.lookAt(0, 0, s.z);
    cam.projectionMatrix.elements[9] = s.shift; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.updateMatrixWorld();
  }
  // Playing: as close as possible while a 300 x 130 plate, a safe edge and the sign at the top still fit around the cards.
  function fitPlay(s) {
    const u = Math.min(W / 1920, H / 1080), { w, h, tilt } = SHOWN_SPAN, up = Math.sin(tilt) * h + .03, far = Math.cos(tilt) * h / 2;
    const side = 1 - 2 * PLATE.side * u / W, low = -1 + 2 * PLATE.low * u / H, high = 1 - 2 * PLATE.high * u / H;
    const at = d => { aim(probe, { ...s, d, shift: 0 }); const y = (a, b) => v3.set(0, a, b).project(probe).y;
      v3.set(SEATS[6].cards[0] + w / 2, 0, SEATS[6].cards[1] + far).project(probe); return { x: v3.x, lo: y(0, SEATS[0].cards[1] + far), hi: y(up, SEATS[4].cards[1] - far) }; };
    let a = 1, b = 14;
    for (let i = 0; i < 26; i++) { const d = (a + b) / 2, m = at(d); m.x > side || m.hi - m.lo > high - low ? a = d : b = d; }
    const m = at(b); return { ...s, d: b, shift: (m.lo + m.hi - low - high) / 2 };
  }
  // stand as close as the frame allows: the table's edge must stay within +-x and between bottom and top
  function fit(s, x, bottom, top) {
    const pts = []; table.o.forEach((p, i) => { if (i % 4 === 0) pts.push([p.x + p.nx * table.outer, .02, p.z + p.nz * table.outer]); });
    const measure = d => {
      aim(probe, { ...s, d, shift: 0 });
      let mx = 0, lo = 9, hi = -9;
      for (const p of pts) { v3.set(...p).project(probe); mx = Math.max(mx, Math.abs(v3.x)); lo = Math.min(lo, v3.y); hi = Math.max(hi, v3.y); }
      return { mx, lo, hi };
    };
    let a = 1, b = 12;
    for (let i = 0; i < 26; i++) { const d = (a + b) / 2, m = measure(d); m.mx > x || m.hi - m.lo > top - bottom ? a = d : b = d; }
    return { ...s, d: b, shift: measure(b).lo - bottom };
  }
  function frame() {
    if (!table || !W) return;
    const wide = W / H;
    const fov = wide < 1.5 ? PLAY.fov * 1.15 : PLAY.fov;
    const play = fitPlay({ az: 0, el: rad(PLAY.elev), fov, z: 0 });
    const hush = fitPlay({ ...play, el: play.el + .11 });       // the view a runout rises to
    const lobby = fit({ az: 0, el: rad((world.elev || [0, 31])[1] - 3), fov: 40, z: 0 }, .9, -.86, .4);
    shots = { play, lobby, hush };
    aim(probe, lobby); room?.frame?.(probe, lobby.shift);
    fresh = 3;
  }
  const mix = (a, b, k) => a + (b - a) * k, ease = k => k * k * (3 - 2 * k);
  function shoot() {
    const k = ease(idleK), p = ease(push), { play, lobby, hush } = shots, s = {};
    // rise over the board and let the room go dark while a runout holds its breath
    for (const key of ['el', 'd', 'fov', 'shift', 'z', 'az']) s[key] = mix(mix(play[key], hush[key], p), lobby[key], k);
    if (!still.matches) { s.az += k * Math.sin(clock * .055) * .42; s.el += k * Math.sin(clock * .038 + 1) * .05; s.d *= 1 - k * .05 * (1 + Math.sin(clock * .047)); }
    aim(view, s);
    post.u.focus.value = s.d; post.u.range.value = 1.5;
    post.u.maxCoc.value = 4 * (canvas.height / 1080) * world.dof;
    const px = canvas.height / (2 * Math.tan(rad(s.fov) / 2));
    for (const h of sized) h.value = px;
  }

  // ---------------------------------------------------------------- where the page may put its labels
  let spots = null;
  const to = (x, y, z) => { v3.set(x, y, z).project(view); return { x: (v3.x + 1) / 2 * W, y: (1 - v3.y) / 2 * H }; };
  function anchors() {
    if (spots) return spots;
    if (!shots || !W) return Object.assign([], { board: { x: 0, y: 0 }, pot: { x: 0, y: 0 }, scale: 1 });
    const scale = Math.min(W / 1920, H / 1080), hw = (PLATE.w / 2 + 3) * scale, hh = (PLATE.h / 2 + 2) * scale, ex = PLATE.mx * scale, ey = PLATE.my * scale;
    const felt = []; for (let i = 0; i < table.o.length; i += 2) { const p = table.o[i]; felt.push(to(p.x + p.nx * .012, .02, p.z + p.nz * .012)); }
    const mid = to(0, 0, 0);
    // cards turned up at a seat stand a little proud of the felt: keep plates off those too
    const { w, h, tilt } = SHOWN_SPAN, up = Math.sin(tilt) * h + .03, far = Math.cos(tilt) * h / 2, held = [];
    for (const { cards: [x, z] } of SEATS) for (const f of [-.5, -.25, 0, .25, .5]) held.push(to(x + f * w, up, z - far), to(x + f * w, 0, z + far));
    const inside = (x, y) => { let c = false; for (let i = 0, j = felt.length - 1; i < felt.length; j = i++) { const a = felt[i], b = felt[j]; if (a.y > y !== b.y > y && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
    const hits = (x, y) => inside(x, y) || [...felt, ...held].some(p => Math.abs(p.x - x) < hw && Math.abs(p.y - y) < hh);
    const list = SEATS.map((s, seat) => {
      // step outward from the seat until the plate is clear of the felt, or the screen runs out
      const a = to(s.cards[0], 0, s.cards[1]);
      let dx = a.x - mid.x, dy = a.y - mid.y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      let x = a.x, y = a.y;
      const step = 3 * scale;
      for (let i = 0; i < 400; i++) {
        x = clamp(x + dx * step, hw + ex, W - hw - ex); y = clamp(y + dy * step, hh + (Math.abs(dx) < .1 ? PLATE.sign * scale : ey), H - hh - ey);
        const ox = x - a.x, oy = y - a.y;
        if (Math.hypot(ox, oy) > hh && !hits(x, y)) break;
      }
      return { x, y, seat, bet: to(s.label[0], .02, s.label[1]) };
    });
    // plates never touch each other: slide neighbours apart along the shorter way
    for (let n = 0; n < 24; n++) {
      let moved = false;
      for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) {
        const a = list[i], b = list[j], ox = 2 * hw + 10 * scale - Math.abs(a.x - b.x), oy = 2 * hh + 8 * scale - Math.abs(a.y - b.y);
        if (ox <= .01 || oy <= .01) continue;
        moved = true;
        const key = ox < oy ? 'x' : 'y', o = (ox < oy ? ox : oy) / 2, sg = a[key] < b[key] ? -1 : 1, m = key === 'x' ? hw + ex : hh + ey, max = (key === 'x' ? W : H) - m;
        a[key] = clamp(a[key] + sg * o, m, max); b[key] = clamp(b[key] - sg * o, m, max);
      }
      if (!moved) break;
    }
    const [px, pz] = live.potSpot();
    return spots = Object.assign(list, { board: to(0, .02, BOARD.z), pot: to(px, .02, pz), scale });
  }

  // ---------------------------------------------------------------- frames
  function resize() {
    W = canvas.clientWidth; H = canvas.clientHeight;
    if (!W || !H) return;
    renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); post.resize(); frame();
  }
  function bestRatio() { return Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.7e6 / (W * H || 1))); }   // about 1440p of real pixels at most
  function tick(real) {
    const dt = Math.min(real, .1);
    if (!still.matches) clock += dt;
    if (!scene || !W) return;
    const seek = (now, goal, rate) => Math.abs(goal - now) < .001 ? goal : now + (goal - now) * (1 - Math.exp(-dt * rate));
    const wantIdle = idling ? 1 : 0;
    idleK = still.matches ? wantIdle : idleK + clamp(wantIdle - idleK, -dt / 1.8, dt / 1.8);
    fade += clamp(fadeTo - fade, -dt / .25, dt / .5);
    const changed = live.tick(real, clock);
    push = still.matches ? 0 : seek(push, live.drama, live.drama > push ? 1.5 : 2.6);
    FX.uT.value = clock; room.update(clock);
    const dusk = 1 - .5 * ease(push); hemi.intensity = world.lights.hemi[2] * dusk; rim.intensity = world.lights.rim[1] * dusk; scene.environmentIntensity = .35 + .65 * dusk;
    key.intensity = (worldId === 'saloon' ? key.intensity : world.lights.key[1] * 1.12) * (1 - .3 * ease(push));
    renderer.toneMappingExposure = world.exposure * ease(fade);
    post.u.time.value = still.matches ? 0 : clock % 10;
    if (changed || room.liveShadow || fresh > 0) renderer.shadowMap.needsUpdate = true;
    fresh--;
    spots = null; shoot(); post.render(scene, view);
    for (const fn of listeners) fn();
  }
  let last = 0, slow = 0, lost = false;
  function loop(now) {
    requestAnimationFrame(loop);
    const ms = now - last; last = now;
    if (manual || lost) return;
    slow = ms > 28 && ms < 250 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 80 && ratio > minRatio) { ratio = Math.max(minRatio, ratio * .85); slow = 0; resize(); }      // trade pixels for smoothness
    tick(ms / 1000 || .016);
  }

  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; const id = worldId; worldId = null; if (id) setWorld(id); });
  let rt; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => { if (canvas.clientWidth !== W || canvas.clientHeight !== H) { ratio = bestRatio(); resize(); } }, 80); }).observe(canvas);
  W = canvas.clientWidth; H = canvas.clientHeight; ratio = bestRatio(); minRatio = Math.min(ratio, .75);
  resize();
  requestAnimationFrame(t => { last = t; loop(t); });

  return {
    setWorld,
    update(next, events = []) { state = next; live?.update(next, events, document.hidden && !manual); },
    anchors,
    onFrame(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    idle(on) { idling = !!on; },
    // for automated screenshots: stop the clock and move it by hand
    test: {
      hold() { manual = true; fade = fadeTo = 1; }, tick, get live() { return live; }, info: () => ({ ...renderer.info.memory, calls: renderer.info.render.calls, programs: renderer.info.programs.length }),
      cut() { idleK = idling ? 1 : 0; push = live.drama; }, set clock(t) { clock = t; },
      push(v) { push = v; spots = null; shoot(); },
      cards: () => SEATS.map(({ cards: [x, z] }, seat) => { const { w, h, tilt } = SHOWN_SPAN, up = Math.sin(tilt) * h + .03, far = Math.cos(tilt) * h / 2, c = [to(x - w / 2, up, z - far), to(x + w / 2, up, z - far), to(x - w / 2, 0, z + far), to(x + w / 2, 0, z + far)];
        return { seat, l: Math.min(...c.map(p => p.x)), r: Math.max(...c.map(p => p.x)), t: Math.min(...c.map(p => p.y)), b: Math.max(...c.map(p => p.y)) }; }),
      skip(s) { live.tick(s, clock); fresh = 3; },
    },
  };
}
