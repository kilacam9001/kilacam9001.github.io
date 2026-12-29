// Runs the room inside the TV's browser, doing for it what server.js does on a computer.
import { ID, options, load } from './peer.js';
import { Room, Fault } from './engine/room.js';
import { randomInt } from './engine/random.js';
import qrcode from '../vendor/qrcode.js';

const LETTERS = 'ABCDEFGHJKLMNPRSTVWXYZ', SAVED = 'rhRoom';
const newCode = () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

export async function host(first, on) {
  const Peer = await load();
  let room = null, peer = null;
  try { const old = sessionStorage.getItem(SAVED); if (old && first.code) { room = Room.load(old); if (room.code !== first.code) { room.close(); room = null; } } } catch (e) { console.warn(e); room = null; }
  const returning = !!room;
  room ??= new Room(newCode());
  const keep = () => { try { sessionStorage.setItem(SAVED, room.save()); } catch { /* a refresh will start over */ } };
  let due = 0; const send = room.send;
  room.send = function (...a) { send.apply(this, a); clearTimeout(due); due = setTimeout(keep, 30); };
  addEventListener('pagehide', keep);

  // claim the room code; after a refresh the old claim can take a little while to lapse
  async function claim() {
    for (let i = 0; ; i++) {
      const got = await new Promise(done => {
        const p = new Peer(ID + room.code, options);
        const quit = setTimeout(() => { p.destroy(); done('slow'); }, 12000);
        p.on('open', () => { clearTimeout(quit); peer = p; done('ok'); });
        p.on('error', e => { if (peer === p) return; clearTimeout(quit); p.destroy(); done(e.type); });
      });
      if (got === 'ok') return;
      if (got === 'unavailable-id' && !returning) { room.code = newCode(); continue; }
      if (i > 1) on.error?.({ code: 'bad', text: 'Cannot get online. Check the internet connection. Still trying.' });
      await new Promise(r => setTimeout(r, Math.min(5000, 1000 * (i + 1))));
    }
  }
  await claim();

  // Connections that have not become a player or watcher (the room limits those) are few and short-lived: a flood of them
  // pushes out its own oldest, never somebody at the table.
  const guests = new Set(), LOOSE = 12;
  function guest(line) {
    const sock = { seatOf: null, say: m => { if (line.open) try { line.send(m); } catch { /* it is closing */ } } };
    let joined = false, over = false, heard = Date.now(), budget = 40, idle = 0;
    const gone = () => { if (over) return; over = true; guests.delete(me); clearInterval(watch); if (joined) room.drop(sock); try { line.close(); } catch { /* gone */ } };
    const watch = setInterval(() => { budget = Math.min(40, budget + 10); idle = me.loose() ? idle + 1 : 0; if (idle > 20 || Date.now() - heard > 14000) gone(); }, 1000);
    const me = { gone, loose: () => !sock.seatOf && !room.asking(sock) }; guests.add(me);
    const loose = [...guests].filter(g => g.loose()); if (loose.length > LOOSE) loose[0].gone();
    line.on('close', gone); line.on('error', gone);
    line.on('data', m => {
      heard = Date.now();
      if (over || budget-- <= 0 || !m || typeof m !== 'object') return;
      if (m.t === 'ping') return sock.say({ t: 'pong' });
      try {
        if (m.t === 'join' && !joined) { room.join_(sock, m); joined = true; }
        else if (joined && sock.seatOf) room.handle(sock, m);
      } catch (e) {
        if (!(e instanceof Fault)) console.error(e);
        sock.say({ t: 'error', code: e instanceof Fault ? e.code : 'bad', text: e instanceof Fault ? e.message : 'Something went wrong. Try again.' });
      }
    });
  }
  peer.on('connection', guest);
  // losing the introduction service does not disturb players already here; it only stops new ones finding us
  const back = () => { if (!peer.destroyed && peer.disconnected) try { peer.reconnect(); } catch { /* next time */ } };
  peer.on('disconnected', () => setTimeout(back, 1000)); setInterval(back, 5000); addEventListener('online', back);

  const base = new URL('../', import.meta.url), url = base.href.replace(/\/$/, ''), broker = new URLSearchParams(location.search).get('broker');
  const join = { url, short: url.replace(/^https?:\/\//, ''), qr: await qrcode.toString(`${url}/?code=${room.code}${options.port ? '&broker=' + broker : ''}`, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }) };
  on.status?.('open'); on.hosted?.({ code: room.code, key: room.key });
  room.addScreen({ seatOf: null, say: m => { if (m.t === 'state') { const c = structuredClone(m); on.state?.(c.state, c.events); } else if (m.t === 'chat') { on.chat?.(structuredClone(m)); keep(); } } }, join);
  keep();
}
