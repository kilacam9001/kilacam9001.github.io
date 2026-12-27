// Procedural canvas textures. Everything is generated on the device.
import * as THREE from 'three';

export function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  return c;
}

export function tex(c, { srgb = true, repeat } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

// tileable value noise, fbm
function noiseField(size, cell, seed) {
  const n = Math.max(2, Math.round(size / cell)), r = rng(seed);
  const g = Float32Array.from({ length: n * n }, r);
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const fy = y / size * n, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < size; x++) {
      const fx = x / size * n, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
      const a = g[(y0 % n) * n + x0 % n], b = g[(y0 % n) * n + (x0 + 1) % n];
      const c = g[((y0 + 1) % n) * n + x0 % n], d = g[((y0 + 1) % n) * n + (x0 + 1) % n];
      out[y * size + x] = (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
    }
  }
  return out;
}

function grey(size, data) {
  return canvas(size, size, g => {
    const im = g.createImageData(size, size);
    for (let i = 0; i < data.length; i++) {
      const v = Math.max(0, Math.min(255, data[i] * 255));
      im.data.set([v, v, v, 255], i * 4);
    }
    g.putImageData(im, 0, 0);
  });
}

function normalFrom(h, size, strength) {
  return canvas(size, size, g => {
    const im = g.createImageData(size, size);
    const at = (x, y) => h[((y + size) % size) * size + (x + size) % size];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
      im.data[i] = (-dx / l * .5 + .5) * 255;
      im.data[i + 1] = (dy / l * .5 + .5) * 255;
      im.data[i + 2] = (1 / l * .5 + .5) * 255;
      im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  });
}

let _felt, _leather;
export function feltFibre() {
  if (_felt) return _felt;
  const S = 256, a = noiseField(S, 2, 3), b = noiseField(S, 5, 9);
  const h = a.map((v, i) => v * .7 + b[i] * .5);
  return (_felt = normalFrom(h, S, 1.4));
}

export function leatherGrain() {
  if (_leather) return _leather;
  const S = 256, r = rng(21), N = 26, cs = S / N;
  const pts = Array.from({ length: N * N }, (_, i) => [(i % N + r()) * cs, ((i / N | 0) + r()) * cs]);
  const h = new Float32Array(S * S), n = noiseField(S, 3, 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let d1 = 1e9, d2 = 1e9;
    const cx = x / cs | 0, cy = y / cs | 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = (cx + i + N) % N, gy = (cy + j + N) % N, p = pts[gy * N + gx];
      const px = p[0] + (cx + i - gx) * cs, py = p[1] + (cy + j - gy) * cs;
      const d = Math.hypot(x - px, y - py);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    h[y * S + x] = Math.min(1, (d2 - d1) / cs * 1.8) + n[y * S + x] * .3;
  }
  return (_leather = normalFrom(h, S, 1.1));
}

export function roughNoise(seed, base, amp) {
  const S = 256, a = noiseField(S, 64, seed), b = noiseField(S, 9, seed + 1);
  return grey(S, a.map((v, i) => base + (v - .5) * amp + (b[i] - .5) * amp * .5));
}

