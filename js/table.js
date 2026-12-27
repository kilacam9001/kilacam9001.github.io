import * as THREE from 'three';
import { outline, sweep, cap, roundedShape } from './geo.js';
import * as T from './tex.js';
import { fx } from './fx.js';
import { boards } from './saloon.js';
import { bake } from './kit3d.js';

const Phys = p => fx(new THREE.MeshPhysicalMaterial(p), 'soft');

// hand-tooled saddle leather: scrolls and a stamped border pressed into the grain
function tooled(color) {
  const h = T.canvas(512, 256, (c, W, H) => {
    c.fillStyle = '#808080'; c.fillRect(0, 0, W, H);
    c.lineCap = 'round';
    const scroll = (x, y, r, dir) => { for (const [col, lw, o] of [['#303030', 7, 0], ['#d8d8d8', 3, 3]]) { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); for (let i = 0; i <= 60; i++) { const a = dir * i / 60 * 10.5, q = r * (1 - i / 75); c[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * q + o, y + Math.sin(a) * q + o); } c.stroke(); } };
    for (let x = 0; x <= W; x += 128) { scroll(x, H * .5, 56, 1); scroll(x + 64, H * .5, 40, -1); for (let k = 0; k < 5; k++) { c.fillStyle = '#404040'; c.beginPath(); c.ellipse(x + 64 + Math.cos(k * 1.26) * 52, H * .5 + Math.sin(k * 1.26) * 52, 12, 5, k * 1.26, 0, 7); c.fill(); } }
    for (const y of [22, H - 22]) for (let x = 8; x < W; x += 16) { c.strokeStyle = '#383838'; c.lineWidth = 4; c.beginPath(); c.arc(x, y, 6, 0, Math.PI); c.stroke(); }
  });
  const d = h.getContext('2d').getImageData(0, 0, 512, 256).data;
  const n = T.canvas(512, 256, c => {
    const im = c.createImageData(512, 256), at = (x, y) => d[(((y + 256) % 256) * 512 + (x + 512) % 512) * 4] / 255;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 512; x++) {
      const dx = (at(x + 2, y) - at(x - 2, y)) * 1.5, dy = (at(x, y + 2) - at(x, y - 2)) * 1.5, l = Math.hypot(dx, dy, 1), i = (y * 512 + x) * 4;
      im.data.set([(-dx / l * .5 + .5) * 255, (dy / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255, 255], i);
    }
    c.putImageData(im, 0, 0);
  });
  const shade = T.canvas(512, 256, c => { c.fillStyle = '#fff'; c.fillRect(0, 0, 512, 256); c.globalAlpha = .55; c.globalCompositeOperation = 'multiply'; c.filter = 'none'; c.drawImage(h, 0, 0); c.globalAlpha = 1; });
  return Phys({ color, map: T.tex(shade, { repeat: [1, 1] }), normalMap: T.tex(n, { srgb: false, repeat: [1, 1] }), normalScale: new THREE.Vector2(1.2, 1.2), roughness: .42, clearcoat: .35, clearcoatRoughness: .3 });
}

