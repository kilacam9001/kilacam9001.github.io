// A VIP table on the mezzanine of a big night club: dance floor below, LED wall, lasers, mirror ball.
import * as THREE from 'three';
import * as T from './tex.js';
import { fx, FX } from './fx.js';
import { std, basic, FLOOR, envScene, dome, mesh, disc, glowSprite, bake } from './kit3d.js';

const PIT = -2.7;
const HUES = ['#ff1a8c', '#1e5cff', '#ffb233', '#8a2cff'];
const lathe = (pts, n = 28) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n);
const OUT = `#include <tonemapping_fragment>
      #include <colorspace_fragment>`;
const glsl = (vertexShader, fragmentShader, extra = {}) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { t: FX.uT, ...extra.uniforms }, ...extra.params });
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
const VUV = 'varying vec2 v; void main(){v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const M4 = new THREE.Matrix4();

function ledWall(g) {
  const m = glsl(VUV, `varying vec2 v; uniform float t;
    void main(){
      vec2 grid=vec2(420.,62.), id=floor(v*grid), q=fract(v*grid)-.5;
      vec2 p=(id+.5)/grid*vec2(22.,3.4);
      float a=sin(p.x*.9+t*.55+sin(p.y*1.6-t*.4)*1.6), b=sin(p.x*.45-t*.35+p.y*2.1+sin(p.x*.3+t*.2)*2.);
      vec3 c=vec3(1.,.02,.42)*pow(max(a,0.),2.)+vec3(.02,.16,1.)*pow(max(b,0.),2.)+vec3(1.,.5,.05)*pow(max(-a*b,0.),3.)*.9+vec3(.04,.01,.12);
      c*=.35+.65*smoothstep(.0,.25,v.y)*smoothstep(1.,.55,v.y);
      c*=smoothstep(.5,.22,length(q))*.95+.08;
      c*=.55+.45*smoothstep(.02,.05,abs(fract(v.x*30.)-.5));
      gl_FragColor=vec4(c*.3,1.);
      ${OUT}
    }`, { params: { side: THREE.BackSide } });
  mesh(g, new THREE.CylinderGeometry(10.5, 10.5, 4.4, 128, 1, true), m, 0, PIT + 2.2, 0).renderOrder = 1;
}

// Dancers are painted cut-outs: drawn once on a canvas, softened, lit only along their upper edges,
// and stood in three overlapping rows below the balcony.
const POSES = 12, CW = 256, CH = 512;

