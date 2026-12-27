// Table outlines, profile sweeps, rounded cards and chips.
import * as THREE from 'three';

// closed outline: stadium or superellipse, half width a (x) and half length b (z)
export function outline(shape, a, b, N = 240) {
  let pts = [];
  if (shape === 'stadium') {
    const r = Math.min(a, b), L = Math.abs(b - a), tall = b > a;
    const total = 2 * Math.PI * r + 4 * L;
    for (let i = 0; i < N; i++) {
      let s = i / N * total, u, v;           // u along long axis, v across
      const q = Math.PI * r;
      if (s < 2 * L) { u = -L + s; v = r; }
      else if (s < 2 * L + q) { const t = (s - 2 * L) / r; u = L + Math.sin(t) * r; v = Math.cos(t) * r; }
      else if (s < 4 * L + q) { u = L - (s - 2 * L - q); v = -r; }
      else { const t = (s - 4 * L - q) / r; u = -L - Math.sin(t) * r; v = -Math.cos(t) * r; }
      pts.push(tall ? { x: -v, z: u } : { x: u, z: v });
    }
  } else {
    const n = shape === 'ellipse' ? 2.15 : shape;
    for (let i = 0; i < N; i++) {
      const t = i / N * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      pts.push({ x: a * Math.sign(c) * Math.abs(c) ** (2 / n), z: b * Math.sign(s) * Math.abs(s) ** (2 / n) });
    }
  }
  let len = 0;
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % N], o = pts[(i - 1 + N) % N];
    let nx = q.z - o.z, nz = -(q.x - o.x);
    const l = Math.hypot(nx, nz); nx /= l; nz /= l;
    if (nx * p.x + nz * p.z < 0) { nx = -nx; nz = -nz; }
    p.nx = nx; p.nz = nz; p.s = len;
    len += Math.hypot(q.x - p.x, q.z - p.z);
  });
  pts.length_ = len;
  return pts;
}