export function materials(w) {
  const grain = T.leatherGrain();
  const leather = color => {
    const n = T.tex(grain, { srgb: false, repeat: [2, 2] });
    return Phys({ color, roughness: .46, roughnessMap: T.tex(T.roughNoise(7, .85, .5), { srgb: false, repeat: [1, 1] }), normalMap: n, normalScale: new THREE.Vector2(.55, .55), clearcoat: .3, clearcoatRoughness: .38, sheen: .25, sheenColor: new THREE.Color(w.leatherSheen) });
  };
  let apron;
  if (w.id === 'skyline') apron = Phys({ map: T.tex(T.walnut(11, '#3a1e11', '#8a5330'), { repeat: [1, 1] }), roughness: .28, clearcoat: 1, clearcoatRoughness: .12 });
  else if (w.id === 'riviera') apron = Phys({ map: T.tex(T.walnut(4, '#bd9465', '#d9bb8e', '#8d683f'), { repeat: [1, 1] }), roughness: .4, clearcoat: .35, clearcoatRoughness: .3 });
  else if (w.id === 'saloon') apron = Phys({ map: T.tex(boards(77, [27, 46, 30], 'rgba(30,14,5,.5)', 1024, 3), { repeat: [1, 1] }), roughness: .48, clearcoat: .25, clearcoatRoughness: .3 });
  else apron = Phys({ color: '#030309', roughness: .08, metalness: .5, clearcoat: 1, clearcoatRoughness: .03 });
  const iron = Phys({ color: '#2a2522', metalness: .85, roughness: .55, roughnessMap: T.tex(T.roughNoise(51, .8, .8), { srgb: false, repeat: [4, 2] }) });
  return {
    leather: leather(w.leather), chair: leather(w.chair),
    apron,
    wood: apron,
    stone: w.id === 'riviera' ? Phys({ map: T.tex(T.travertine(2), { repeat: [1, 1] }), roughness: .42, clearcoat: .2 }) : apron,
    trim: Phys({ color: w.metal, metalness: 1, roughness: w.id === 'nightclub' ? .2 : .26, roughnessMap: T.tex(T.roughNoise(31, .8, .7), { srgb: false, repeat: [3, 1] }) }),
    metal: Phys({ color: w.metal, metalness: 1, roughness: .32 }),
    iron,
    under: w.id === 'nightclub' ? fx(new THREE.MeshPhysicalMaterial({ color: '#020206', roughness: .1, metalness: .2, clearcoat: .6, clearcoatRoughness: .05, envMapIntensity: .3 }), 'under') : null,
    tooled: w.id === 'saloon' ? tooled(w.leather) : null,
  };
}