function drawDancer(c, r, pose) {
  const her = pose % 2 === 1, cx = CW / 2 + (r() - .5) * 14, lean = (r() - .5) * 26;
  const top = 118, hy = top + 30;                       // crown and centre of the head
  const hx = cx + lean, sy = top + 74, wy = sy + 104, ky = wy + 112;
  const sw = her ? 40 : 52, ww = her ? 24 : 34, hw = her ? 42 : 37;
  const blob = (x, y, rx, ry, a = 0) => { c.beginPath(); c.ellipse(x, y, rx, ry, a, 0, 7); c.fill(); };
  const limb = (a, b, wa, wb) => {                      // tapered, round-ended
    const d = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2, u = Math.cos(d), v = Math.sin(d);
    c.beginPath(); c.moveTo(a[0] + u * wa, a[1] + v * wa); c.lineTo(b[0] + u * wb, b[1] + v * wb);
    c.lineTo(b[0] - u * wb, b[1] - v * wb); c.lineTo(a[0] - u * wa, a[1] - v * wa); c.fill();
    blob(a[0], a[1], wa, wa); blob(b[0], b[1], wb, wb);
  };
  // torso: trapezius slope, shoulders, waist, hips
  const nx = cx + lean * .8;
  c.beginPath();
  c.moveTo(nx - 10, sy - 22);
  c.quadraticCurveTo(nx - 14, sy - 6, nx - sw + 8, sy - 2);
  c.quadraticCurveTo(nx - sw - 4, sy + 6, nx - sw + 4, sy + 30);
  c.bezierCurveTo(nx - sw + 12, sy + 62, cx - ww, wy - 26, cx - ww, wy);
  c.quadraticCurveTo(cx - hw - 3, wy + 24, cx - hw, wy + 52);
  c.lineTo(cx + hw, wy + 52);
  c.quadraticCurveTo(cx + hw + 3, wy + 24, cx + ww, wy);
  c.bezierCurveTo(cx + ww, wy - 26, nx + sw - 12, sy + 62, nx + sw - 4, sy + 30);
  c.quadraticCurveTo(nx + sw + 4, sy + 6, nx + sw - 8, sy - 2);
  c.quadraticCurveTo(nx + 14, sy - 6, nx + 10, sy - 22);
  c.fill();
  if (her && r() < .6) { c.beginPath(); c.moveTo(cx - ww, wy); c.lineTo(cx - hw - 14, wy + 96); c.quadraticCurveTo(cx, wy + 108, cx + hw + 14, wy + 96); c.lineTo(cx + ww, wy); c.fill(); }
  for (const side of [-1, 1]) {
    const k = [cx + side * (hw * .52 + r() * 8), ky];
    limb([cx + side * hw * .46, wy + 40], k, hw * .46, 13);
    limb(k, [k[0] + side * r() * 8, CH + 10], 13, 8);
  }
  limb([hx - lean * .1, hy + 16], [nx, sy - 4], 11, 13);   // neck
  // arms
  const arm = (side, kind) => {
    const s0 = [nx + side * (sw - 9), sy + 10];
    const j = () => (r() - .5) * 16;
    const [e, h] = kind === 'up' ? [[s0[0] + side * (26 + j()), sy - 36 + j()], [s0[0] + side * (16 + j() * 2), sy - 110 + j()]]
      : kind === 'pump' ? [[s0[0] + side * (36 + j()), sy + 30 + j()], [s0[0] + side * (34 + j()), sy - 38 + j()]]
      : kind === 'drink' ? [[s0[0] + side * 12, sy + 66], [s0[0] - side * 16, sy + 34]]
      : [[s0[0] + side * (14 + j()), sy + 70], [s0[0] + side * (10 + j()), sy + 134]];
    limb(s0, e, her ? 10.5 : 14, her ? 7 : 9.5);
    limb(e, h, her ? 7 : 9.5, her ? 4.5 : 6);
    const d = Math.atan2(h[1] - e[1], h[0] - e[0]);
    blob(h[0] + Math.cos(d) * 7, h[1] + Math.sin(d) * 7, 9, 5, d);
    limb(h, [h[0] + Math.cos(d - side * .9) * 12, h[1] + Math.sin(d - side * .9) * 12], 3, 2);
    if (kind === 'up' && r() < .6) for (let f = -1; f <= 1; f++) limb([h[0] + Math.cos(d) * 12, h[1] + Math.sin(d) * 12], [h[0] + Math.cos(d + f * .3) * 25, h[1] + Math.sin(d + f * .3) * 25], 2.6, 1.8);
    if (kind === 'drink') { c.fillRect(h[0] - 5, h[1] - 24, 10, 16); c.fillRect(h[0] - 1.5, h[1] - 10, 3, 12); }
  };
  const moves = [['up', 'up'], ['up', 'down'], ['pump', 'down'], ['down', 'down'], ['drink', 'down'], ['pump', 'pump'], ['down', 'up'], ['down', 'drink'], ['down', 'down'], ['up', 'pump'], ['down', 'pump'], ['up', 'down']][pose];
  arm(-1, moves[0]); arm(1, moves[1]);
  // head, jaw and hair
  blob(hx, hy - 3, 22, 25); blob(hx, hy + 9, 16, 19);
  blob(hx - 22, hy + 3, 3.5, 7); blob(hx + 22, hy + 3, 3.5, 7);
  const style = her ? [0, 1, 2, 3, 0, 4][pose >> 1] : [5, 6, 5, 4, 6, 5][pose >> 1];
  if (style === 0) { c.beginPath(); c.moveTo(hx - 24, hy - 4); c.bezierCurveTo(hx - 30, hy - 40, hx + 30, hy - 40, hx + 24, hy - 4); c.bezierCurveTo(hx + 30, hy + 34, hx + 48, hy + 58, hx + 34, hy + 84); c.quadraticCurveTo(hx, hy + 70, hx - 36, hy + 86); c.bezierCurveTo(hx - 46, hy + 54, hx - 28, hy + 34, hx - 24, hy - 4); c.fill(); }
  else if (style === 1) { blob(hx, hy - 8, 25, 25); c.beginPath(); c.moveTo(hx + 10, hy - 28); c.bezierCurveTo(hx + 52, hy - 30, hx + 42, hy + 22, hx + 54, hy + 62); c.bezierCurveTo(hx + 30, hy + 40, hx + 32, hy - 4, hx + 16, hy - 6); c.fill(); }
  else if (style === 2) { blob(hx, hy - 8, 25, 24); blob(hx + 4, hy - 36, 14, 13); }
  else if (style === 3) { blob(hx, hy - 8, 26, 26); c.beginPath(); c.moveTo(hx - 27, hy - 8); c.lineTo(hx - 29, hy + 30); c.quadraticCurveTo(hx - 14, hy + 34, hx - 12, hy + 8); c.lineTo(hx + 12, hy + 8); c.quadraticCurveTo(hx + 14, hy + 34, hx + 29, hy + 30); c.lineTo(hx + 27, hy - 8); c.fill(); }
  else if (style === 4) for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283; if (Math.sin(a) < .55) blob(hx + Math.cos(a) * 27, hy - 7 + Math.sin(a) * 27, 9 + r() * 4, 9 + r() * 4); else blob(hx, hy - 16, 26, 20); }
  else if (style === 5) blob(hx, hy - 10, 23.5, 21);
  else { blob(hx + 3, hy - 16, 24, 18, .12); blob(hx - 8, hy - 24, 16, 11, -.3); }
}

