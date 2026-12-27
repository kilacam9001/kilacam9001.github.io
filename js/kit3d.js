// Small helpers shared by the rooms.
import * as THREE from 'three';
import * as T from './tex.js';
import { FX } from './fx.js';

export const V = THREE.Vector3;
export const std = p => new THREE.MeshStandardMaterial(p);
export const basic = p => new THREE.MeshBasicMaterial({ fog: false, ...p });
export const FLOOR = -.76;

export function envScene(bg, panels) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(bg);
  for (const [color, power, pos, w, h] of panels) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), basic({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); s.add(m);
  }
  return s;
}

export function dome(radius, top, mid, bottom, extra = '') {
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { a: { value: new THREE.Color(top) }, b: { value: new THREE.Color(mid) }, c: { value: new THREE.Color(bottom) }, t: FX.uT },
    vertexShader: 'varying vec3 p; void main(){p=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 p; uniform vec3 a,b,c; uniform float t;
      void main(){ float h=p.y; vec3 col = h>0. ? mix(b,a,pow(h,.55)) : mix(b,c,pow(-h,.4)); ${extra}
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  }));
}

export function points(n, place, sizeRange, colors, power, opacity = 1) {
  const r = T.rng(77), pos = [], col = [], size = [];
  for (let i = 0; i < n; i++) {
    pos.push(...place(r, i));
    const c = new THREE.Color(colors[r() * colors.length | 0]).multiplyScalar(power * (.4 + r() * .9));
    col.push(c.r, c.g, c.b);
    size.push(sizeRange[0] + r() ** 2 * (sizeRange[1] - sizeRange[0]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('size', new THREE.Float32BufferAttribute(size, 1));
  return new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { h: { value: 900 }, o: { value: opacity } },
    vertexShader: `attribute float size; attribute vec3 color; varying vec3 c; uniform float h;
      void main(){ c=color; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; gl_PointSize=size*h/-m.z; }`,
    fragmentShader: `varying vec3 c; uniform float o;
      void main(){ float d=length(gl_PointCoord-.5)*2.; float a=smoothstep(1.,.72,d)*(.7+.3*smoothstep(.4,.9,d)); gl_FragColor=vec4(c,a*o);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  }));
}

export function mesh(g, geo, mat, x = 0, y = 0, z = 0, cast = false) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m;
}
export const disc = (r, mat) => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 72).rotateX(-Math.PI / 2), mat); m.position.y = FLOOR; m.receiveShadow = true; return m; };
let glow;
const glowMap = () => {          // one soft dot for every glow in every room
  if (!glow) { glow = T.tex(T.radial([[0, 'rgba(255,255,255,1)'], [.3, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']])); glow.userData.keep = true; }
  return glow;
};
export const glowSprite = (color, size, opacity) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap(), color, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  s.scale.setScalar(size); return s;
};


// Join the still, solid meshes under g that share a material into one mesh each: same picture, far fewer draw calls.
// Anything inside a group marked userData.moves is left alone.
export function bake(g) {
  g.updateMatrixWorld(true);
  const inv = g.matrixWorld.clone().invert(), sets = new Map();
  (function walk(o) {
    if (o.userData.moves) return;
    const m = o.material;
    if (o.isMesh && !o.isInstancedMesh && !Array.isArray(m) && !m.transparent && !o.children.length && o.matrixWorld.determinant() > 0) {
      const key = [m.uuid, o.castShadow, o.receiveShadow, o.renderOrder].join();
      sets.has(key) ? sets.get(key).push(o) : sets.set(key, [o]);
    }
    o.children.forEach(walk);
  })(g);
  for (const list of sets.values()) {
    if (list.length < 2) continue;
    const out = { position: [], normal: [], uv: [] }, index = [], at = new THREE.Matrix4();
    let base = 0;
    for (const o of list) {
      const geo = o.geometry.clone().applyMatrix4(at.multiplyMatrices(inv, o.matrixWorld)), n = geo.attributes.position.count;
      for (const k in out) { const a = geo.attributes[k].array; for (let i = 0; i < a.length; i++) out[k].push(a[i]); }
      if (geo.index) for (const i of geo.index.array) index.push(i + base);
      else for (let i = 0; i < n; i++) index.push(i + base);
      base += n; o.removeFromParent();
    }
    const geo = new THREE.BufferGeometry();
    for (const [k, size] of [['position', 3], ['normal', 3], ['uv', 2]]) geo.setAttribute(k, new THREE.Float32BufferAttribute(out[k], size));
    geo.setIndex(index);
    const m = new THREE.Mesh(geo, list[0].material);
    Object.assign(m, { castShadow: list[0].castShadow, receiveShadow: list[0].receiveShadow, renderOrder: list[0].renderOrder });
    g.add(m);
  }
  return g;
}
