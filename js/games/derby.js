import { esc, act, who } from '../util.js';

// Drone Derby: a real-time race. Everyone flies a drone through the rings in order, steering with a thumb pad on their phone.
// How it stays smooth over the internet:
//  - Phones write their stick position into the room's "extra" area (a few times a second, only when it changes).
//  - The HOST device (usually the TV) runs the physics at 60 frames a second and draws the race.
//  - The host also posts a small snapshot of every drone ~8 times a second, so other phones can show the race too.
//  - Finishing and the final results go into the normal game state through tick(), which only runs on the host.

const W = 1600, H = 900;                 // the world, in "pixels"
const GATE_R = 48, DRONE_R = 18;
const ACCEL = 2100, DRAG = 5.2;           // top speed ~ ACCEL / DRAG (~400). High drag = the drone reacts quickly to your thumb
const BOOST_MULT = 1.7, BOOST_MS = 900, BOOST_COOLDOWN = 4000;
const STUN_MS = 800;
const COLORS = ['#ff5252', '#40c4ff', '#ffd740', '#69f0ae', '#e040fb', '#ff9100', '#ffffff', '#b2ff59', '#ff80ab', '#18ffff', '#ffab40', '#8c9eff'];
const PLACE_POINTS = [50, 30, 20, 10];
const GRACE_MS = 20000;                  // after the winner finishes, everyone else gets this long
const MAX_RACE_MS = 4 * 60000;

function rng(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return dist(px, py, ax + t * dx, ay + t * dy);
}

// The course is built from the race's seed, so every screen draws the same one.
export function course(seed, treeMode, n) {
  const r = rng(seed);
  const gates = [];
  const off = r() * Math.PI * 2;
  for (let i = 0; i < 6; i++) {
    const a = off + (i / 6) * Math.PI * 2 + (r() - 0.5) * 0.5;
    gates.push({ x: W / 2 + Math.cos(a) * (560 + r() * 120), y: H / 2 + Math.sin(a) * (270 + r() * 70) });
  }
  // starting grid: between the last ring and the first one
  const g5 = gates[5], g0 = gates[0];
  const mx = (g5.x + g0.x) / 2, my = (g5.y + g0.y) / 2;
  const dx = g0.x - g5.x, dy = g0.y - g5.y, L = Math.hypot(dx, dy) || 1;
  const ux = dx / L, uy = dy / L, px = -uy, py = ux;
  const starts = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / 6), col = (i % 6) - 2.5;
    starts.push({ x: mx + px * col * 44 - ux * row * 46, y: my + py * col * 44 - uy * row * 46, a: Math.atan2(uy, ux) });
  }
  const want = treeMode === 'none' ? 0 : treeMode === 'lots' ? 30 : 14;
  const trees = [];
  for (let tries = 0; trees.length < want && tries < 3000; tries++) {
    const t = { x: 60 + r() * (W - 120), y: 60 + r() * (H - 120), r: 22 + r() * 14 };
    let ok = true;
    for (let i = 0; i < 6 && ok; i++) {
      const a = gates[i], b = gates[(i + 1) % 6];
      if (dist(t.x, t.y, a.x, a.y) < GATE_R + t.r + 40) ok = false;
      else if (segDist(t.x, t.y, a.x, a.y, b.x, b.y) < t.r + (treeMode === 'lots' ? 34 : 60)) ok = false;
    }
    for (const s of starts) if (dist(t.x, t.y, s.x, s.y) < t.r + 50) ok = false;
    for (const o of trees) if (dist(t.x, t.y, o.x, o.y) < t.r + o.r + 12) ok = false;
    if (ok) trees.push(t);
  }
  const lake = { x: W / 2 + (r() - 0.5) * 200, y: H / 2 + (r() - 0.5) * 80, rx: 230 + r() * 80, ry: 120 + r() * 40 };
  return { gates, starts, trees, lake };
}

// ---------------- host-only simulation ----------------
let host = false;          // set when this device runs init/reduce/tick (only the host does)
let sim = null;            // the live race on the host
let G = null;              // latest game context passed to after()
let clockOff = 0;          // server time offset
const now = () => Date.now() + clockOff;
const ctl = {};            // latest stick input per player {x, y, b}
let lastSnapPut = 0;