// red holds the rim light, alpha the shape. Each row is softer than the one above.
function dancerAtlas(phone) {
  const r = T.rng(808);
  const atlas = T.canvas(CW * POSES / 2, CH * 4, () => {});
  const a = atlas.getContext('2d');
  for (let p = 0; p < POSES; p++) {
    const shape = T.canvas(CW, CH, c => { c.fillStyle = c.strokeStyle = '#000'; drawDancer(c, r, p); });
    const lit = T.canvas(CW, CH, c => {
      c.drawImage(shape, 0, 0);
      c.globalCompositeOperation = 'source-in'; c.fillStyle = '#f00'; c.fillRect(0, 0, CW, CH);
      // cover all but a sliver under each upper edge
      const dark = T.canvas(CW, CH, d => { d.drawImage(shape, 0, 0); });
      c.globalCompositeOperation = 'source-atop';
      c.drawImage(dark, 0, 4);
      c.globalAlpha = .5; c.drawImage(dark, 0, 2);
    });
    // soft focus by averaging shifted copies (canvas filters are missing on some phones)
    for (const [band, radius] of [[0, 2], [1, 4.5]]) {
      const soft = T.canvas(CW, CH, c => {
        const taps = [[0, 0]];
        for (let i = 0; i < 24; i++) { const q = radius * Math.sqrt((i + .5) / 24), t = i * 2.4; taps.push([Math.cos(t) * q, Math.sin(t) * q]); }
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = 1 / taps.length;
        for (const [x, y] of taps) c.drawImage(lit, x, y);
      });
      a.drawImage(soft, (p % (POSES / 2)) * CW, (band * 2 + (p / (POSES / 2) | 0)) * CH);
    }
  }
  // on a phone a dancer is under 300 pixels tall and already out of focus: half size looks the same
  const small = phone && T.canvas(atlas.width / 2, atlas.height / 2, (c, w, h) => { c.imageSmoothingQuality = 'high'; c.drawImage(atlas, 0, 0, w, h); });
  const t = new THREE.CanvasTexture(small || atlas);
  t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4;
  return t;
}

