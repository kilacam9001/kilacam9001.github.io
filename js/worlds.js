// The rooms: palette, lighting, environment map and surroundings.
import * as THREE from 'three';
import * as T from './tex.js';
import { fx, FX } from './fx.js';
import { roundedShape } from './geo.js';
import { V, std, basic, FLOOR, envScene, dome, points, mesh, disc, glowSprite } from './kit3d.js';
import { saloon } from './saloon.js';
import { nightclub } from './nightclub.js';

// ---------------------------------------------------------------- skyline
function city(seed, warm) {
  return T.canvas(2048, 512, (g, w, h) => {
    const r = T.rng(seed);
    for (let x = 0; x < w;) {
      const bw = 40 + r() * 110, bh = h * (.2 + r() ** 1.6 * .72);
      const q = g.createLinearGradient(0, h - bh, 0, h);
      q.addColorStop(0, '#0d1424'); q.addColorStop(1, '#1b2038');
      g.fillStyle = q; g.fillRect(x, h - bh, bw, bh);
      const lit = .12 + r() * .3, tint = r() < warm ? ['#ffcf82', '#ffe3b0', '#ff9d5c'] : ['#9ed4ff', '#d7ecff', '#6fa8e8'];
      for (let y = h - bh + 8; y < h - 4; y += 12) for (let wx = x + 5; wx < x + bw - 7; wx += 10) if (r() < lit) {
        g.fillStyle = tint[r() * 3 | 0]; g.globalAlpha = .35 + r() * .65; g.fillRect(wx, y, 5, 6); g.globalAlpha = 1;
      }
      if (r() < .3) { g.fillStyle = '#ff4a4a'; g.fillRect(x + bw / 2, h - bh - 5, 4, 4); }
      x += bw + r() * 14;
    }
  });
}