function newSim(s) {
  const c = course(s.seed, s.trees, s.order.length);
  const drones = {};
  s.order.forEach((pid, i) => {
    const st = c.starts[i];
    drones[pid] = { pid, i, x: st.x, y: st.y, vx: 0, vy: 0, a: st.a, g: 0, fin: 0, stun: 0, boostUntil: 0, boostReady: 0, lastB: ctl[pid]?.b || 0, spin: 0 };
  });
  return { race: s.race, s, c, drones, last: 0, total: s.laps * 6 };
}

function step(dt, t) {
  const { c, drones, total } = sim;
  const go = t >= sim.s.go;
  const list = Object.values(drones);
  for (const d of list) {
    const k = ctl[d.pid] || { x: 0, y: 0, b: 0 };
    if ((k.b || 0) > d.lastB) { d.lastB = k.b; if (go && t >= d.boostReady && !d.fin) { d.boostUntil = t + BOOST_MS; d.boostReady = t + BOOST_COOLDOWN; } }
    let ax = 0, ay = 0;
    if (go && !d.fin && t >= d.stun) {
      const m = Math.min(1, Math.hypot(k.x, k.y));
      const boost = t < d.boostUntil ? BOOST_MULT : 1;
      if (m > 0.05) { ax = (k.x / (Math.hypot(k.x, k.y) || 1)) * m * ACCEL * boost; ay = (k.y / (Math.hypot(k.x, k.y) || 1)) * m * ACCEL * boost; }
    }
    d.vx += ax * dt; d.vy += ay * dt;
    const drag = Math.exp(-(d.fin ? 3 : DRAG) * dt);
    d.vx *= drag; d.vy *= drag;
    d.x += d.vx * dt; d.y += d.vy * dt;
    if (d.x < DRONE_R) { d.x = DRONE_R; d.vx = Math.abs(d.vx) * 0.5; }
    if (d.x > W - DRONE_R) { d.x = W - DRONE_R; d.vx = -Math.abs(d.vx) * 0.5; }
    if (d.y < DRONE_R) { d.y = DRONE_R; d.vy = Math.abs(d.vy) * 0.5; }
    if (d.y > H - DRONE_R) { d.y = H - DRONE_R; d.vy = -Math.abs(d.vy) * 0.5; }
    // trees: bounce off and spin out for a moment
    for (const tr of c.trees) {
      const dd = dist(d.x, d.y, tr.x, tr.y), min = tr.r + DRONE_R;
      if (dd < min) {
        const nx = (d.x - tr.x) / (dd || 1), ny = (d.y - tr.y) / (dd || 1);
        d.x = tr.x + nx * min; d.y = tr.y + ny * min;
        const vn = d.vx * nx + d.vy * ny;
        if (vn < 0) { d.vx -= 1.6 * vn * nx; d.vy -= 1.6 * vn * ny; }
        d.vx *= 0.45; d.vy *= 0.45;
        if (t >= d.stun && Math.hypot(d.vx, d.vy) > 40) d.stun = t + STUN_MS;
      }
    }
    // heading follows movement; spinning when stunned
    if (t < d.stun) d.a += dt * 14;
    else if (Math.hypot(d.vx, d.vy) > 30) {
      const want = Math.atan2(d.vy, d.vx);
      let diff = ((want - d.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      d.a += diff * Math.min(1, dt * 14);
    }
    // rings, in order
    if (!d.fin) {
      const gt = c.gates[d.g % 6];
      if (dist(d.x, d.y, gt.x, gt.y) < GATE_R) { d.g++; if (d.g >= total) d.fin = t - sim.s.go; }
    }
  }
  // drones bump each other
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    const dd = dist(a.x, a.y, b.x, b.y), min = DRONE_R * 2;
    if (dd < min && dd > 0) {
      const nx = (b.x - a.x) / dd, ny = (b.y - a.y) / dd, push = (min - dd) / 2;
      a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
      const va = a.vx * nx + a.vy * ny, vb = b.vx * nx + b.vy * ny;
      if (va - vb > 0) { const ex = (va - vb) * 1.1; a.vx -= ex * nx; a.vy -= ex * ny; b.vx += ex * nx; b.vy += ex * ny; }
    }
  }
}

// Standings: finished first (by time), then most rings, then closest to the next ring
function standings(drones, c) {
  return Object.values(drones).sort((a, b) => {
    if (a.fin && b.fin) return a.fin - b.fin;
    if (a.fin || b.fin) return a.fin ? -1 : 1;
    if (a.g !== b.g) return b.g - a.g;
    const ga = c.gates[a.g % 6], gb = c.gates[b.g % 6];
    return dist(a.x, a.y, ga.x, ga.y) - dist(b.x, b.y, gb.x, gb.y);
  });
}

// ---------------- drawing (same on every screen) ----------------
const bgCache = {};
function background(c, key, cw, ch) {
  key = key + ':' + cw;
  if (bgCache.key === key) return bgCache.cv;
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
  const x = cv.getContext('2d');
  x.scale(cw / W, ch / H);
  const grd = x.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, W * 0.7);
  grd.addColorStop(0, '#5fa847'); grd.addColorStop(1, '#3b7a31');
  x.fillStyle = grd; x.fillRect(0, 0, W, H);
  const r = rng(7);
  for (let i = 0; i < 260; i++) { x.fillStyle = r() < 0.5 ? '#ffffff14' : '#00000012'; x.beginPath(); x.arc(r() * W, r() * H, 2 + r() * 6, 0, 7); x.fill(); }
  const L = c.lake;
  x.fillStyle = '#9ed3ff'; x.beginPath(); x.ellipse(L.x, L.y, L.rx + 10, L.ry + 10, 0, 0, 7); x.fill();
  x.fillStyle = '#3d8fd6'; x.beginPath(); x.ellipse(L.x, L.y, L.rx, L.ry, 0, 0, 7); x.fill();
  x.strokeStyle = '#ffffff30'; x.lineWidth = 3;
  for (let i = 0; i < 6; i++) { x.beginPath(); x.ellipse(L.x + (r() - 0.5) * L.rx, L.y + (r() - 0.5) * L.ry, 30 + r() * 30, 6, 0, 0.2, 2.9); x.stroke(); }
  for (const t of c.trees) {
    x.fillStyle = '#00000040'; x.beginPath(); x.ellipse(t.x + 10, t.y + 14, t.r, t.r * 0.8, 0, 0, 7); x.fill();
    x.fillStyle = '#1e5a22'; x.beginPath(); x.arc(t.x, t.y, t.r, 0, 7); x.fill();
    x.fillStyle = '#2f7d33'; x.beginPath(); x.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.65, 0, 7); x.fill();
    x.fillStyle = '#4caf50'; x.beginPath(); x.arc(t.x - t.r * 0.35, t.y - t.r * 0.4, t.r * 0.3, 0, 7); x.fill();
  }
  bgCache.key = key; bgCache.cv = cv;
  return cv;
}