function crowd(g, phone) {
  const r = T.rng(515);
  const list = [];
  // back row first, so nearer dancers paint over farther ones
  for (const [radius, count, band, depth] of [[8.9, 92, 1, 1], [6.8, 70, 1, .55], [4.9, 48, 0, .1]]) {
    const n = phone ? Math.round(count * .85) : count;
    for (let i = 0; i < n; i++) {
      const a = (i + (r() - .5) * .9) / n * Math.PI * 2, d = radius + (r() - .5) * .9, s = .9 + r() * .26;
      list.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, s, pose: r() * POSES | 0, band, depth, phase: r() * 6.28, hue: HUES[(Math.floor((Math.cos(a) * d + 12) / 2.6) + (r() < .25 ? 1 : 0)) % 4] });
    }
  }
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1.12, 2.24).translate(0, 1.12, 0);
  geo.index = quad.index; geo.setAttribute('position', quad.attributes.position); geo.setAttribute('uv', quad.attributes.uv);
  const at = new Float32Array(list.length * 4), look = new Float32Array(list.length * 4), tint = new Float32Array(list.length * 3), col = new THREE.Color();
  list.forEach((p, i) => {
    at.set([p.x, p.z, p.s, p.phase], i * 4);
    look.set([p.pose % (POSES / 2), p.band * 2 + (p.pose / (POSES / 2) | 0), p.depth, r() < .5 ? -1 : 1], i * 4);
    col.set(p.hue).toArray(tint, i * 3);
  });
  geo.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4));
  geo.setAttribute('look', new THREE.InstancedBufferAttribute(look, 4));
  geo.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3));
  geo.instanceCount = list.length;
  const m = glsl(`attribute vec4 at, look; attribute vec3 tint; uniform float t; varying vec2 v; varying vec3 c; varying float depth, up;
    void main(){
      vec2 out_=normalize(at.xy), side=vec2(out_.y,-out_.x);      // each faces the table
      float beat=abs(sin(t*3.14159*.95+at.w*.3));
      vec3 p=vec3(position.x*at.z, position.y*at.z, 0.);
      float sway=sin(t*1.5+at.w)*.05*uv.y;
      vec3 w=vec3(at.x+side.x*(p.x+sway), ${PIT.toFixed(2)}+p.y+beat*.06, at.y+side.y*(p.x+sway));
      float u=look.w>0.?uv.x:1.-uv.x;
      v=vec2((look.x+u)/${(POSES / 2).toFixed(1)}, 1.-(look.y+1.-uv.y)/4.);
      c=tint; depth=look.z; up=uv.y;
      gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
    }`, `uniform sampler2D map; varying vec2 v; varying vec3 c; varying float depth, up;
    void main(){
      vec4 s=texture2D(map,v);
      if(s.a<.01) discard;
      float rim=s.r/max(s.a,.001);
      vec3 body=mix(vec3(.0015,.001,.004), vec3(.01,.004,.026), depth)+c*.003*(1.-up);
      vec3 col=body+c*rim*smoothstep(.45,.8,up)*mix(.16,.07,depth);
      gl_FragColor=vec4(col, s.a*mix(1.,.9,depth));
      ${OUT}
    }`, { uniforms: { map: { value: dancerAtlas(phone) } }, params: { transparent: true, depthWrite: false, side: THREE.DoubleSide } });
  const mesh3 = new THREE.Mesh(geo, m); mesh3.frustumCulled = false; mesh3.renderOrder = -1; g.add(mesh3);
}

// All beams of one kind in a single draw. Each has its own colour; the caller moves them with setMatrixAt.
function beams(g, geo, colors, strength) {
  const m = glsl(`attribute vec3 tint; varying vec2 v; varying vec3 hue; void main(){v=uv; hue=tint; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`, `varying vec2 v; varying vec3 hue; uniform float k;
    void main(){
      float x=abs(v.x-.5)*2.;
      float a=(exp(-x*x*22.)+.22*exp(-x*x*3.))*pow(1.-v.y,1.6)*k;
      gl_FragColor=vec4(hue*a,1.);
      ${OUT}
    }`, { uniforms: { k: { value: strength } }, params: ADD });
  geo.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(colors.flatMap(c => new THREE.Color(c).toArray())), 3));
  const all = new THREE.InstancedMesh(geo, m, colors.length);
  all.instanceMatrix.setUsage(THREE.DynamicDrawUsage); all.frustumCulled = false; g.add(all);
  return all;
}