function skyline(g, M, key) {
  const sky = dome(40, '#04060f', '#3a2b4f', '#0a0a14'); g.add(sky);
  [[11, .65, -3.4, 6.4, 2.2, 3], [17, .4, -4.5, 10, 1.4, 4], [27, .5, -6, 15, .9, 2]].forEach(([rad, warm, base, ht, power, rep], i) => {
    const t = T.tex(city(40 + i, warm), { repeat: [rep, 1] });
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, ht, 64, 1, true), basic({ map: t, color: new THREE.Color().setScalar(power), side: THREE.BackSide, transparent: true, alphaTest: .4 }));
    m.position.y = base + ht / 2 - (i === 0 ? 0 : .2); g.add(m);
  });
  const ring = (rmin, rmax, y0, y1) => r => { const a = r() * Math.PI * 2, d = rmin + r() * (rmax - rmin); return [Math.cos(a) * d, y0 + r() * (y1 - y0), Math.sin(a) * d]; };
  g.add(points(520, ring(8, 10.5, -2.4, .5), [.04, .26], ['#ffbe6b', '#ff8a5c', '#ffd9a0', '#7fc4ff', '#ff5d7a', '#b9e6ff'], 1.5, .7));

  // floor, rug, window frames
  const floorT = T.tex(T.walnut(19, '#170d0a', '#3d251a'), { repeat: [5, 20] });
  g.add(disc(6.6, fx(std({ map: floorT, roughness: .16, metalness: .1, envMapIntensity: .8 }))));
  const rug = disc(2.5, fx(std({ color: '#2a141c', roughness: 1, normalMap: T.tex(T.feltFibre(), { srgb: false, repeat: [20, 20] }), envMapIntensity: .2 }))); rug.position.y += .004; g.add(rug);
  mesh(g, new THREE.TorusGeometry(2.3, .006, 6, 96).rotateX(Math.PI / 2), M.metal, 0, FLOOR + .008);
  const frame = std({ color: '#0b090a', metalness: .8, roughness: .35 });
  const post = new THREE.BoxGeometry(.07, 4.4, .12);
  for (let i = 0; i < 24; i++) {
    const a = (i + .5) / 24 * Math.PI * 2;
    mesh(g, post, frame, Math.sin(a) * 6.4, FLOOR + 2.2, Math.cos(a) * 6.4).rotation.y = a;
    mesh(g, new THREE.BoxGeometry(.012, 4.4, .015), M.metal, Math.sin(a) * 6.31, FLOOR + 2.2, Math.cos(a) * 6.31).rotation.y = a;
  }
  mesh(g, new THREE.TorusGeometry(6.4, .05, 8, 96).rotateX(Math.PI / 2), frame, 0, FLOOR + .04);
  mesh(g, new THREE.TorusGeometry(6.4, .02, 8, 96).rotateX(Math.PI / 2), M.metal, 0, FLOOR + .42);

  // rain on the glass
  const rain = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, uniforms: { t: FX.uT },
    vertexShader: 'varying vec2 v; void main(){v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 v; uniform float t;
      float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5453);}
      void main(){
        vec2 p=v*vec2(900.,110.);
        float col=floor(p.x), r=h(vec2(col,1.));
        float y=p.y*.16+t*(.25+r*.8)+r*13.;
        float cell=floor(y), f=fract(y);
        float on=step(.72,h(vec2(col,cell)));
        float x=abs(fract(p.x)-.5);
        float streak=on*smoothstep(.34,0.,x)*smoothstep(.0,.08,f)*smoothstep(.75,.08,f);
        float head=on*smoothstep(.5,.1,length(vec2(x,(f-.09)*9.)));
        vec2 q=v*vec2(520.,70.), id=floor(q);
        float bead=step(.93,h(id))*smoothstep(.45,.15,length((fract(q)-.5)*vec2(1.,1.2)));
        float a=streak*.11+head*.5+bead*.16;
        gl_FragColor=vec4(vec3(.55,.68,.95)*a,1.);
      }`,
  });
  mesh(g, new THREE.CylinderGeometry(6.45, 6.45, 4.4, 96, 1, true), rain, 0, FLOOR + 2.2);

  // lamps, sofa, low tables
  for (const [x, z] of [[-2.6, -3.4], [3.1, -2.5], [-3.6, 1.8]]) {
    mesh(g, new THREE.CylinderGeometry(.012, .012, 1.35, 8), M.metal, x, FLOOR + .68, z);
    mesh(g, new THREE.CylinderGeometry(.11, .17, .24, 32, 1, true), std({ color: '#d9b17a', emissive: '#ffad5a', emissiveIntensity: 1.1, side: THREE.DoubleSide }), x, FLOOR + 1.42, z);
    const s = glowSprite('#ffb261', 1.1, .35); s.position.set(x, FLOOR + 1.4, z); g.add(s);
    const c = glowSprite('#ff9d45', 1.6, .2); c.material.rotation = 0; c.position.set(x, FLOOR + .05, z); g.add(c);
  }
  const sofa = new THREE.ExtrudeGeometry(roundedShape(1.7, .55, .2), { depth: .28, bevelEnabled: true, bevelSize: .06, bevelThickness: .06, bevelSegments: 4 });
  mesh(g, sofa, M.chair, 3.9, FLOOR + .28, -2.9).rotation.y = -.95;
  // a long back bar along the glass: onyx top, lit shelf, bottles
  const bar = new THREE.Group(); bar.position.set(0, FLOOR, -4.7);
  const wood = std({ color: '#160b08', roughness: .25, metalness: .2 });
  mesh(bar, new THREE.BoxGeometry(4.2, .66, .5), wood, 0, .33, 0);
  mesh(bar, new THREE.BoxGeometry(4.3, .04, .56), M.metal, 0, .68, 0);
  mesh(bar, new THREE.BoxGeometry(4.1, .035, .02), basic({ color: new THREE.Color('#ff9a45').multiplyScalar(2.2) }), 0, .62, .262);
  for (let i = -10; i <= 10; i++) mesh(bar, new THREE.BoxGeometry(.012, .54, .012), M.metal, i * .2, .31, .256);
  const br = T.rng(52);
  const bottle = new THREE.LatheGeometry([[0, 0], [.045, 0], [.047, .17], [.018, .22], [.015, .3], [0, .3]].map(v => new THREE.Vector2(...v)), 16);
  const tints = ['#ffb04a', '#8fd0ff', '#ff6a5a', '#e8e0c0'].map(c => std({ color: '#1a1008', emissive: c, emissiveIntensity: .2, roughness: .06, metalness: .6 }));
  for (let x = -1.95; x < 2; x += .11 + br() * .12) mesh(bar, bottle, tints[br() * 4 | 0], x, .7, br() * .2 - .1).scale.setScalar(.75 + br() * .5);
  for (const x of [-1.5, 0, 1.5]) { const s = glowSprite('#ff9d50', 1.5, .2); s.position.set(x, .75, .1); bar.add(s); }
  g.add(bar);
  return { update() {} };
}

// ---------------------------------------------------------------- riviera
function frondTexture() {
  return T.canvas(128, 512, (c, w, h) => {
    c.strokeStyle = '#5d7a2a'; c.lineWidth = 5; c.beginPath(); c.moveTo(w / 2, h); c.lineTo(w / 2, 10); c.stroke();
    const r = T.rng(8);
    for (let y = h - 30; y > 20; y -= 13) for (const s of [-1, 1]) {
      const len = (w / 2 - 2) * Math.min(1, (y + 40) / h * 1.6) * (.8 + r() * .2);
      c.fillStyle = r() < .5 ? '#3f6a26' : '#56842f';
      c.beginPath(); c.moveTo(w / 2, y);
      c.quadraticCurveTo(w / 2 + s * len * .6, y - 30, w / 2 + s * len, y - 58 - r() * 18);
      c.quadraticCurveTo(w / 2 + s * len * .45, y - 14, w / 2, y + 9); c.fill();
    }
  });
}
function palm(g, x, z, scale, mats, seed) {
  const r = T.rng(seed), p = new THREE.Group();
  mesh(p, new THREE.LatheGeometry([[0, 0], [.14, 0], [.2, .1], [.23, .36], [.25, .4], [.22, .42], [0, .4]].map(v => new THREE.Vector2(...v)), 32), mats.pot, 0, 0, 0, true);
  mesh(p, new THREE.CylinderGeometry(.025, .045, .7, 8), mats.trunk, 0, .72, 0, true);
  for (let i = 0; i < 11; i++) {
    const geo = new THREE.PlaneGeometry(.3, .95, 1, 12);
    geo.translate(0, .475, 0);
    const a = geo.attributes.position;
    const droop = .65 + r() * .55;
    for (let k = 0; k < a.count; k++) {
      const t = a.getY(k) / .95, ang = t * droop * 1.7;
      a.setXYZ(k, a.getX(k), Math.sin(ang) / (droop * 1.7) * .95, (1 - Math.cos(ang)) / (droop * 1.7) * .95 + Math.abs(a.getX(k)) * .2);
    }
    geo.computeVertexNormals();
    const m = mesh(p, geo, mats.leaf, 0, 1.05, 0);
    m.rotation.order = 'YXZ'; m.rotation.set(.15 + r() * .5, i / 11 * Math.PI * 2 + r() * .4, 0);
  }
  p.position.set(x, FLOOR, z); p.scale.setScalar(scale); g.add(p);
}
function cookie() {
  return T.tex(T.canvas(1024, 1024, (c, w) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, w, w);
    const r = T.rng(12);
    const frond = (x, y, ang, len) => {
      c.save(); c.translate(x, y); c.rotate(ang);
      for (let pass = 0; pass < 4; pass++) {      // layered alpha gives a soft edge
        c.fillStyle = 'rgba(20,24,40,.3)';
        for (let d = 20; d < len; d += 30) for (const s of [-1, 1]) {
          const bend = d * d / len * .25, L = 150 * Math.sin(Math.PI * (d / len * .85 + .1)), k = 1 - pass * .13;
          c.beginPath(); c.moveTo(d, bend);
          c.quadraticCurveTo(d + L * .4, bend + s * L * .5 * k + 14, d + L * .75, bend + s * L * .8);
          c.quadraticCurveTo(d + L * .3, bend + s * L * .3, d + 22 * k, bend);
          c.fill();
        }
      }
      c.restore();
    };
    frond(-20, 120, .45, 700); frond(1040, 60, 2.45, 620); frond(-30, 560, -.05, 480); frond(820, 1040, -2.05, 520); frond(300, -30, 1.25, 430);
  }));
}
function riviera(g, M, key) {
  g.add(dome(40, '#3f8ec9', '#ffd9a6', '#6d8f9a', 'vec3 s=normalize(vec3(-.55,.12,-.8)); float d=max(0.,dot(p,s)); col+=vec3(2.6,1.7,.8)*pow(d,900.)+vec3(.55,.3,.1)*pow(d,12.);'));
  // sea with sun glitter
  const sea = new THREE.ShaderMaterial({
    uniforms: { t: FX.uT },
    vertexShader: 'varying vec3 w; void main(){w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
    fragmentShader: `varying vec3 w; uniform float t;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      void main(){
        float d=length(w.xz);
        vec3 col=mix(vec3(.01,.19,.25),vec3(.2,.5,.55),smoothstep(7.,30.,d));
        col+=(n(w.xz*vec2(.8,2.4)+t*.3)-.5)*.09;
        vec2 s=normalize(vec2(-.55,-.8));
        float path=pow(max(0.,dot(normalize(w.xz),s)),18.);
        float g=step(.74,n(w.xz*5.+vec2(t*1.3,-t*.8))*n(w.xz*2.3-t*.6)*1.7);
        col+=vec3(2.6,1.7,.8)*g*path+vec3(.35,.2,.07)*path;
        col=mix(col,vec3(.95,.68,.42),smoothstep(22.,39.,d));
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const s = new THREE.Mesh(new THREE.RingGeometry(5.6, 40, 96).rotateX(-Math.PI / 2), sea); s.position.y = -2.6; g.add(s);
  // headland and a sailboat or two
  const hill = basic({ color: '#6f6f6a' });
  [[-19, -24, 8, 1.3], [-12, -29, 6, .9], [24, -18, 9, 1.6]].forEach(([x, z, r, ht]) => mesh(g, new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), hill, x, -2.6, z).scale.set(r, ht, r * .5));
  [[5, -14], [-3, -19], [11, -16]].forEach(([x, z]) => {
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(.6, 0); sh.quadraticCurveTo(.25, .5, 0, 1.3);
    mesh(g, new THREE.ShapeGeometry(sh), basic({ color: '#f6ead2', side: THREE.DoubleSide }), x, -2.5, z);
    mesh(g, new THREE.BoxGeometry(1, .14, .2), basic({ color: '#55332a' }), x + .2, -2.55, z);
  });
  // bleached oak planks
  const floorT = T.tex(T.canvas(1024, 1024, (c, W) => {
    const r = T.rng(33);
    for (let row = 0; row < 16; row++) for (let x = -r() * 300; x < W;) {
      const len = 260 + r() * 340, l = 46 + r() * 17 | 0;
      c.fillStyle = `hsl(33,38%,${l}%)`; c.fillRect(x, row * 64, len - 3, 61);
      for (let i = 0; i < 14; i++) { c.fillStyle = `rgba(95,60,30,${.06 + r() * .14})`; c.fillRect(x + r() * len * .5, row * 64 + r() * 60, len * (.2 + r() * .5), 1 + r() * 2); }
      x += len;
    }
  }), { repeat: [3, 3] });
  g.add(disc(5.7, fx(std({ map: floorT, roughness: .38, envMapIntensity: .45 }))));
  const rug = disc(2.2, fx(std({ color: '#8e2f1f', roughness: 1, normalMap: T.tex(T.feltFibre(), { srgb: false, repeat: [20, 20] }) }))); rug.position.y += .004; g.add(rug);
  for (const [r, c] of [[2.05, '#e2c794'], [1.93, '#0a4f58'], [1.5, '#c9862f']]) mesh(g, new THREE.RingGeometry(r - .06, r, 96).rotateX(-Math.PI / 2), std({ color: c, roughness: 1 }), 0, FLOOR + .008);
  // brass fan on a travertine plinth
  const stone = std({ map: T.tex(T.travertine(21), { repeat: [1, 1] }), roughness: .5 });
  const fan = new THREE.Group(); fan.position.set(-1.5, FLOOR, -3.5); fan.rotation.y = .4;
  mesh(fan, new THREE.CylinderGeometry(.19, .23, .85, 40), stone, 0, .43, 0, true);
  mesh(fan, new THREE.CylinderGeometry(.11, .14, .05, 32), M.metal, 0, .88, 0);
  mesh(fan, new THREE.CylinderGeometry(.018, .018, .24, 12), M.metal, 0, 1.0, 0);
  for (const rr of [.25, .19, .12]) mesh(fan, new THREE.TorusGeometry(rr, .006, 6, 56), M.metal, 0, 1.27, .03);
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; mesh(fan, new THREE.BoxGeometry(.25, .005, .005), M.metal, Math.cos(a) * .125, 1.27 + Math.sin(a) * .125, .04).rotation.z = a; }
  const blades = new THREE.Group(); blades.position.set(0, 1.27, 0);
  for (let i = 0; i < 4; i++) { const h = new THREE.Group(); h.rotation.z = i * Math.PI / 2; const b = mesh(h, new THREE.CircleGeometry(.09, 24), M.metal, .11, 0, 0); b.scale.set(1.15, .65, 1); b.rotation.x = .35; blades.add(h); }
  fan.add(blades); g.add(fan);
  // arcade
  const plaster = std({ map: T.tex(T.travertine(14, '#eadbbd'), { repeat: [.6, .6] }), roughness: .85 });
  const N = 12, R = 5.4, W = 2 * R * Math.tan(Math.PI / N) + .04;
  const wall = new THREE.Shape();
  const hw = W / 2, aw = W / 2 - .26;
  wall.moveTo(-hw, 0); wall.lineTo(-aw, 0); wall.lineTo(-aw, 1.75); wall.absarc(0, 1.75, aw, Math.PI, 0, true); wall.lineTo(aw, 0); wall.lineTo(hw, 0); wall.lineTo(hw, 3.6); wall.lineTo(-hw, 3.6);
  const wg = new THREE.ExtrudeGeometry(wall, { depth: .3, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 2, curveSegments: 32 }).translate(0, 0, -.15);
  const arch = new THREE.TorusGeometry(aw + .05, .035, 8, 40, Math.PI);
  const rail = new THREE.LatheGeometry([[0, 0], [.045, 0], [.03, .06], [.065, .2], [.025, .42], [.045, .5], [0, .5]].map(v => new THREE.Vector2(...v)), 12);
  for (let i = 0; i < N; i++) {
    const a = i / N * Math.PI * 2 + Math.PI / N * 0;
    const bay = new THREE.Group(); bay.position.set(Math.sin(a) * R, FLOOR, Math.cos(a) * R); bay.rotation.y = a + Math.PI;
    mesh(bay, wg, plaster);
    mesh(bay, arch, plaster, 0, 1.75, .17);
    for (let x = -aw + .15; x < aw; x += .22) mesh(bay, rail, plaster, x, 0, 0);
    mesh(bay, new THREE.BoxGeometry(aw * 2, .09, .2), plaster, 0, .55, 0);
    g.add(bay);
  }
  // sheer linen drawn back against each pier
  const linen = std({ color: '#f4e8d0', roughness: .9, side: THREE.DoubleSide, transparent: true, opacity: .93, emissive: '#4a3418', emissiveIntensity: .35 });
  const drape = new THREE.PlaneGeometry(.55, 3.0, 48, 30);
  const dp = drape.attributes.position;
  for (let i = 0; i < dp.count; i++) {
    const u = dp.getX(i) / .55 + .5, y = dp.getY(i), tie = 1 - .55 * Math.exp(-((y + .35) ** 2) * 3.5);
    dp.setXYZ(i, (u - .5) * .55 * tie, y, Math.sin(u * 34) * .045 * (.5 + tie * .5));
  }
  drape.computeVertexNormals();
  for (let i = 0; i < N; i++) {
    const a = (i + .5) / N * Math.PI * 2, r = R - .25;
    const c = mesh(g, drape, linen, Math.sin(a) * r, FLOOR + 1.52, Math.cos(a) * r); c.rotation.y = a + Math.PI;
    mesh(g, new THREE.TorusGeometry(.14, .012, 8, 32).rotateX(Math.PI / 2), M.metal, c.position.x, FLOOR + 1.17, c.position.z);
  }
  const mats = {
    pot: std({ color: '#b5603c', roughness: .75 }), trunk: std({ color: '#7a5a36', roughness: 1 }),
    leaf: std({ map: T.tex(frondTexture()), alphaTest: .5, side: THREE.DoubleSide, roughness: .6, emissive: '#1d2a08' }),
  };
  [[-1.75, -3.1, 1.25], [1.85, -3.4, 1.45], [3.9, -.6, 1.1], [-4.1, .6, 1.2], [-2.6, 3.6, 1]].forEach(([x, z, sc], i) => palm(g, x, z, sc, mats, 60 + i));
  // olive tree
  const or = T.rng(17), leafG = new THREE.CircleGeometry(.028, 8).scale(1.9, .5, 1);
  const olive = std({ color: '#ffffff', roughness: .55, side: THREE.DoubleSide, emissive: '#1c240c' });
  const tree = new THREE.InstancedMesh(leafG, olive, 1500), o = new THREE.Object3D(), tint = new THREE.Color();
  for (let i = 0; i < 1500; i++) {
    const a = or() * 6.28, b = Math.acos(2 * or() - 1), rr = .32 + or() * .2;
    o.position.set(1.25 + Math.sin(b) * Math.cos(a) * rr, FLOOR + 1.05 + Math.cos(b) * rr * 1.1, -3.7 + Math.sin(b) * Math.sin(a) * rr);
    o.rotation.set(or() * 6, or() * 6, or() * 6); o.updateMatrix(); tree.setMatrixAt(i, o.matrix);
    tree.setColorAt(i, tint.setHSL(.2 + or() * .09, .28 + or() * .2, .14 + or() ** 2 * .34));
  }
  g.add(tree);
  mesh(g, new THREE.CylinderGeometry(.02, .04, .8, 8), mats.trunk, 1.25, FLOOR + .6, -3.7);
  mesh(g, new THREE.LatheGeometry([[0, 0], [.2, 0], [.3, .2], [.27, .42], [.3, .45], [0, .45]].map(v => new THREE.Vector2(...v)), 32), mats.pot, 1.25, FLOOR, -3.7, true);
  key.map = cookie();
  const base = key.target.position.clone();
  return { liveShadow: true, update(t) { blades.rotation.z = t * 9; key.target.position.set(base.x + Math.sin(t * .7) * .025, base.y, base.z + Math.sin(t * 1.1) * .018); } };
}