function drawDrone(x, d, color, label, t, mine) {
  x.save();
  x.translate(d.x, d.y);
  x.fillStyle = '#00000045'; x.beginPath(); x.ellipse(8, 14, 20, 12, 0, 0, 7); x.fill();
  if (mine) { x.strokeStyle = '#ffffff'; x.lineWidth = 3; x.beginPath(); x.arc(0, 0, 30, 0, 7); x.stroke(); }
  x.rotate(d.a);
  x.strokeStyle = '#222'; x.lineWidth = 4;
  x.beginPath(); x.moveTo(-13, -13); x.lineTo(13, 13); x.moveTo(13, -13); x.lineTo(-13, 13); x.stroke();
  for (const [ox, oy] of [[13, 13], [13, -13], [-13, 13], [-13, -13]]) {
    x.fillStyle = '#ffffff40'; x.beginPath(); x.arc(ox, oy, 9, 0, 7); x.fill();
    x.strokeStyle = '#333'; x.lineWidth = 2; x.beginPath();
    const s = t / 30 + ox;
    x.moveTo(ox + Math.cos(s) * 9, oy + Math.sin(s) * 9); x.lineTo(ox - Math.cos(s) * 9, oy - Math.sin(s) * 9); x.stroke();
  }
  x.fillStyle = color; x.strokeStyle = '#111'; x.lineWidth = 2;
  x.beginPath(); x.roundRect ? x.roundRect(-9, -7, 18, 14, 4) : x.rect(-9, -7, 18, 14); x.fill(); x.stroke();
  x.fillStyle = '#111'; x.beginPath(); x.arc(9, 0, 3, 0, 7); x.fill(); // camera at the front
  x.restore();
  x.font = '26px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(label.avatar, d.x, d.y - 36);
  if (d.stun) x.fillText('💫', d.x + 22, d.y - 22);
  x.font = 'bold 17px sans-serif'; x.lineWidth = 4; x.strokeStyle = '#000a'; x.fillStyle = color;
  x.strokeText(label.name, d.x, d.y + 36); x.fillText(label.name, d.x, d.y + 36);
}

