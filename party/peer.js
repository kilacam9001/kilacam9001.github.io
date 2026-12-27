// Where phones and the TV find each other. ?broker=host:port is for tests.
export const ID = 'riverhouse-poker-';
const test = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).get('broker');
export const options = test ? { host: 'localhost', port: +test, path: '/', config: { iceServers: [] } } : {};
let loading;
export function load() {
  return loading ??= new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = new URL('../vendor/peerjs.min.js', import.meta.url);
    s.onload = () => ok(window.Peer); s.onerror = () => { loading = null; no(new Error('peerjs did not load')); };
    document.head.append(s);
  });
}
