// 1880s frontier saloon at dusk: swing doors and tall windows open onto red mesas and far lightning.
import * as THREE from 'three';
import * as T from './tex.js';
import { FX } from './fx.js';
import { std, basic, FLOOR, envScene, dome, points, mesh, disc, glowSprite } from './kit3d.js';

const V2 = p => new THREE.Vector2(...p);
const lathe = (pts, n = 24) => new THREE.LatheGeometry(pts.map(V2), n);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

export function boards(seed, base, gap, w = 1024, n = 10) {
  return T.canvas(w, 1024, (c, W, H) => {
    const r = T.rng(seed), bw = W / n;
    for (let i = 0; i < n; i++) {
      const [h, s, l] = base;
      c.fillStyle = `hsl(${h + r() * 6 - 3},${s}%,${l + r() * 9 - 4}%)`; c.fillRect(i * bw, 0, bw, H);
      for (let k = 0; k < 40; k++) {
        c.strokeStyle = r() < .6 ? 'rgba(20,8,2,.35)' : 'rgba(255,210,150,.12)'; c.lineWidth = .6 + r() * 2.4;
        const x = i * bw + r() * bw; c.beginPath(); c.moveTo(x, r() * H); c.bezierCurveTo(x + 6, r() * H, x - 6, r() * H, x + r() * 8 - 4, r() * H); c.stroke();
      }
      for (let k = 0; k < 3; k++) { c.fillStyle = 'rgba(30,12,4,.55)'; c.beginPath(); c.ellipse(i * bw + r() * bw, r() * H, 3 + r() * 6, 7 + r() * 14, 0, 0, 7); c.fill(); }
      c.fillStyle = gap; c.fillRect(i * bw, 0, 3, H);
      c.fillStyle = '#1a0f08'; for (const y of [20, H - 24]) { c.beginPath(); c.arc(i * bw + bw / 2, y, 4, 0, 7); c.fill(); }
    }
  });
}

function mesa(g, seed, z, y, width, height, color, top) {
  const r = T.rng(seed), s = new THREE.Shape();
  s.moveTo(-width / 2, 0);
  let x = -width / 2;
  while (x < width / 2) {
    // a butte: long talus slope, short sheer cliff, broken flat top
    const h = height * (.55 + r() * .45), talus = 1.1 + r() * 1.2, top = .7 + r() * 2.2, low = height * (.3 + r() * .12);
    s.lineTo(x + talus, h * .68); s.lineTo(x + talus + .12, h * .97);
    s.lineTo(x + talus + top * .4, h); s.lineTo(x + talus + top * .45, h * .93); s.lineTo(x + talus + top, h * .95);
    s.lineTo(x + talus + top + .14, h * .66); x += talus * 2 + top; s.lineTo(x, low); x += r() * 1.2; s.lineTo(x, low);
  }
  s.lineTo(width / 2, -2); s.lineTo(-width / 2, -2);
  const geo = new THREE.ShapeGeometry(s);
  const p = geo.attributes.position, col = [], a = new THREE.Color(color), b = new THREE.Color(top);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { c.copy(a).lerp(b, THREE.MathUtils.clamp(p.getY(i) / height, 0, 1)); col.push(c.r, c.g, c.b); }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, basic({ vertexColors: true, side: THREE.DoubleSide }));
  m.position.set(0, y, z); g.add(m);
}

function lantern(g, M, x, y, z, s = 1) {
  const l = new THREE.Group(); l.position.set(x, y, z); l.scale.setScalar(s);
  mesh(l, lathe([[0, 0], [.075, 0], [.085, .02], [.055, .06], [.035, .08], [0, .08]]), M.iron, 0, 0, 0);
  const flame = std({ color: '#ffcf8a', emissive: '#ff9a34', emissiveIntensity: 2.6, transparent: true, opacity: .92 });
  mesh(l, lathe([[.028, .08], [.055, .13], [.05, .19], [.028, .24], [.02, .24]]), flame);
  mesh(l, lathe([[0, .24], [.05, .24], [.05, .26], [.015, .29], [0, .3]]), M.iron);
  mesh(l, new THREE.TorusGeometry(.07, .004, 6, 24, Math.PI), M.iron, 0, .21, 0);
  const glow = glowSprite('#ff9838', .85, .3); glow.position.y = .16; l.add(glow);
  g.add(l);
  return { flame, glow, seed: x * 7 + z };
}