// list: [{pid, x, y, a, g, stun, fin}]
function draw(cv, s, c, list, players, me, t) {
  const x = cv.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0);
  x.drawImage(background(c, s.race + ':' + s.seed, cv.width, cv.height), 0, 0);
  x.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
  const total = s.laps * 6;
  // rings: show which ones are still needed by anyone
  c.gates.forEach((gt, i) => {
    x.lineWidth = 12; x.strokeStyle = '#00000050'; x.beginPath(); x.arc(gt.x + 5, gt.y + 7, GATE_R, 0, 7); x.stroke();
    x.lineWidth = 10; x.strokeStyle = '#ff9800'; x.beginPath(); x.arc(gt.x, gt.y, GATE_R, 0, 7); x.stroke();
    x.lineWidth = 3; x.strokeStyle = '#fff'; x.beginPath(); x.arc(gt.x, gt.y, GATE_R - 7, 0, 7); x.stroke();
    x.font = 'bold 30px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 5; x.strokeStyle = '#000a'; x.strokeText(String(i + 1), gt.x, gt.y); x.fillStyle = '#fff'; x.fillText(String(i + 1), gt.x, gt.y);
  });
  // a dashed line from each drone to its next ring (only your own on a phone)
  x.setLineDash([14, 12]);
  for (const d of list) {
    if (d.fin || (me && d.pid !== me)) continue;
    const gt = c.gates[d.g % 6], col = COLORS[s.order.indexOf(d.pid) % COLORS.length];
    x.strokeStyle = col; x.globalAlpha = me ? 0.9 : 0.55; x.lineWidth = me ? 5 : 3;
    x.beginPath(); x.moveTo(d.x, d.y); x.lineTo(gt.x, gt.y); x.stroke();
  }
  x.setLineDash([]); x.globalAlpha = 1;
  for (const d of list) {
    const p = players[d.pid] || { name: '?', avatar: '🙂' };
    drawDrone(x, d, COLORS[s.order.indexOf(d.pid) % COLORS.length], p, t, me === d.pid);
  }
  // HUD: timer, standings, countdown
  const el = t - s.go;
  x.font = 'bold 34px sans-serif'; x.textAlign = 'left'; x.textBaseline = 'top'; x.lineWidth = 6; x.strokeStyle = '#000a'; x.fillStyle = '#fff';
  const tm = el > 0 ? `⏱ ${(el / 1000).toFixed(1)}s` : '';
  x.strokeText(tm, 20, 16); x.fillText(tm, 20, 16);
  if (!me) {
    x.font = 'bold 24px sans-serif';
    list.slice(0, 12).forEach((d, i) => {
      const p = players[d.pid] || { name: '?', avatar: '' };
      const txt = `${i + 1}. ${p.avatar} ${p.name}  ${d.fin ? '🏁 ' + (d.fin / 1000).toFixed(1) + 's' : `${Math.min(d.g, total)}/${total}`}`;
      x.textAlign = 'right'; x.fillStyle = COLORS[s.order.indexOf(d.pid) % COLORS.length];
      x.strokeText(txt, W - 20, 16 + i * 32); x.fillText(txt, W - 20, 16 + i * 32);
    });
  }
  if (el < 900) {
    const n = Math.ceil(-el / 1000);
    const txt = el < 0 ? (n > 3 ? 'Get ready!' : String(n)) : 'GO!';
    x.font = `bold ${el < 0 && n <= 3 ? 220 : 150}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 14; x.strokeStyle = '#000b'; x.fillStyle = el < 0 ? '#ffd740' : '#69f0ae';
    x.strokeText(txt, W / 2, H / 2); x.fillText(txt, W / 2, H / 2);
  }
}

// ---------------- the render loop (every device) ----------------
let loop = 0;
const snaps = [];          // [{at, t, d}] received snapshots on non-host devices
let lastSnapT = 0;

function frame(ts) {
  loop = 0;
  const g = G;
  const cv = document.querySelector('canvas.dd-canvas');
  if (!g || !cv || !g.s || g.s.race === undefined) return;
  const s = g.s;
  const players = {};
  (g.players || []).forEach((p) => (players[p.id] = p));
  const t = now();
  let list;
  if (host && sim && sim.race === s.race) {
    const dt = Math.min(0.05, sim.last ? (ts - sim.last) / 1000 : 0.016);
    sim.last = ts;
    if (s.phase !== 'over') step(dt, t);
    list = standings(sim.drones, sim.c);
    // tell the other screens where everyone is (~8 times a second)
    if (t - lastSnapPut > 125 && s.phase !== 'over') {
      lastSnapPut = t;
      const d = {};
      list.forEach((x, i) => (d[x.pid] = [Math.round(x.x), Math.round(x.y), Math.round(x.a * 100), x.g, t < x.stun ? 1 : 0, Math.round(x.fin), i + 1]));
      g.put('dd_snap', { t, r: s.race, d });
    }
    list = list.map((x) => ({ ...x, stun: t < x.stun }));
  } else {
    // other phones: smooth between the last two snapshots
    const c = courseFor(s);
    const b = snaps[snaps.length - 1], a = snaps[snaps.length - 2] || b;
    if (b && b.r === s.race) {
      const span = Math.max(1, b.at - a.at), f = Math.min(1.5, (performance.now() - b.at) / span);
      list = Object.entries(b.d).map(([pid, v]) => {
        const u = (a.d && a.d[pid]) || v;
        return { pid, x: u[0] + (v[0] - u[0]) * f, y: u[1] + (v[1] - u[1]) * f, a: v[2] / 100, g: v[3], stun: !!v[4], fin: v[5], place: v[6] };
      }).sort((p, q) => p.place - q.place);
    } else list = s.order.map((pid, i) => ({ pid, x: c.starts[i].x, y: c.starts[i].y, a: c.starts[i].a, g: 0, fin: 0 }));
  }
  draw(cv, s, courseFor(s), list, players, g.mePlaying ? g.me : null, t);
  loop = requestAnimationFrame(frame);
}
let cCache = null;
function courseFor(s) {
  const k = s.race + ':' + s.seed;
  if (!cCache || cCache.k !== k) cCache = { k, c: course(s.seed, s.trees, s.order.length) };
  return cCache.c;
}

// ---------------- phone controls ----------------
let sendT = 0, pending = null, boostCount = 0, coolUntil = 0, flushT = 0;
const bound = new WeakSet();
function sendCtl(g, x, y, force) {
  const v = { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, b: boostCount };
  ctl[g.me] = v; // the host's own stick works instantly
  pending = v;
  const t = Date.now();
  if (force || t - sendT > 50) { sendT = t; g.put('dd_' + g.me, pending); pending = null; }
  else if (!flushT) flushT = setTimeout(() => { flushT = 0; if (pending) { sendT = Date.now(); g.put('dd_' + g.me, pending); pending = null; } }, 55);
}
function bindPad(root, g) {
  const pad = root.querySelector('.dd-pad');
  if (pad && !bound.has(pad)) {
    bound.add(pad);
    const knob = pad.querySelector('.dd-knob');
    let id = null;
    const move = (e) => {
      const r = pad.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width / 2 - 10;
      let dx = (e.clientX - cx) / R, dy = (e.clientY - cy) / R;
      const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
      knob.style.transform = `translate(${dx * R}px, ${dy * R}px)`;
      sendCtl(G || g, dx, dy);
    };
    pad.addEventListener('pointerdown', (e) => { id = e.pointerId; pad.setPointerCapture(id); move(e); e.preventDefault(); });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    const up = (e) => { if (e.pointerId !== id) return; id = null; knob.style.transform = ''; sendCtl(G || g, 0, 0, true); };
    pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
  }
  const bb = root.querySelector('.dd-boost');
  if (bb && !bound.has(bb)) {
    bound.add(bb);
    bb.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (Date.now() < coolUntil) return;
      boostCount++;
      const cur = ctl[(G || g).me] || { x: 0, y: 0 };
      sendCtl(G || g, cur.x, cur.y, true);
      coolUntil = Date.now() + BOOST_COOLDOWN;
      bb.classList.add('cool');
      setTimeout(() => { const b2 = document.querySelector('.dd-boost'); if (b2) b2.classList.remove('cool'); }, BOOST_COOLDOWN);
    });
  }
  if (bb) bb.classList.toggle('cool', Date.now() < coolUntil);
}

// Stick positions from every phone (the host uses them) and position snapshots from the host (everyone else uses them)
function ingest(g) {
  const ex = g.extra || {};
  for (const [k, v] of Object.entries(ex)) if (k.startsWith('dd_') && k !== 'dd_snap' && v) { const pid = k.slice(3); if (pid !== g.me || !ctl[pid]) ctl[pid] = v; }
  const sn = ex.dd_snap;
  if (sn && sn.t !== lastSnapT) { lastSnapT = sn.t; snaps.push({ at: performance.now(), ...sn }); if (snaps.length > 3) snaps.shift(); }
}
function statusHtml(s, me, snap) {
  const total = s.laps * 6;
  const mine = snap && snap.r === s.race && me ? snap.d?.[me] : null;
  const ord = (n) => ['', '1st', '2nd', '3rd'][n] || n + 'th';
  if (s.phase === 'count') return 'Get ready… thumb on the pad!';
  if (mine && mine[5]) return `🏁 Finished in ${(mine[5] / 1000).toFixed(1)}s · ${ord(mine[6])} place!`;
  if (mine) return `Ring <b>${(mine[3] % 6) + 1}</b> next · ${mine[3]}/${total} done · ${ord(mine[6])} place`;
  return 'GO GO GO!';
}

function howToHtml() {
  return `<div class="sh-how">
    <p><b>🎯 Goal:</b> fly your drone through the orange rings <b>in order</b> (1, 2, 3…) and cross the last ring first.</p>
    <p><b>🕹 Steer:</b> put your thumb on the pad and drag the way you want to fly. Let go to slow down and hover.</p>
    <p><b>🚀 Boost:</b> a burst of speed. It needs a few seconds to recharge.</p>
    <p><b>🌲 Watch out:</b> hit a tree and you spin out for a moment. You can bump other drones out of the way!</p>
    <p class="muted small">Your drone has a white circle around it on your phone, and a dashed line points to your next ring.</p>
  </div>`;
}

function newRace(ctx, s0, order) {
  return { race: (s0.race || 0) + 1, seed: Math.floor(Math.random() * 1e9), laps: s0.laps, trees: s0.trees, order, phase: 'count', go: ctx.now + 7500, fin: {} };
}
function results(s) {
  // final order from the host's live race (finishers by time, then how far everyone got)
  if (sim && sim.race === s.race) return standings(sim.drones, sim.c).map((d) => ({ pid: d.pid, fin: Math.round(d.fin), g: d.g }));
  return s.order.map((pid) => ({ pid, fin: s.fin[pid] || 0, g: s.fin[pid] ? s.laps * 6 : 0 })).sort((a, b) => (a.fin && b.fin ? a.fin - b.fin : a.fin ? -1 : b.fin ? 1 : 0));
}
function endRace(s) {
  s.phase = 'over';
  s.result = results(s);
  const sc = {};
  s.result.forEach((r, i) => (sc[r.pid] = PLACE_POINTS[i] ?? 5));
  return sc;
}

export default {
  id: 'derby',
  name: 'Drone Derby',
  emoji: '🚁',
  blurb: 'A real-time drone race on the TV! Steer with your phone, fly through the rings in order, dodge the trees and bump your rivals.',
  minPlayers: 1,
  setup: [
    { key: 'laps', label: 'Race length', default: '2', options: [['1', '1 lap (6 rings, quick)'], ['2', '2 laps (12 rings)'], ['3', '3 laps (18 rings)']] },
    { key: 'trees', label: 'Trees', default: 'some', options: [['none', 'None (easiest)'], ['some', 'Some'], ['lots', 'Lots (tricky!)']] },
  ],
  howTo: () => howToHtml(),

  init(ctx, st) {
    host = true;
    const laps = Math.max(1, Math.min(3, +st.laps || 2));
    return newRace(ctx, { race: 0, laps, trees: st.trees || 'some' }, ctx.players.map((p) => p.id));
  },

  reduce(ctx, s, from, a) {
    host = true;
    if (a.type === 'again' && ctx.isControl(from) && s.phase === 'over') return { state: newRace(ctx, s, ctx.players.map((p) => p.id)) };
    if (a.type === 'stop' && ctx.isControl(from) && s.phase !== 'over') { const scores = endRace(s); return { state: s, scores }; }
    return null;
  },

  tick(ctx, s) {
    host = true;
    if (s.phase === 'over') return null;
    let changed = false;
    if (s.phase === 'count' && ctx.now >= s.go) { s.phase = 'race'; changed = true; }
    if (sim && sim.race === s.race) {
      s.fin = s.fin || {};
      for (const d of Object.values(sim.drones)) if (d.fin && !s.fin[d.pid]) { s.fin[d.pid] = Math.round(d.fin); changed = true; }
    }
    const fins = Object.values(s.fin || {});
    const racing = s.order.filter((pid) => ctx.isOnline(pid));
    const first = fins.length ? s.go + Math.min(...fins) : 0;
    const allIn = racing.length > 0 && racing.every((pid) => s.fin?.[pid]);
    if (s.phase === 'race' && (allIn || (first && ctx.now > first + GRACE_MS) || ctx.now > s.go + MAX_RACE_MS || !racing.length)) {
      const scores = endRace(s);
      return { state: s, scores };
    }
    return changed ? { state: s } : null;
  },

  after(root, g) {
    const s = g.s;
    if (!s || s.race === undefined) return;
    clockOff = g.now - Date.now();
    const playersList = (G && G.players) || [];
    G = { ...g, players: playersList, mePlaying: s.order.includes(g.me) };
    const listEl = root.querySelector('.dd-canvas');
    if (listEl && listEl.dataset.players) { try { G.players = JSON.parse(listEl.dataset.players); } catch (e) { /* ignore */ } }
    ingest(g);
    // the race on the host
    if (host && (!sim || sim.race !== s.race)) { sim = newSim(s); lastSnapPut = 0; }
    bindPad(root, g);
    if (!loop && listEl) loop = requestAnimationFrame(frame);
  },

  // Called instead of a full redraw when only stick positions / snapshots changed.
  onExtra(root, g) {
    if (!G || !g.s || g.s.race === undefined) return;
    clockOff = g.now - Date.now();
    G = { ...G, ...g, players: G.players, mePlaying: G.mePlaying };
    ingest(g);
    const el = root.querySelector('.dd-status');
    if (el) { const h = statusHtml(g.s, g.me, g.extra?.dd_snap); if (el.innerHTML !== h) el.innerHTML = h; }
  },

  view(v) {
    const { s, me, control, player } = v;
    const playing = me && s.order.includes(me);
    const pl = JSON.stringify(s.order.map((pid) => { const p = player(pid); return { id: pid, name: p ? p.name : '?', avatar: p ? p.avatar : '🙂' }; }));
    const tvSized = !playing;
    const canvas = `<canvas class="dd-canvas ${tvSized ? 'tv' : ''}" width="${tvSized ? 1280 : 800}" height="${tvSized ? 720 : 450}" data-keep data-players="${esc(pl)}"></canvas>`;
    const total = s.laps * 6;

    if (s.phase === 'over') {
      const medals = ['🥇', '🥈', '🥉'];
      const rows = (s.result || []).map((r, i) => `<li><span class="rank">${medals[i] || i + 1}</span>${who(player(r.pid))}<b>${r.fin ? (r.fin / 1000).toFixed(1) + 's' : `${Math.min(r.g, total)}/${total} rings`}</b></li>`).join('');
      return `<h2 class="center">🚁 ${s.result?.[0] ? who(player(s.result[0].pid)) : 'Nobody'} wins the Derby!</h2>
        <div class="card scores"><ol>${rows}</ol></div>` +
        (control ? `<div class="row"><button class="primary" ${act('again')}>🔁 Race again (new course)</button><button class="ghost" ${act('core:end')}>Back to game menu</button></div>` : `<p class="muted center">Waiting for the captain…</p>`);
    }

    const status = playing ? `<p class="center turnmsg mine dd-status">${statusHtml(s, me, v.extra?.dd_snap)}</p>` : '';

    if (!playing) {
      return canvas + (s.phase === 'count' ? `<div class="card sh-tvhow dd-tvhow"><h3>📖 How to play</h3>${howToHtml()}</div>` : '') +
        (control ? `<button class="small ghost" ${act('stop')} data-confirm="Tap again to end the race now">End race</button>` : '');
    }
    return canvas + status +
      `<div class="dd-ctl"><div class="dd-pad" data-keep><div class="dd-knob"></div></div><button class="dd-boost" data-keep>🚀<br>BOOST</button></div>` +
      (s.phase === 'count' ? `<details class="rules" open><summary>📖 How to play</summary>${howToHtml()}</details>` : '') +
      (control ? `<button class="small ghost" ${act('stop')} data-confirm="Tap again to end the race now">End race</button>` : '');
  },
};

export const _test = { course, standings, step: (dt, t) => step(dt, t), setSim: (s) => { sim = newSim(s); return sim; }, ctl };