// champagne sparklers: every spark's path is worked out on the graphics chip
function sparkler(seeds) {
  const geo = new THREE.BufferGeometry(), n = seeds.length;
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(Float32Array.from(seeds.flatMap((s, i) => [s, i])), 2));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .1, 0), .3);
  return new THREE.Points(geo, glsl(`attribute vec2 seed; uniform float t, h;
    void main(){
      float s=seed.x, i=seed.y, u=fract(t*(.9+s*.5)+i*.137), a=i*2.4, sp=.04+s*.09;
      vec4 m=modelViewMatrix*vec4(cos(a)*sp*u, u*(.24+s*.14)-u*u*.2, sin(a)*sp*u, 1.);
      gl_Position=projectionMatrix*m; gl_PointSize=.012*h/projectionMatrix[1][1]/-m.z;
    }`, `uniform vec3 hue; void main(){ gl_FragColor=vec4(hue,1.);
      ${OUT}
    }`, { uniforms: { h: { value: 900 }, hue: { value: new THREE.Color('#ffd58a').multiplyScalar(2.2) } }, params: { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } }));
}

function room(g, M) {
  const phone = Math.min(innerWidth, innerHeight) < 600;
  // the wall, dance floor and sky are drawn after everything that stands in front of them, so hidden parts cost nothing
  const sky = dome(30, '#05020d', '#14062a', '#020106'); sky.renderOrder = 2; g.add(sky);
  ledWall(g);
  // dance floor of lit tiles
  const tiles = glsl(VUV, `varying vec2 v; uniform float t;
    float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
    void main(){
      vec2 p=v*30.-15., id=floor(p*1.4), q=fract(p*1.4)-.5;
      float w=.5+.5*sin(h(id)*6.28+t*.8+id.x*.5);
      vec3 hue=.5+.5*sin(vec3(0.,2.,4.)+id.x*.22+id.y*.17+t*.25);
      vec3 c=hue*vec3(.55,.12,.8)*w*w*smoothstep(.5,.3,max(abs(q.x),abs(q.y)))*.45;
      gl_FragColor=vec4(c+vec3(.004,.002,.012),1.);
      ${OUT}
    }`);
  mesh(g, new THREE.CircleGeometry(10.5, 96).rotateX(-Math.PI / 2), tiles, 0, PIT, 0).renderOrder = 1;
  crowd(g, phone);

  // mezzanine: black mirror floor, glass balustrade with a chrome rail
  g.add(disc(3.15, fx(new THREE.MeshPhysicalMaterial({ color: '#04030a', roughness: .3, metalness: .4, clearcoat: .5, clearcoatRoughness: .2, envMapIntensity: .22 }))));
  mesh(g, new THREE.CylinderGeometry(3.15, 3.0, .5, 96, 1, true), std({ color: '#08060f', roughness: .2, metalness: .7, side: THREE.DoubleSide }), 0, FLOOR - .25, 0);
  mesh(g, new THREE.CylinderGeometry(3.1, 3.1, .48, 96, 1, true), new THREE.MeshPhysicalMaterial({ color: '#b8c4ff', roughness: .05, transparent: true, opacity: .07, envMapIntensity: 2, side: THREE.DoubleSide, depthWrite: false }), 0, FLOOR + .24, 0);
  mesh(g, new THREE.TorusGeometry(3.1, .022, 10, 160).rotateX(Math.PI / 2), M.metal, 0, FLOOR + .5);
  for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; mesh(g, new THREE.CylinderGeometry(.012, .012, .5, 8), M.metal, Math.cos(a) * 3.1, FLOOR + .25, Math.sin(a) * 3.1); }

  // champagne service on low tables, with little fountain sparklers
  const stations = [];
  const bottleG = lathe([[0, 0], [.048, 0], [.05, .18], [.02, .27], [.017, .34], [.02, .345], [0, .35]]);
  const green = new THREE.MeshPhysicalMaterial({ color: '#0d2a18', roughness: .08, metalness: .5, clearcoat: 1 });
  const gold = std({ color: '#e8c068', metalness: 1, roughness: .25 });
  for (const [x, z] of [[-.88, -2.15], [.92, -2.1], [2.75, -.9], [-2.75, -.9]]) {
    const s = new THREE.Group(); s.position.set(x, FLOOR, z); g.add(s);
    if (z < -1.5) { s.userData.x = x; stations.push(s); s.userData.moves = true; }
    mesh(s, lathe([[0, 0], [.17, 0], [.02, .03], [.02, .5], [.24, .52], [.24, .545], [0, .545]], 40), M.metal, 0, 0, 0, true);
    mesh(s, lathe([[0, 0], [.09, 0], [.13, .18], [.14, .19], [.12, .19], [.085, .012], [0, .012]], 40), M.metal, 0, .545, 0);
    for (const d of [-1, 1]) {
      const b = mesh(s, bottleG, green, d * .04, .57, 0); b.rotation.z = -d * .2;
      mesh(s, new THREE.CylinderGeometry(.019, .021, .07, 16), gold, d * .102, .885, 0).rotation.z = -d * .2;
    }
    const p = sparkler(Array.from({ length: 70 }, (_, i) => T.rng(i + 3 + x * 10 | 0)()));
    p.position.y = .95; s.add(p);
    const gl = glowSprite('#ffc46a', .55, .22); gl.position.y = .98; s.add(gl);
    if (s.userData.moves) bake(s);
  }
  // velvet banquettes against the rail, left and right
  const velvet = M.chair;
  for (const a of [.55, Math.PI - .55]) {
    const seat = new THREE.Group(); seat.position.set(Math.cos(a) * 2.65, FLOOR, -Math.sin(a) * 2.65); seat.rotation.y = a - Math.PI / 2; g.add(seat);
    mesh(seat, new THREE.CapsuleGeometry(.19, 1.0, 8, 24).rotateZ(Math.PI / 2), velvet, 0, .2, .1);
    for (let i = -3; i <= 3; i++) mesh(seat, new THREE.CapsuleGeometry(.085, .28, 8, 16), velvet, i * .17, .48, -.08);
  }

  // lighting truss, moving heads and their soft cones
  const truss = std({ color: '#1a1826', metalness: .9, roughness: .3 });
  const heads = [];
  const nh = phone ? 8 : 12;
  for (let i = 0; i < nh; i++) {
    const a = i / nh * Math.PI * 2, x = Math.cos(a) * 7.4, z = Math.sin(a) * 7.4;
    mesh(g, new THREE.BoxGeometry(.08, 4.6, .08), truss, x, PIT + 2.3, z);
    mesh(g, new THREE.SphereGeometry(.14, 20, 14), truss, x, 1.45, z);
    const lens = glowSprite(HUES[i % 4], .7, .55); lens.position.set(x, 1.45, z); g.add(lens);
    for (let k = 0; k < (phone ? 1 : 2); k++) heads.push({ x, z, a, i, turn: k * Math.PI / 2 });
  }
  const cones = beams(g, new THREE.PlaneGeometry(1.1, 4.6).translate(0, -2.3, 0), heads.map(h => HUES[h.i % 4]), .2);
  for (const y of [1.45, 1.75]) mesh(g, new THREE.TorusGeometry(7.4, .035, 8, 160).rotateX(Math.PI / 2), truss, 0, y);

  // laser fans from behind the dance floor
  const fans = [];
  for (const [x, z, hue, tilt] of [[-4.2, -8.4, '#ff1a8c', -.62], [4.2, -8.4, '#2a6bff', .62], [0, -9.6, '#ffb233', 0]]) {
    const at = new THREE.Object3D(); at.position.set(x, PIT + .4, z); at.lookAt(0, PIT + .4, 0); at.updateMatrix();
    fans.push({ at: at.matrix, hue, tilt, k: x });
  }
  const RAYS = 7, rays = beams(g, new THREE.PlaneGeometry(.09, 9).translate(0, 4.5, 0), fans.flatMap(f => Array(RAYS).fill(f.hue)), .75);
  // haze
  for (const [x, y, z, hue, s] of [[-3.5, -.9, -6, '#ff1a8c', 5], [3.5, -.7, -6.5, '#1e5cff', 5.5], [0, -1.2, -8, '#8a2cff', 7]].slice(0, phone ? 0 : 3)) {
    const h = glowSprite(hue, s, .045); h.position.set(x, y, z); g.add(h);
  }

  // mirror ball: hundreds of small flat mirrors, and the dots it throws round the room
  const ball = new THREE.Group(); ball.userData.moves = true; g.add(ball);
  mesh(ball, new THREE.SphereGeometry(.292, 32, 24), std({ color: '#15121f', metalness: 1, roughness: .3 }));
  const tile = new THREE.PlaneGeometry(.043, .043);
  const spots = [];
  for (let j = 1; j < 20; j++) { const phi = j / 20 * Math.PI, n = Math.max(1, Math.round(Math.sin(phi) * 40)); for (let i = 0; i < n; i++) spots.push([phi, (i + (j % 2) * .5) / n * Math.PI * 2]); }
  const mr = T.rng(4), seeds = new Float32Array(spots.length);
  seeds.forEach((_, i) => { seeds[i] = mr(); });
  tile.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 1));
  const tileM = glsl(`attribute float seed; varying vec3 n, w; varying float k;
    void main(){
      mat4 m=modelMatrix*instanceMatrix;
      vec4 p=m*vec4(position,1.); w=p.xyz; n=normalize(mat3(m)*normal); k=seed;
      gl_Position=projectionMatrix*viewMatrix*p;
    }`, `uniform float t; varying vec3 n, w; varying float k;
    void main(){
      vec3 r=reflect(normalize(w-cameraPosition), normalize(n+vec3(k-.5,fract(k*7.3)-.5,fract(k*3.1)-.5)*.22));
      float a=atan(r.x,r.z);
      vec3 room=vec3(.9,.04,.42)*pow(.5+.5*sin(a*2.+.6),2.)
              +vec3(.03,.2,1.)*pow(.5+.5*sin(a*2.+2.9),2.)
              +vec3(1.,.5,.08)*pow(.5+.5*sin(a*3.-1.3+r.y*3.),4.)*.8
              +vec3(.16,.05,.4);
      float band=.45+.55*smoothstep(-.5,.6,r.y)+.5*exp(-r.y*r.y*30.);
      vec3 col=room*band*(.3+.75*fract(k*13.7));
      float glint=pow(max(0.,dot(r,normalize(vec3(-.45,.5,.75)))),18.)*step(.55,k)
                 +step(.955,k)*pow(.5+.5*sin(t*1.3+k*90.),3.);
      col+=vec3(1.7,1.6,1.9)*glint;
      gl_FragColor=vec4(col,1.);
      ${OUT}
    }`, { params: { side: THREE.DoubleSide } });
  const tiles2 = new THREE.InstancedMesh(tile, tileM, spots.length), o = new THREE.Object3D(), col = new THREE.Color();
  spots.forEach(([phi, th], i) => {
    o.position.setFromSphericalCoords(.297, phi, th); o.lookAt(o.position.clone().multiplyScalar(2));
    o.updateMatrix(); tiles2.setMatrixAt(i, o.matrix);
  });
  ball.add(tiles2);
  const rod = mesh(ball, new THREE.CylinderGeometry(.007, .007, 2, 6), truss, 0, 1.29, 0);
  const halo = glowSprite('#b8a8ff', 1.3, .2); ball.add(halo);
  const dr = T.rng(12), dn = 300, dirs = new Float32Array(dn * 3), hue = new Float32Array(dn * 3);
  for (let i = 0; i < dn; i++) {
    const y = -dr() * .92 + .12, a = dr() * Math.PI * 2, q = Math.sqrt(1 - y * y);
    dirs.set([q * Math.cos(a), y, q * Math.sin(a)], i * 3);
    col.set(['#ffffff', '#ff5ab0', '#6a9cff', '#ffd080'][dr() * 4 | 0]).toArray(hue, i * 3);
  }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dirs, 3)); dg.setAttribute('color', new THREE.BufferAttribute(hue, 3));
  const dotM = glsl(`attribute vec3 color; varying vec3 c; uniform float t,h; uniform vec3 o;
    void main(){
      float a=t*.22, s=sin(a), k=cos(a);
      vec3 d=vec3(k*position.x-s*position.z, position.y, s*position.x+k*position.z);
      float hit=9.;                                     // wall, then either floor
      float A=dot(d.xz,d.xz), B=dot(o.xz,d.xz), C=dot(o.xz,o.xz)-100.;
      hit=(-B+sqrt(max(0.,B*B-A*C)))/A;
      if(d.y<0.){
        float up=(${FLOOR.toFixed(2)}-o.y)/d.y;
        if(length((o+d*up).xz)<3.1) hit=up; else hit=min(hit,(${PIT.toFixed(2)}-o.y)/d.y);
      }
      vec4 m=viewMatrix*vec4(o+d*(hit-.02),1.); c=color;
      gl_Position=(o+d*hit).z>.3?vec4(2.,2.,2.,1.):projectionMatrix*m; gl_PointSize=.095*h/-m.z;
    }`, `varying vec3 c;
    void main(){ float a=smoothstep(.5,.15,length(gl_PointCoord-.5)); gl_FragColor=vec4(c*a*.85,1.);
      ${OUT}
    }`, { uniforms: { h: { value: 900 }, o: { value: new THREE.Vector3(0, 1, -3) } }, params: { ...ADD } });
  const dots = new THREE.Points(dg, dotM); dots.frustumCulled = false; g.add(dots);
  bake(g);
  const o3 = new THREE.Object3D(); o3.rotation.order = 'YXZ';

  return {
    frame(cam, shift) {
      const z = -2.7, d = cam.position.z - z, half = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), pitch = Math.atan2(cam.position.y, cam.position.z);
      const tall = cam.aspect < .8;
      ball.position.set(0, cam.position.y + Math.tan(-pitch + Math.atan(((tall ? .55 : .66) + shift) * half)) * d, z);
      ball.scale.setScalar(Math.min(1.15, half * cam.aspect * d * .75));
      stations.forEach(st => { st.position.x = st.userData.x * (tall ? 1 : 1.45); });
      dotM.uniforms.o.value.copy(ball.position);
    },
    update(t) {
      ball.rotation.y = t * .22;
      heads.forEach(({ x, z, a, i, turn }, n) => {
        o3.position.set(x, 1.45, z); o3.rotation.set(Math.sin(t * .42 + i * 1.3) * .5, -a, -.5 + Math.sin(t * .31 + i * .9) * .35); o3.updateMatrix();
        cones.setMatrixAt(n, turn ? o3.matrix.multiply(M4.makeRotationY(turn)) : o3.matrix);
      });
      fans.forEach(({ at, tilt, k }, f) => {
        for (let i = 0; i < RAYS; i++) {
          M4.makeRotationZ(tilt + (i - 3) * (.11 + .06 * Math.sin(t * .37 + k)) + Math.sin(t * .23 + k) * .22).premultiply(at);
          rays.setMatrixAt(f * RAYS + i, M4);
        }
      });
      cones.instanceMatrix.needsUpdate = rays.instanceMatrix.needsUpdate = true;
    },
  };
}