function room(g, M, key) {
  const sky = dome(40, '#2a1c66', '#ff9a48', '#3a1a20', 'col=mix(col,vec3(.3,.09,.36),smoothstep(.03,.14,h)*(1.-smoothstep(.2,.55,h))); col+=vec3(.9,.45,.12)*exp(-abs(h-.012)*55.); vec3 sd=normalize(vec3(.5,.04,-.86)); col+=vec3(1.6,.62,.2)*pow(max(0.,dot(p,sd)),60.);');
  sky.rotation.x = -.2; g.add(sky);
  // desert and three ranges of mesas, lighter with distance
  const ground = new THREE.Mesh(new THREE.RingGeometry(4.75, 38, 64).rotateX(-Math.PI / 2), std({ color: '#7a2f1c', roughness: 1 }));
  ground.position.y = FLOOR - 5.6; g.add(ground);
  for (const turn of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const q = new THREE.Group(); q.rotation.y = turn; g.add(q);
    mesa(q, 5 + turn * 3, -30, -6.6, 62, 7.0, '#a85070', '#5a2c64');
    mesa(q, 11 + turn * 3, -21, -6.6, 46, 6.0, '#4a1018', '#a83a20');
    mesa(q, 17 + turn * 3, -13, -6.6, 30, 4.6, '#10060c', '#4a1a18');
  }
  // porch and hitching rail just outside the doors
  const porch = new THREE.Mesh(new THREE.RingGeometry(4.5, 5.7, 64).rotateX(-Math.PI / 2), std({ color: '#3a2214', roughness: .8 }));
  porch.position.y = FLOOR - .02; g.add(porch);
  for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2; mesh(g, box(.08, .8, .08), M.wood, Math.sin(a) * 5.6, FLOOR + .4, Math.cos(a) * 5.6).rotation.y = a; }
  mesh(g, new THREE.TorusGeometry(5.6, .045, 8, 96).rotateX(Math.PI / 2), M.wood, 0, FLOOR + .8);
  // saguaros standing on the nearest ridge
  const cactus = std({ color: '#15220f', roughness: .9 });
  for (const [x, z, s] of [[-2.3, -12, 1.1], [3.1, -12.5, 1.4], [1.0, -12.8, .8]]) {
    const c = new THREE.Group(); c.position.set(x, -4.6, z); c.scale.setScalar(s); g.add(c);
    mesh(c, new THREE.CapsuleGeometry(.17, 2.2, 6, 14), cactus, 0, .9, 0);
    for (const d of [-1, 1]) mesh(c, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(d * .42, .04, 0), new THREE.Vector3(d * .47, .65, 0)]), 16, .11, 10), cactus, 0, 1.0 + d * .2, 0);
  }

  // plank floor
  const floorT = T.tex(boards(23, [28, 24, 18], '#0d0603'), { repeat: [3, 3] });
  g.add(disc(4.85, std({ map: floorT, roughness: .62, envMapIntensity: .3 })));

  // walls: a ring of bays, open where the doors and windows are
  const wallM = std({ map: T.tex(boards(31, [24, 24, 15], '#0b0502'), { repeat: [1, 1] }), roughness: .8, envMapIntensity: .25 });
  const trim = std({ color: '#2a150a', roughness: .55 });
  const N = 16, R = 4.55, W = 2 * R * Math.tan(Math.PI / N) + .02, H = 3.4;
  const panel = (bay, w, h, x, y) => { const geo = box(w, h, .1); const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 1.6, uv.getY(i) * h / 1.6); mesh(bay, geo, wallM, x, y, 0); };
  const doors = [];
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2;
    const bay = new THREE.Group(); bay.position.set(Math.sin(a) * R, FLOOR, Math.cos(a) * R); bay.rotation.y = a + Math.PI;
    g.add(bay);
    const rel = (i - N / 2 + N) % N;             // 0 = straight ahead of the player
    const door = rel === 0, win = rel === 1 || rel === N - 1 || rel === 5 || rel === N - 5;
    if (door) {
      panel(bay, .14, H, -W / 2 + .07, H / 2); panel(bay, .14, H, W / 2 - .07, H / 2); panel(bay, W, H - 2.45, 0, 2.45 + (H - 2.45) / 2);
      mesh(bay, box(W, .09, .16), trim, 0, 2.45, 0);
      for (const s of [-1, 1]) {
        const hinge = new THREE.Group(); hinge.position.set(s * (W / 2 - .15), 0, .02); bay.add(hinge);
        const w = W / 2 - .17;
        const top = new THREE.Shape(); top.moveTo(0, .36); top.lineTo(w, .36); top.lineTo(w, .96); top.quadraticCurveTo(w * .5, 1.0, 0, 1.2); top.lineTo(0, .36);
        const hole = new THREE.Path(); hole.moveTo(.08, .46); hole.lineTo(w - .08, .46); hole.lineTo(w - .08, .87); hole.lineTo(.08, .99); top.holes.push(hole);
        const d = new THREE.Group(); d.scale.x = -s; hinge.add(d);
        mesh(d, new THREE.ExtrudeGeometry(top, { depth: .045, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 1 }), M.wood);
        for (let k = 0; k < 5; k++) mesh(d, box(w - .14, .045, .03), M.wood, w / 2, .52 + k * .092, .022).rotation.x = .6;
        doors.push({ hinge, s });
      }
    } else if (win) {
      panel(bay, W, .5, 0, .25); panel(bay, W, H - 2.45, 0, 2.45 + (H - 2.45) / 2);
      panel(bay, .16, 1.95, -W / 2 + .08, 1.47); panel(bay, .16, 1.95, W / 2 - .08, 1.47);
      for (const y of [.52, 1.55, 2.42]) mesh(bay, box(W - .24, .05, .14), trim, 0, y, 0);
      for (const x of [-(W / 2 - .18), 0, W / 2 - .18]) mesh(bay, box(.04, 1.93, .09), trim, x, 1.47, 0);
      mesh(bay, box(W - .3, .06, .26), trim, 0, .49, .08);
    } else panel(bay, W, H, 0, H / 2);
    mesh(bay, box(.17, H, .17), M.wood, -W / 2, H / 2, .08);
    mesh(bay, box(W, .16, .2), trim, 0, 2.72, .08);
    mesh(bay, box(W, .1, .13), trim, 0, .05, .06);
  }
  // the back bar, piano, barrels
  const br = T.rng(61);
  const bottle = lathe([[0, 0], [.042, 0], [.044, .16], [.016, .22], [.014, .3], [0, .3]], 14);
  const glassM = ['#7a3a0c', '#2c4a26', '#6a1c10', '#8a6a30'].map(c => std({ color: c, roughness: .12, metalness: .55, emissive: c, emissiveIntensity: .6 }));
  const at = (rel, dist) => { const a = (N / 2 + rel) / N * Math.PI * 2; const o = new THREE.Group(); o.position.set(Math.sin(a) * dist * .91, FLOOR, Math.cos(a) * dist * .91); o.rotation.y = a + Math.PI; g.add(o); return o; };
  const lamps = [];
  // two back bars where a wide screen sees the side walls: mirror, shelves, bottles, a lamp
  const mirror = std({ color: '#6a5238', metalness: .9, roughness: .22, emissive: '#3a1c08', emissiveIntensity: .45 });
  for (const rel of [-2.15, 2.15]) {
    const bar = at(rel, 4.2);
    bar.scale.y = .8;
    mesh(bar, box(1.7, .86, .42), wallM, 0, .43, .02);
    mesh(bar, box(1.84, .06, .54), M.wood, 0, .89, .05);
    mesh(bar, box(1.5, .95, .02), mirror, 0, 1.55, -.3);
    for (const x of [-.8, .8]) mesh(bar, box(.09, 1.25, .12), trim, x, 1.55, -.26);
    mesh(bar, box(1.75, .1, .18), trim, 0, 2.17, -.24);
    for (const y of [1.22, 1.64]) {
      mesh(bar, box(1.55, .035, .2), M.wood, 0, y, -.19);
      for (let x = -.68; x < .7; x += .11 + br() * .07) mesh(bar, bottle, glassM[br() * 4 | 0], x, y + .02, -.18).scale.setScalar(.8 + br() * .4);
    }
    lamps.push(lantern(bar, M, rel < 0 ? .5 : -.5, .92, .12, 1.15));
    const wash = glowSprite('#ffa04a', 2.1, .16); wash.position.set(0, 1.45, .25); bar.add(wash);
  }
  const barrel = lathe([[0, 0], [.24, 0], [.3, .2], [.32, .36], [.3, .52], [.24, .72], [0, .72]], 28);
  for (const [rel, d, lamp] of [[-1.15, 3.75, true], [1.2, 3.85, true], [5, 4.2, false], [-6, 4.2, true]]) {
    const o = at(rel, d);
    mesh(o, barrel, wallM, 0, 0, 0, true);
    for (const [y, r] of [[.1, .278], [.62, .278], [.36, .323]]) mesh(o, new THREE.TorusGeometry(r, .009, 6, 40).rotateX(Math.PI / 2), M.iron, 0, y, 0);
    if (lamp) lamps.push(lantern(o, M, 0, .72, 0, 1.15));
  }
  const piano = at(-5, 4.35);
  mesh(piano, box(1.4, 1.25, .45), trim, 0, .62, 0);
  mesh(piano, box(1.5, .07, .55), M.wood, 0, 1.28, .03);
  mesh(piano, box(1.3, .06, .25), M.wood, 0, .74, .3);
  mesh(piano, box(1.2, .02, .14), std({ color: '#e8dcc0', roughness: .4 }), 0, .78, .32);
  for (let i = 0; i < 22; i++) if (i % 7 !== 2 && i % 7 !== 6) mesh(piano, box(.02, .02, .08), trim, -.57 + i * .054, .795, .29);
  lamps.push(lantern(piano, M, -.45, 1.31, .05));

  // wall lamps, so the room behind the player is not a black hole
  for (const rel of [3.3, -3.3, 6.5, -6.5, 7.6, -7.6]) {
    const o = at(rel, 4.72);
    mesh(o, box(.2, .04, .2), M.wood, 0, 1.55, .08);
    lamps.push(lantern(o, M, 0, 1.57, .1, 1.1));
  }

  // wagon-wheel chandelier, hung where the camera can see it
  const wheel = new THREE.Group(); g.add(wheel);
  mesh(wheel, new THREE.TorusGeometry(.62, .035, 8, 48).rotateX(Math.PI / 2), M.wood);
  mesh(wheel, new THREE.CylinderGeometry(.07, .07, .12, 16), M.iron);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    mesh(wheel, box(.62, .03, .03), M.wood, Math.cos(a) * .31, 0, -Math.sin(a) * .31).rotation.y = a;
    if (i % 2) lamps.push(lantern(wheel, M, Math.cos(a) * .62, .02, -Math.sin(a) * .62, .65));
  }
  for (const a of [0, 2.1, 4.2]) mesh(wheel, new THREE.CylinderGeometry(.006, .006, 1.6, 6), M.iron, Math.cos(a) * .3, .76, Math.sin(a) * .3).rotation.set(Math.sin(a) * .38, 0, -Math.cos(a) * .38);

  // last sun through the windows: a broad, faint, streaky wash hanging in the dust
  const shaft = T.tex(T.canvas(128, 256, (c, w, h) => {
    const r = T.rng(19), streak = Array.from({ length: 9 }, () => [r() * w, 5 + r() * 16, .25 + r() * .75]);
    const im = c.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let a = 0; for (const [sx, sw, k] of streak) a += k * Math.exp(-(((x - sx) / sw) ** 2));
      a = Math.min(1, a * .6) * Math.sin(x / (w - 1) * Math.PI) ** 2 * Math.sin(Math.min(1, y / h * 2.6) * Math.PI / 2) * (1 - y / h) ** 1.4 * (.8 + r() * .2);
      im.data.set([255, 196, 132, a * 255], (y * w + x) * 4);
    }
    c.putImageData(im, 0, 0);
  }));
  const shaftM = basic({ map: shaft, transparent: true, opacity: .085, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (const rel of [-1, 1]) {
    const o = at(rel, 4.9), p = new THREE.PlaneGeometry(1.5, 3.0); p.translate(0, -1.5, 0);
    const m = mesh(o, p, shaftM, 0, 2.3, .1); m.rotation.x = -.8;
  }
  const dust = points(380, r => [(r() - .5) * 6, FLOOR + .2 + r() * 2.2, -1.2 - r() * 3.6], [.004, .013], ['#ffd9a0', '#ffc070'], 1.3, .6);
  g.add(dust);

  // far-off dry lightning: a soft bloom in the cloud and a thin bolt, a slow swell and fade
  const bolt = new THREE.Group(); g.add(bolt);
  const boltM = basic({ color: '#d9ccff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  const zr = T.rng(9);
  const strike = (x, y, len, rad) => {
    const pts = [new THREE.Vector3(x, y, 0)];
    for (let i = 1; i <= 7; i++) pts.push(new THREE.Vector3(x + (zr() - .5) * .9, y - len * i / 7, 0));
    const path = new THREE.CurvePath(); for (let i = 0; i < 7; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    mesh(bolt, new THREE.TubeGeometry(path, 56, rad, 4), boltM);
  };
  strike(0, 3.2, 3.6, .022); strike(-.2, 1.9, 1.3, .012);
  const cloud = glowSprite('#9a80ff', 9, 0); cloud.position.set(0, 2.4, -.3); bolt.add(cloud);
  bolt.position.set(1.7, -2.3, -26);

  const base = key.intensity;
  const flicker = (t, s) => 1 + .045 * Math.sin(t * 7.3 + s) * Math.sin(t * 3.1 + s * 2) + .025 * Math.sin(t * 1.7 + s);
  return {
    frame(cam, shift) {
      const d = cam.position.z + 2.6, half = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), pitch = Math.atan2(cam.position.y, cam.position.z);
      wheel.position.set(0, cam.position.y + Math.tan(-pitch + Math.atan(((cam.aspect < .8 ? .7 : .97) + shift) * half)) * d, -2.6);
      wheel.scale.setScalar(Math.min(.82, half * cam.aspect * d * .95));
    },
    update(t) {
      for (const l of lamps) { const f = flicker(t, l.seed); l.flame.emissiveIntensity = 2.6 * f; l.glow.material.opacity = .3 * f; }
      key.intensity = base * (1 + (flicker(t, 2) - 1) * .5);
      // one gentle flash about every nine seconds
      const u = (t + 4) % 9, k = u < 1.1 ? Math.sin(Math.min(1, u / .25) * Math.PI / 2) * Math.exp(-Math.max(0, u - .25) * 3.2) : 0;
      boltM.opacity = .85 * k; cloud.material.opacity = .06 + .45 * k;
      doors.forEach(d => d.hinge.rotation.y = d.s * (.22 + .045 * Math.sin(t * .9 + d.s)));
      dust.position.set(Math.sin(t * .07) * .2, Math.sin(t * .11) * .12, 0);
    },
  };
}

export const saloon = {
  id: 'saloon', elev: [29, 24.5], shape: 2, size: [.68, 1.01], felt: '#4f6c55', feltSheen: '#688a6c', line: 'rgba(236,217,170,.55)', motto: '', pool: .16, falloff: .5, worn: 'rgba(214,208,170,.3)', font: 'Rye',
  card: ['#f2ead8', .2], own: { card: ['#e8e2d6', .09], edge: '#b89a6c' }, drink: '#8a3a06', coaster: '#4a3524', dof: .8, contrast: 1.08,
  leather: '#6e3312', chair: '#4a1f0c', leatherSheen: '#d08a50', stitch: '#e3c48e', metal: '#b9b4a6',
  exposure: 1.04, bloom: .4, thr: 2, lift: [.004, .002, .008], sat: 1.08,
  env: () => envScene('#140b10', [['#ffc98a', 5, [0, 3, 0], 1.6, 1.6], ['#e0603a', 1.2, [1, .6, -6], 6, 1.2], ['#5a66c0', 2.2, [-5, 2, -2], 3, 3], ['#ff9a40', 3, [4, .5, 2], .5, 1], ['#8a4a20', .8, [0, -3, 0], 8, 8], ['#f4e0c0', .9, [1, 2, 5], 3, 1]]),
  lights: { key: ['#ffd09a', 17, [.05, 2.1, .15], .55, 1], hemi: ['#6470b8', '#2a1608', .65], rim: ['#7a8cf0', 1.5, [-2.2, 1.1, -3]] },
  build: room,
};