export function buildTable(w, M, portrait) {
  const g = new THREE.Group();
  const [sa, sb] = w.size;
  const a = portrait ? sa : sb * 1.04, b = portrait ? sb : sa;
  const o = outline(w.shape, a, b, 260);
  const add = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };

  // felt
  const fm = T.tex(T.feltMap(w, a, b, o));
  fm.userData.keep = false;
  const fn = T.tex(T.feltFibre(), { srgb: false, repeat: [a * 2 / .22, b * 2 / .22] });
  add(cap(o, 0, a, b), Phys({ map: fm, normalMap: fn, normalScale: new THREE.Vector2(.5, .5), roughness: .96, sheen: 1, sheenRoughness: .55, sheenColor: new THREE.Color(w.feltSheen), envMapIntensity: w.id === 'skyline' ? .18 : .3 }), false);
  if (w.fx) fx(g.children.at(-1).material, 'top');

  const tube = (cx, cy, r, from, to, n = 14) => Array.from({ length: n + 1 }, (_, i) => {
    const t = from + (to - from) * i / n; return [cx + Math.cos(t) * r, cy + Math.sin(t) * r];
  });
  // padded rail: a flattened, rounded bolster
  const pad = (x0, x1, h) => {
    const mid = (x0 + x1) / 2, r = (x1 - x0) / 2;
    return Array.from({ length: 21 }, (_, i) => {
      const t = Math.PI - i / 20 * Math.PI;
      const c = Math.cos(t), s = Math.sin(t);
      return [mid + Math.sign(c) * Math.abs(c) ** .7 * r, .006 + Math.abs(s) ** .65 * h];
    });
  };
  let stitches = [], outer;
  if (w.id === 'skyline') {
    add(sweep(o, [[-.002, 0], [0, .011], [.006, .016], [.013, .013], [.016, .004]], .3), M.trim);
    add(sweep(o, [[.015, 0], [.015, .012], ...pad(.016, .158, .056), [.16, 0]], .28), M.leather);
    add(sweep(o, [[.158, .004], [.165, .014], [.172, .012], [.176, .002]], .3), M.trim);
    add(sweep(o, [[.174, .004], [.19, .002], [.196, -.012], [.196, -.05], [.18, -.075], [.15, -.085], [.05, -.1], [-.05, -.1]], 1.2, .3), M.apron);
    stitches = [[.033, .0535], [.141, .0535]]; outer = .196;
  } else if (w.id === 'riviera') {
    add(sweep(o, [[-.002, 0], ...tube(.006, .004, .008, Math.PI, 0, 8), [.016, 0]], .3), M.trim);
    add(sweep(o, [[.014, 0], ...pad(.015, .115, .042), [.117, 0]], .28), M.leather);
    add(sweep(o, [[.115, .004], [.118, .02], [.124, .025], [.194, .025], [.204, .02], [.21, .008], [.21, -.026], [.2, -.038], [.17, -.042]], 1.2, .3), M.wood);
    add(sweep(o, [[.17, -.04], [.172, -.09], [.16, -.104], [.05, -.108], [-.05, -.108]], .5), M.stone);
    add(sweep(o, [[.175, -.05], [.181, -.046], [.183, -.056], [.176, -.062]], .3), M.trim);
    stitches = [[.033, .042], [.097, .042]]; outer = .21;
  } else if (w.id === 'saloon') {
    add(sweep(o, [[-.002, 0], ...tube(.005, .004, .007, Math.PI, 0, 8), [.014, 0]], .3), M.iron);
    add(sweep(o, [[.012, 0], [.013, .012], ...pad(.014, .15, .048), [.152, 0]], .36, .136), M.tooled);
    add(sweep(o, [[.15, .004], [.154, .02], [.162, .026], [.232, .026], [.244, .018], [.248, 0], [.248, -.03]], 1.1, .3), M.wood);
    add(sweep(o, [[.246, -.028], [.256, -.032], [.256, -.074], [.246, -.078]], .5), M.iron);
    add(sweep(o, [[.244, -.076], [.232, -.11], [.18, -.125], [.05, -.13], [-.05, -.13]], 1.1, .3), M.wood);
    stitches = [[.03, .046], [.134, .046]]; outer = .25;
  } else {
    add(sweep(o, [[-.002, 0], ...tube(.006, .003, .008, Math.PI, 0, 8), [.016, 0]], .3), M.trim);
    add(sweep(o, [[.014, 0], ...pad(.015, .092, .036), [.094, 0]], .28), M.leather);
    add(sweep(o, [[.092, .006], [.096, .02], [.102, .023], [.196, .023], [.202, .021]], .8), M.under);
    add(sweep(o, [[.2, .022], ...tube(.209, .013, .012, Math.PI / 2, -Math.PI / 2, 10), [.202, 0]], .3), M.trim);
    add(sweep(o, [[.208, .004], [.206, -.05], [.16, -.1], [.05, -.12], [-.05, -.12]], .8), M.apron);
    add(sweep(o, [[.205, -.048], [.213, -.054], [.203, -.06]], .3), M.trim, false);
    stitches = [[.028, .033]]; outer = .22;
  }

  // silver conchos along the saloon rail, rivets on its iron band
  if (w.id === 'saloon') {
    const dome = new THREE.LatheGeometry([[0, .0095], [.004, .009], [.0055, .0055], [.011, .0062], [.0145, .004], [.0195, .0042], [.022, .0012], [.022, 0]].map(p => new THREE.Vector2(...p)), 24);
    const every = (step, off, y, geo, mat, tiltOut) => {
      const n = Math.floor(o.length_ / step), im = new THREE.InstancedMesh(geo, mat, n), q = new THREE.Object3D();
      let j = 0;
      for (let i = 0; i < n; i++) {
        const s = i / n * o.length_;
        while (j < o.length - 1 && o[j + 1].s < s) j++;
        const p = o[j];
        q.position.set(p.x + p.nx * off, y, p.z + p.nz * off);
        q.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(p.nx * tiltOut, 1 - Math.abs(tiltOut), p.nz * tiltOut).normalize());
        q.updateMatrix(); im.setMatrixAt(i, q.matrix);
      }
      im.castShadow = im.receiveShadow = true; g.add(im);
    };
    every(.19, .084, .0545, dome.scale(1.35, 1.35, 1.35), M.metal, .05);
    every(.075, .257, -.052, new THREE.SphereGeometry(.007, 10, 8), M.metal, 1);
  }
  // stitching
  const sg = new THREE.CapsuleGeometry(.0011, .008, 2, 5).rotateZ(Math.PI / 2);
  const n = Math.floor(o.length_ / .016);
  const st = new THREE.InstancedMesh(sg, fx(new THREE.MeshStandardMaterial({ color: w.stitch, roughness: .7 })), n * stitches.length);
  const d = new THREE.Object3D();
  let k = 0;
  for (const [off, y] of stitches) {
    let j = 0;
    for (let i = 0; i < n; i++) {
      const s = i / n * o.length_;
      while (j < o.length - 1 && o[j + 1].s < s) j++;
      const p = o[j], q = o[(j + 1) % o.length], seg = (j === o.length - 1 ? o.length_ : q.s) - p.s, f = (s - p.s) / seg;
      const x = p.x + (q.x - p.x) * f, z = p.z + (q.z - p.z) * f;
      d.position.set(x + p.nx * off, y + .0004, z + p.nz * off);
      d.rotation.set(0, Math.atan2(-(q.z - p.z), q.x - p.x), 0);
      d.updateMatrix(); st.setMatrixAt(k++, d.matrix);
    }
  }
  st.receiveShadow = true; g.add(st);

  // pedestals
  const prof = w.id === 'nightclub'
    ? [[0, 0], [.3, 0], [.31, .02], [.07, .07], [.055, .6], [.2, .66], [0, .66]]
    : [[0, 0], [.27, 0], [.28, .035], [.24, .05], [.12, .09], [.09, .22], [.115, .42], [.09, .58], [.16, .66], [0, .66]];
  const pg = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(...p)), 40);
  const L = Math.max(a, b) * .52;
  for (const s of [-1, 1]) {
    const m = add(pg, w.id === 'riviera' ? M.stone : w.id === 'saloon' ? M.iron : w.id === 'nightclub' ? M.metal : M.apron); m.position.set(portrait ? 0 : s * L, -.76, portrait ? s * L : 0);
    const r = add(new THREE.TorusGeometry(.275, .008, 8, 48).rotateX(Math.PI / 2), M.trim, false); r.position.set(m.position.x, -.73, m.position.z);
  }
  g.userData = { o, a, b, outer };
  return bake(g);
}