// felt colour + print, drawn in felt-local metres
export function feltMap(world, hw, hl, shapePts) {
  const ppm = 1024 / (Math.max(hw, hl) * 2);
  const W = Math.round(hw * 2 * ppm), H = Math.round(hl * 2 * ppm);
  return canvas(W, H, g => {
    g.fillStyle = world.felt; g.fillRect(0, 0, W, H);
    const r = rng(5);
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = r() < .5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.05)';
      g.fillRect(r() * W, r() * H, 1 + r() * 3, 1);
    }
    for (let i = 0; i < 60; i++) {   // wear and pressed nap
      const x = r() * W, y = r() * H, R = 30 + r() * 120, q = g.createRadialGradient(x, y, 0, x, y, R);
      q.addColorStop(0, r() < .5 ? 'rgba(255,240,220,.03)' : 'rgba(0,0,0,.05)'); q.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = q; g.fillRect(x - R, y - R, R * 2, R * 2);
    }
    const path = k => {
      g.beginPath();
      shapePts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](W / 2 + p.x * k * ppm, H / 2 + p.z * k * ppm));
      g.closePath();
    };
    g.strokeStyle = world.line; g.lineWidth = 3.5; path(.77); g.stroke();
    g.lineWidth = 1.2; path(.745); g.stroke();
    if (world.worn) for (let i = 0; i < 6; i++) {     // nap rubbed pale where elbows and cards have been
      const p = shapePts[Math.round((i / 6 + .25) % 1 * shapePts.length) % shapePts.length];
      const x = W / 2 + p.x * .66 * ppm, y = H / 2 + p.z * .66 * ppm, R = .2 * ppm, q = g.createRadialGradient(x, y, 0, x, y, R);
      q.addColorStop(0, world.worn); q.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = q; g.fillRect(x - R, y - R, R * 2, R * 2);
    }
    // the lamp falls off toward the rail
    g.save(); g.translate(W / 2, H / 2); g.scale(1, H / W);
    const fall = g.createRadialGradient(0, 0, W * .12, 0, 0, W * .6);
    fall.addColorStop(0, `rgba(255,190,140,${world.pool})`); fall.addColorStop(.45, 'rgba(0,0,0,0)'); fall.addColorStop(1, `rgba(0,0,0,${world.falloff})`);
    g.fillStyle = fall; g.fillRect(-W, -W, W * 2, W * 2); g.restore();
    if (world.emblem === false) return;
    // emblem sits between hero and board
    g.save();
    g.translate(W / 2, H / 2 + (hl > hw ? -.62 : -.43) * ppm);
    g.scale(1, hl > hw ? 1.6 : 1.45);          // counter the camera's foreshortening
    g.fillStyle = world.line; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `${(hl > hw ? .086 : .066) * ppm * (world.id === 'nightclub' ? .7 : 1)}px ${world.font}`;
    g.fillText('Riverhouse', 0, 0);
    g.restore();
  });
}

export function walnut(seed, dark, light, ink = '#000') {
  return canvas(1024, 256, (g, w, h) => {
    g.fillStyle = dark; g.fillRect(0, 0, w, h);
    const r = rng(seed);
    for (let i = 0; i < 420; i++) {
      const y = r() * h, amp = 2 + r() * 9, f = 1 + (r() * 3 | 0), ph = r() * 7;
      g.strokeStyle = r() < .5 ? light : ink;
      g.globalAlpha = .06 + r() * .22; g.lineWidth = .5 + r() * 3;
      g.beginPath();
      for (let x = 0; x <= w; x += 16) g[x ? 'lineTo' : 'moveTo'](x, y + Math.sin(x / w * Math.PI * 2 * f + ph) * amp);
      g.stroke();
    }
  });
}

export function travertine(seed, base = '#d9cbb0') {
  return canvas(1024, 1024, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const r = rng(seed);
    for (let i = 0; i < 260; i++) {
      g.strokeStyle = r() < .6 ? '#a88f68' : '#f4ead6';
      g.globalAlpha = .08 + r() * .2; g.lineWidth = 1 + r() * 7;
      const y = r() * h, x = r() * w;
      g.beginPath(); g.moveTo(x, y);
      g.bezierCurveTo(x + 60, y + r() * 14 - 7, x + 160, y + r() * 20 - 10, x + 80 + r() * 300, y + r() * 16 - 8);
      g.stroke();
    }
    g.fillStyle = '#7d6647';
    for (let i = 0; i < 2200; i++) {
      g.globalAlpha = .15 + r() * .5;
      g.beginPath(); g.ellipse(r() * w, r() * h, .6 + r() * r() * 9, .5 + r() * 2, 0, 0, 7); g.fill();
    }
  });
}

export function radial(stops, size = 128) {
  return canvas(size, size, g => {
    const q = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(s => q.addColorStop(s[0], s[1]));
    g.fillStyle = q; g.fillRect(0, 0, size, size);
  });
}

