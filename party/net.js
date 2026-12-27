// The online version's net.js: no server anywhere. The TV's browser runs the room (host.js) and phones connect straight to it
// over WebRTC. PeerJS's free service only introduces them. Same interface as web/party/net.js.
import { ID, options, load } from './peer.js';

const FINAL = ['kicked', 'replaced', 'noroom'];
export function connect({ hello, on = {} }) {
  const first = hello();
  if (first?.t === 'host') {
    let api = { send: () => false, stop() {}, retry() {} };
    import('./host.js').then(m => m.host(first, on)).catch(e => { console.error(e); on.error?.({ code: 'bad', text: 'The table could not start. Refresh this page.' }); });
    return api;
  }
  let peer = null, line = null, stopped = false, tries = 0, timer = 0, heard = 0, slow = 0, run = 0, wasIn = false;
  const drop = () => { clearTimeout(slow); const p = peer; peer = line = null; try { p?.destroy(); } catch { /* already gone */ } };
  const again = mine => {
    if (stopped || mine !== run) return;
    run++; drop(); on.status?.('lost'); clearTimeout(timer);
    timer = setTimeout(open, Math.min(4000, 500 * 2 ** tries++));
  };
  function hear(m) {
    heard = Date.now();
    if (m.t === 'state') { tries = 0; wasIn = true; on.state?.(m.state, m.events); }
    else if (m.t === 'error') { if (FINAL.includes(m.code) || m.code === 'name') api.stop(); on.error?.(m); }
    else on[m.t]?.(m);
  }
  async function open() {
    clearTimeout(timer);
    const msg = hello(); if (stopped || !msg || line) return;
    const mine = ++run, Peer = await load();
    if (stopped || mine !== run) return;
    drop(); const p = peer = new Peer(options);
    slow = setTimeout(() => again(mine), 15000);
    p.on('error', e => {
      if (mine !== run) return;
      // no such table: say so to someone typing a code, but keep looking for a table we were at (the TV may be refreshing)
      if (e.type === 'peer-unavailable' && !wasIn && !msg.key) { api.stop(); on.error?.({ t: 'error', code: 'noroom', text: 'No table has that code. Check the TV.' }); }
      else again(mine);
    });
    p.on('disconnected', () => { if (mine === run && !line?.open) again(mine); });
    p.on('open', () => {
      if (mine !== run) return;
      const c = line = p.connect(ID + String(msg.code).toUpperCase(), { reliable: true, serialization: 'json' });
      c.on('open', () => { if (mine !== run) return; clearTimeout(slow); heard = Date.now(); c.send(msg); on.status?.('open'); });
      c.on('data', m => { if (mine === run && m && typeof m === 'object') hear(m); });
      c.on('close', () => again(mine)); c.on('error', () => again(mine));
    });
  }
  function check() {
    if (stopped || !line?.open) return;
    const asked = Date.now(), mine = run;
    try { line.send({ t: 'ping' }); } catch { return again(mine); }
    setTimeout(() => { if (mine === run && heard < asked) again(mine); }, 3000);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden || stopped) return; if (line?.open) check(); else if (!peer) { tries = 0; open(); } });
  addEventListener('online', check);
  addEventListener('pagehide', () => { try { line?.close(); } catch { /* closing anyway */ } });
  setInterval(check, 4000);
  const api = {
    send(m) { if (line?.open) { line.send(m); return true; } return false; },
    stop() { stopped = true; run++; clearTimeout(timer); drop(); },
    retry() { stopped = false; tries = 0; open(); },
  };
  open();
  return api;
}