// chairs ring the far and side seats
export function buildChairs(w, M, spots) {
  const g = new THREE.Group();
  const ext = (shape, depth, bevel) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 16 });
  const back = new THREE.Shape();
  if (w.id === 'riviera') { back.moveTo(-.22, 0); back.lineTo(.22, 0); back.lineTo(.22, .2); back.absarc(0, .2, .22, 0, Math.PI, false); back.lineTo(-.22, 0); }
  else if (w.id === 'nightclub') { back.moveTo(-.2, 0); back.lineTo(.2, 0); back.bezierCurveTo(.3, .15, .3, .5, .16, .54); back.quadraticCurveTo(0, .58, -.16, .54); back.bezierCurveTo(-.3, .5, -.3, .15, -.2, 0); }
  else { back.copy(roundedShape(.48, .62, .13)); back.curves.forEach(c => ['v0', 'v1', 'v2'].forEach(k => c[k] && (c[k] = c[k].clone().add(new THREE.Vector2(0, .31))))); }
  const bg = ext(back, .055, .03).scale(1, .78, 1), sg = ext(roundedShape(.5, .46, .1), .06, .025).rotateX(-Math.PI / 2);
  const leg = new THREE.CylinderGeometry(.022, .014, .42, 10);
  const pts = back.getPoints(48).map(p => new THREE.Vector3(p.x * 1.1, p.y * .81 - .003, .028));
  const rim = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 90, w.id === 'nightclub' ? .008 : .012, 6, true);
  for (const s of spots) {
    const c = new THREE.Group();
    const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = m.receiveShadow = true; c.add(m); };
    if (w.id === 'saloon') {          // ladder-back chair with turned posts
      add(sg, M.wood, 0, -.37, 0);
      for (const x of [-.21, .21]) { add(new THREE.CylinderGeometry(.022, .026, .62, 12), M.wood, x, -.1, .24, .1); add(new THREE.SphereGeometry(.031, 14, 10), M.wood, x, .22, .272); }
      for (const [y, h] of [[-.14, .06], [-.01, .06], [.13, .1]]) add(new THREE.BoxGeometry(.42, h, .02), M.wood, 0, y, .24 + (y + .1) * .1, .1);
    } else {
      add(sg, M.chair, 0, -.36, 0);
      add(bg, M.chair, 0, -.28, .22, .14);
      add(rim, w.id === 'riviera' ? M.wood : M.trim, 0, -.28, .248, .14);
    }
    for (const [x, z] of [[-.2, -.18], [.2, -.18], [-.2, .2], [.2, .2]]) add(leg, w.id === 'nightclub' ? M.metal : M.wood, x, -.55, z);
    c.position.set(s.x, 0, s.z); c.rotation.y = s.yaw;
    g.add(c);
  }
  return bake(g);
}