// ---------- cards (stand-ins until painted faces exist) ----------
const SUIT = { S: '\u2660', H: '\u2665', D: '\u2666', C: '\u2663' };
export function standIn(face, theme) {
  return canvas(360, 503, (g, w, h) => {
    if (face === 'back') {
      const [bg, fg] = { skyline: ['#3a1020', '#caa05a'], riviera: ['#0f6f78', '#f3dfb6'], saloon: ['#5a2410', '#d9a85c'], nightclub: ['#140a2c', '#e8c184'] }[theme];
      g.fillStyle = '#f2ece0'; g.fillRect(0, 0, w, h);
      g.fillStyle = bg; g.fillRect(16, 16, w - 32, h - 32);
      g.save(); g.beginPath(); g.rect(28, 28, w - 56, h - 56); g.clip();
      g.strokeStyle = fg; g.globalAlpha = .55; g.lineWidth = 1.5;
      for (let y = -10; y < h + 40; y += 34) for (let x = -10; x < w + 40; x += 34) {
        g.beginPath();
        if (theme === 'nightclub') g.arc(x, y, 24, 0, 7);
        else if (theme === 'riviera') { g.arc(x, y, 17, Math.PI, 0); g.arc(x + 17, y + 17, 17, Math.PI, 0); }
        else { g.moveTo(x, y - 17); g.lineTo(x + 17, y); g.lineTo(x, y + 17); g.lineTo(x - 17, y); g.closePath(); }
        g.stroke();
      }
      g.restore();
      g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(28, 28, w - 56, h - 56);
      g.fillStyle = bg; g.beginPath(); g.arc(w / 2, h / 2, 58, 0, 7); g.fill(); g.stroke();
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '64px Palatino, Georgia, serif'; g.fillText('R', w / 2, h / 2 + 3);
      return;
    }
    const rank = face[0] === 'T' ? '10' : face[0], s = face[1];
    g.fillStyle = '#f4efe4'; g.fillRect(0, 0, w, h);
    g.fillStyle = s === 'H' || s === 'D' ? '#b3162c' : '#14141a';
    g.textAlign = 'center';
    const corner = () => {
      g.font = 'bold 104px Palatino, Georgia, serif'; g.fillText(rank, 66, 108);
      g.font = '84px serif'; g.fillText(SUIT[s], 66, 190);
    };
    corner(); g.save(); g.translate(w, h); g.rotate(Math.PI); corner(); g.restore();
    g.font = '220px serif'; g.fillText(SUIT[s], w / 2 + 10, h / 2 + 78);
  });
}

// ---------- chips ----------
export const CHIP_COL = {
  5: ['#a3162a', '#f4ead8'], 25: ['#12704a', '#f4ead8'], 100: ['#17171d', '#e9d9b0'],
  500: ['#4d2380', '#f0dcff'], 1000: ['#d79a18', '#201608'], 5000: ['#d24b63', '#fff1e6'],
};
export function chipFace(v, theme) {
  const [base, acc] = CHIP_COL[v];
  return canvas(256, 256, g => {
    const c = 128;
    g.translate(c, c);
    g.fillStyle = base; g.fillRect(-c, -c, 256, 256);
    g.fillStyle = acc;
    for (let i = 0; i < 6; i++) {
      g.save(); g.rotate(i * Math.PI / 3);
      g.beginPath(); g.arc(0, 0, 130, -.19, .19); g.arc(0, 0, 94, .24, -.24, true); g.fill();
      g.restore();
    }
    g.strokeStyle = theme === 'riviera' ? '#f6d9a0' : '#d8ad60';
    g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 88, 0, 7); g.stroke();
    for (let i = 0; i < 36; i++) { g.save(); g.rotate(i * Math.PI / 18); g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(80, 0, 2.6, 0, 7); g.fill(); g.restore(); }
    g.fillStyle = '#f3ecdc'; g.beginPath(); g.arc(0, 0, 68, 0, 7); g.fill();
    g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 60, 0, 7); g.stroke();
    g.fillStyle = base === '#d79a18' ? '#4a3206' : base;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `bold ${v >= 1000 ? 46 : 56}px Palatino, Georgia, serif`;
    g.fillText(v >= 1000 ? v / 1000 + 'K' : String(v), 0, 2);
    g.font = '11px Georgia, serif'; g.fillText('RIVERHOUSE', 0, -38); g.fillText('\u25C6', 0, 40);
  });
}
export function chipSide(v) {
  const [base, acc] = CHIP_COL[v];
  return canvas(384, 16, g => {
    g.fillStyle = base; g.fillRect(0, 0, 384, 16);
    g.fillStyle = acc;
    for (let i = 0; i < 6; i++) { g.fillRect(i * 64 - 11, 0, 8, 16); g.fillRect(i * 64 + 3, 0, 8, 16); }
    g.fillRect(-11, 0, 0, 0); g.fillRect(373, 0, 8, 16);
  });
}