export const nightclub = {
  id: 'nightclub', shape: 3.3, size: [.55, 1.07], felt: '#0a0b24', feltSheen: '#1a1a5a', line: 'rgba(226,190,120,.5)', motto: '', pool: .04, falloff: .35, font: 'Unbounded',
  card: ['#cbc8c6', .035], own: { card: ['#e8e5e4', .12], edge: '#d8d2c4' }, drink: '#b07a20', coaster: '#0c0a14', dof: .42, contrast: 1.1, fx: 1,
  leather: '#08070d', chair: '#170826', leatherSheen: '#7a3aff', stitch: '#8a7ab8', metal: '#dfe2ee',
  exposure: 1.05, bloom: .42, thr: 1.7, lift: [.002, 0, .005], sat: 1.12,
  env: () => envScene('#07030f', [['#f4f2ff', 3.5, [0, 4, 0], 1.6, 1.6], ['#ff1a8c', 3, [-5, 1, -3], 2, 3], ['#1e5cff', 3.5, [5, 1, -3], 2, 3], ['#ffb233', 2.5, [0, .6, -6], 5, .4], ['#8a2cff', .5, [0, 1, 6], 7, .5], ['#ffffff', 1.2, [-3, 2.5, 2], .3, 2]]),
  lights: { key: ['#fff4ec', 14, [.1, 2.2, .35], .55, .9], hemi: ['#4a36a0', '#06030c', .45], rim: ['#ff3fa0', .9, [-3, 1, -2]] },
  build: room,
};