// sweep a profile [[offset, y], ...] around the outline
export function sweep(o, profile, tile = .5, tileV = tile) {
  const N = o.length, M = profile.length, pos = [], uv = [], idx = [];
  const reps = Math.max(1, Math.round(o.length_ / tile));
  const vs = [0];
  for (let j = 1; j < M; j++) vs.push(vs[j - 1] + Math.hypot(profile[j][0] - profile[j - 1][0], profile[j][1] - profile[j - 1][1]));
  for (let i = 0; i <= N; i++) {
    const p = o[i % N], s = i === N ? o.length_ : p.s;
    for (let j = 0; j < M; j++) {
      pos.push(p.x + p.nx * profile[j][0], profile[j][1], p.z + p.nz * profile[j][0]);
      uv.push(s / o.length_ * reps, vs[j] / tileV);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M - 1; j++) {
    const a = i * M + j, b = (i + 1) * M + j;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // make sure faces point outwards/up (profile direction dependent)
  const n = g.attributes.normal, mid = (M / 2 | 0);
  if (n.getY(mid) + n.getX(mid) * o[0].nx + n.getZ(mid) * o[0].nz < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx); g.computeVertexNormals();
  }
  for (let j = 0; j < M; j++) {            // weld the seam normals
    const x = new THREE.Vector3().fromBufferAttribute(n, j), y = new THREE.Vector3().fromBufferAttribute(g.attributes.normal, N * M + j);
    const nn = g.attributes.normal; x.fromBufferAttribute(nn, j).add(y).normalize();
    nn.setXYZ(j, x.x, x.y, x.z); nn.setXYZ(N * M + j, x.x, x.y, x.z);
  }
  return g;
}

export function cap(o, y, hw, hl) {
  const pos = [0, y, 0], uv = [.5, .5], nor = [0, 1, 0], idx = [];
  for (const p of o) { pos.push(p.x, y, p.z); uv.push(p.x / (2 * hw) + .5, .5 - p.z / (2 * hl)); nor.push(0, 1, 0); }
  for (let i = 0; i < o.length; i++) {
    const a = 1 + i, b = 1 + (i + 1) % o.length;
    const cr = (o[i].x * o[(i + 1) % o.length].z - o[i].z * o[(i + 1) % o.length].x);
    cr < 0 ? idx.push(0, a, b) : idx.push(0, b, a);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export function roundedShape(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

// A card lies in XZ, face +y, top toward -z. Columns are kept so it can bend.
export function cardGeometry(w, h, r, t) {
  const rows = [];
  for (let i = 0; i <= 5; i++) rows.push(h / 2 - r + r * Math.sin(i / 5 * Math.PI / 2));
  const zs = [...rows.map(v => -v).reverse(), -h / 6, h / 6, ...rows];
  const COLS = 12;
  const half = z => { const d = Math.abs(z) - (h / 2 - r); return d <= 0 ? w / 2 : w / 2 - r + Math.sqrt(Math.max(0, r * r - d * d)); };
  const pos = [], uv = [], idx = [], g = new THREE.BufferGeometry();
  let base = 0;
  for (const side of [1, -1]) {
    const start = idx.length;
    for (const z of zs) for (let c = 0; c <= COLS; c++) {
      const x = (c / COLS * 2 - 1) * half(z);
      pos.push(x, side * t / 2, z);
      uv.push(side > 0 ? x / w + .5 : .5 - x / w, .5 - z / h);
    }
    for (let j = 0; j < zs.length - 1; j++) for (let c = 0; c < COLS; c++) {
      const a = base + j * (COLS + 1) + c, b = a + COLS + 1;
      side > 0 ? idx.push(a, b, a + 1, b, b + 1, a + 1) : idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    g.addGroup(start, idx.length - start, side > 0 ? 0 : 1);
    base += zs.length * (COLS + 1);
  }
  const ring = [...zs.map(z => [half(z), z]), ...[...zs].reverse().map(z => [-half(z), z])];
  const start = idx.length;
  ring.forEach(([x, z]) => { pos.push(x, t / 2, z, x, -t / 2, z); uv.push(0, 0, 0, 0); });
  for (let i = 0; i < ring.length; i++) {
    const a = base + i * 2, b = base + (i + 1) % ring.length * 2;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  g.addGroup(start, idx.length - start, 2);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// chip with bevelled edge; group 0 printed faces + bevel, group 1 edge wall
export function chipGeometry(R, T, S = 40) {
  const b = T * .24, h = T / 2;
  const pos = [], nor = [], uv = [], idx = [], g = new THREE.BufferGeometry();
  const band = (prof, planar) => {
    const base = pos.length / 3, M = prof.length;
    for (let i = 0; i <= S; i++) {
      const a = i / S * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      for (const [r, y, nr, ny] of prof) {
        pos.push(r * c, y, r * s); nor.push(nr * c, ny, nr * s);
        if (planar) uv.push(.5 + r * c / (2 * R), .5 - r * s / (2 * R) * Math.sign(y));
        else uv.push(1 - i / S, y / T + .5);
      }
    }
    for (let i = 0; i < S; i++) for (let j = 0; j < M - 1; j++) {
      const a = base + i * M + j, d = a + M;
      idx.push(a, d, a + 1, d, d + 1, a + 1);
    }
  };
  // profiles run from top centre downwards
  band([[0, h - T * .06, 0, 1], [R * .5, h - T * .06, 0, 1], [R * .54, h, 0, 1], [R - b, h, 0, 1], [R, h - b, .9, .44]], true);
  band([[R, -h + b, .9, -.44], [R - b, -h, 0, -1], [0, -h, 0, -1]], true);
  const n0 = idx.length;
  band([[R, h - b, 1, 0], [R, -h + b, 1, 0]], false);
  g.addGroup(0, n0, 0); g.addGroup(n0, idx.length - n0, 1);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