export const WORLDS = {
  skyline: {
    id: 'skyline', shape: 'stadium', size: [.54, 1.08], felt: '#250a2c', feltSheen: '#230c2a', line: 'rgba(214,170,98,.6)', pool: .3, falloff: .72, font: '"Josefin Sans"', card: ['#cac7c2', .075], drink: '#7a2a08', coaster: '#8a6a3a', dof: 1, contrast: 1.06, motto: 'after dark',
    leather: '#34070d', chair: '#2a070d', leatherSheen: '#b0483c', stitch: '#c99a62', metal: '#d9a85a',
    exposure: 1.05, bloom: .42, thr: 2.3, lift: [.004, .004, .012], sat: 1.12,
    env: () => envScene('#0b0a12', [['#ffc787', 9, [0, 3, 0], 1.6, 2.6], ['#3a6fc0', 1.6, [-6, 1, -3], 3, 3], ['#2b4f9a', 1.4, [6, 1.2, -2], 2, 3], ['#ff9a5a', 2.5, [3, .4, -6], 2, .5], ['#8fb4ff', 1.2, [0, 1, 6], 6, 1], ['#ffb266', 3, [-4, .6, 4], .5, 1.5]]),
    lights: { key: ['#ffbd78', 22, [.05, 2.15, .12], .5, 1], hemi: ['#4a66a8', '#1a0c08', .32], rim: ['#5f8fe8', 1.5, [-2.5, 1.2, -3]] },
    build: skyline,
  },
  riviera: {
    id: 'riviera', shape: 'ellipse', size: [.58, 1.11], felt: '#02505c', feltSheen: '#0e6a70', line: 'rgba(250,224,170,.72)', pool: .05, falloff: .3, font: 'Marcellus', card: ['#d2cfc8', .06], drink: '#b32f16', coaster: '#d9c7a2', dof: .9, contrast: 1.24, motto: 'golden hour',
    leather: '#8a4418', chair: '#9a5224', leatherSheen: '#e0a070', stitch: '#f0d9b0', metal: '#e0b060',
    exposure: .92, bloom: .12, thr: 2.2, lift: [0, 0, 0], sat: 1.28,
    env: () => envScene('#b89c7c', [['#ffd59a', 7, [-5, 2, -3], 2, 3], ['#8cc7ee', 2.2, [0, 6, 0], 8, 8], ['#fff0d4', 1.5, [5, 1, 2], 4, 3], ['#7db9d8', 1.8, [0, 1.5, -6], 7, 2], ['#a8815a', .5, [0, -4, 0], 10, 10]]),
    lights: { key: ['#ffbc68', 240, [-3.9, 2.7, -1.7], .36, .45], hemi: ['#a8d0ff', '#8a5a30', .5], rim: ['#ffb070', .9, [3, .8, -2]] },
    build: riviera,
  },
  saloon,
  nightclub,
};
