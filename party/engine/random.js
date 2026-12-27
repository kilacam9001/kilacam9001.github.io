// Fair randomness that works both in Node and in a browser.
export function randomInt(n) {
  const top = Math.floor(2 ** 32 / n) * n, a = new Uint32Array(1);
  do globalThis.crypto.getRandomValues(a); while (a[0] >= top);
  return a[0] % n;
}
export const newKey = () => [...globalThis.crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
