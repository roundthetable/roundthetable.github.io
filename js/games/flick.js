import { esc, act, who } from '../util.js';
import { HOLES } from '../data/flick-holes.js';

// Flick Nine: finger mini golf. Pull back on your phone, let go, and the ball rolls on every screen.
//  - The host works out each whole shot the moment it is taken (simulate) and stores only its start and result.
//    Every screen runs the same calculation and plays it back on the shared clock, so windmills and loons line up.
//  - Balls don't bump each other, so everyone can putt at the same time.

const W = 1600, H = 900, R = 14, CUP = 27;
const DT = 1 / 120, VMAX = 1500, SINK = 720;
const GRASS = [330, 0.55], SAND = [1500, 1.6], ICE = [95, 0.18];   // [slowing down, drag]
const MAX_STROKES = 8, CARD_MS = 11000, LEAD = 180, BOT_MS = 1300;
const PLACE_POINTS = [50, 30, 20, 10];
const CPU = 'cpu';
const LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const NOISE = { easy: [0.13, 0.2], medium: [0.055, 0.1], hard: [0.018, 0.04] };
const COLORS = ['#ffffff', '#ff5252', '#40c4ff', '#ffd740', '#e040fb', '#ff9100', '#18ffff', '#ff80ab', '#b2ff59', '#8c9eff', '#ffab40', '#d7ccc8'];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const r1 = (v) => Math.round(v * 10) / 10;
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(Math.random() * Math.PI * 2);

// ---------------- the course ----------------
// Our own sine, made only of plain arithmetic, so every phone and TV gets exactly the same answer.
function sin1(turns) {
  let x = turns - Math.floor(turns);
  let sg = 1;
  if (x >= 0.5) { x -= 0.5; sg = -1; }
  if (x > 0.25) x = 0.5 - x;
  const a = x * 6.283185307179586, b = a * a;
  return sg * a * (1 - (b / 6) * (1 - (b / 20) * (1 - (b / 42) * (1 - b / 72))));
}
const cos1 = (turns) => sin1(turns + 0.25);
const moverAt = (m, t) => { const k = sin1(t / m.period); return { x: m.x + (m.dx || 0) * k, y: m.y + (m.dy || 0) * k }; };
const armTurn = (m, t, i) => t / m.period + i / m.arms;

function inZone(z, x, y) {
  if (z.oval) { const a = (x - z.x - z.w / 2) / (z.w / 2), b = (y - z.y - z.h / 2) / (z.h / 2); return a * a + b * b < 1; }
  return x > z.x && x < z.x + z.w && y > z.y && y < z.y + z.h;
}
const edges = (pts) => pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; return [p[0], p[1], q[0], q[1]]; });
const wallsOf = (h) => h._w || (Object.defineProperty(h, '_w', { value: [h.out, ...(h.blocks || [])].flatMap(edges) }), h._w);

// Roll one shot to the end. t0 = shared clock when it starts (moving things depend on it).
// Returns {path: [x, y, x, y…] at 60 per second, dur, out: stop | cup | water | loon, x, y}
export function simulate(h, x, y, vx, vy, t0) {
  const walls = wallsOf(h), path = [x, y];
  let out = 'stop', n = 0, warped = 0;
  const bounce = (nx, ny, e, mvx = 0, mvy = 0) => {
    const vn = (vx - mvx) * nx + (vy - mvy) * ny;
    if (vn < 0) { vx -= (1 + e) * vn * nx; vy -= (1 + e) * vn * ny; }
  };
  const hitCircle = (cx, cy, r, e, mvx, mvy) => {
    const dx = x - cx, dy = y - cy, d = Math.sqrt(dx * dx + dy * dy);
    if (d >= r + R) return false;
    const nx = d ? dx / d : 1, ny = d ? dy / d : 0;
    x = cx + nx * (r + R); y = cy + ny * (r + R);
    bounce(nx, ny, e, mvx, mvy);
    return true;
  };
  const hitSeg = (ax, ay, bx, by, pad, e, mv) => {
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const f = l ? clamp(((x - ax) * dx + (y - ay) * dy) / l, 0, 1) : 0;
    const px = ax + f * dx, py = ay + f * dy, qx = x - px, qy = y - py, d = Math.sqrt(qx * qx + qy * qy);
    if (d >= pad || !d) return;
    const nx = qx / d, ny = qy / d;
    x = px + nx * pad; y = py + ny * pad;
    if (mv) bounce(nx, ny, e, mv(px, py)[0], mv(px, py)[1]); else bounce(nx, ny, e);
  };
  for (; n < 120 * 14; n++) {
    const t = t0 + n * DT * 1000;
    let f = GRASS;
    for (const z of h.zones || []) if (inZone(z, x, y)) {
      if (z.k === 'sand') f = SAND; else if (z.k === 'ice') f = ICE;
      else if (z.k === 'slope') { vx += z.ax * DT; vy += z.ay * DT; }
      else if (z.k === 'water') out = 'water';
    }
    if (out === 'water') break;
    let sp = Math.sqrt(vx * vx + vy * vy);
    const ns = Math.max(0, sp - f[0] * DT) * (1 - f[1] * DT);
    if (sp > 0) { vx *= ns / sp; vy *= ns / sp; }
    sp = ns;
    // the cup: drops in unless it's flying over; the lip pulls slow balls in
    const cx = h.cup[0] - x, cy = h.cup[1] - y, cd = Math.sqrt(cx * cx + cy * cy);
    if (cd < CUP && sp < SINK) { x = h.cup[0]; y = h.cup[1]; out = 'cup'; break; }
    if (sp < 5) {
      const onHill = (h.zones || []).some((z) => z.k === 'slope' && inZone(z, x, y) && Math.abs(z.ax) + Math.abs(z.ay) > f[0]);
      if (!onHill) break;
    }
    x += vx * DT; y += vy * DT;
    if (warped > 0) warped--;
    else for (const w of h.warp || []) {
      const dx = x - w.x, dy = y - w.y;
      if (dx * dx + dy * dy < 30 * 30 && sp < 1100) { x = w.tx; y = w.ty; vx = w.vx; vy = w.vy; warped = 60; path.push(NaN, NaN); break; }
    }
    for (const w of walls) hitSeg(w[0], w[1], w[2], w[3], R + 3, 0.72);
    for (const b of h.round || []) hitCircle(b.x, b.y, b.r, 0.9);
    for (const m of h.movers || []) {
      if (m.k === 'spin') {
        const om = 6.283185307179586 / (m.period / 1000);
        for (let i = 0; i < m.arms; i++) {
          const a = armTurn(m, t, i);
          hitSeg(m.x, m.y, m.x + cos1(a) * m.len, m.y + sin1(a) * m.len, R + m.w, 0.7, (px, py) => [-(py - m.y) * om, (px - m.x) * om]);
        }
      } else {
        const p = moverAt(m, t), q = moverAt(m, t + 8);
        const hit = hitCircle(p.x, p.y, m.r, 0.8, (q.x - p.x) * 125, (q.y - p.y) * 125);
        if (hit && m.k === 'loon') { out = 'loon'; path.push(x, y); x = m.nx; y = m.ny; break; }
      }
    }
    if (out === 'loon') break;
    if (n % 2) path.push(x, y);
  }
  path.push(x, y);
  return { path, dur: Math.round(n * DT * 1000) + (out === 'loon' ? 900 : out === 'stop' ? 0 : 450), roll: n * DT * 1000, out, x: r1(x), y: r1(y) };
}

// How far each spot is from the cup, walking around walls and water (the computer uses this to plan).
const GRID = 40, GX = W / GRID, GY = Math.ceil(H / GRID);
const inside = (pts, x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if ((pts[i][1] > y) !== (pts[j][1] > y) && x < ((pts[j][0] - pts[i][0]) * (y - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]) c = !c; return c; };
function fieldOf(h) {
  if (h._f) return h._f;
  const f = new Array(GX * GY).fill(1e9), ok = [];
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const x = (i + 0.5) * GRID, y = (j + 0.5) * GRID;
    ok.push(inside(h.out, x, y) && !(h.blocks || []).some((b) => inside(b, x, y)) && !(h.zones || []).some((z) => z.k === 'water' && inZone(z, x, y)) && !(h.round || []).some((b) => Math.hypot(b.x - x, b.y - y) < b.r));
  }
  const at = (x, y) => clamp(Math.floor(y / GRID), 0, GY - 1) * GX + clamp(Math.floor(x / GRID), 0, GX - 1);
  const q = [at(...h.cup)]; f[q[0]] = 0;
  while (q.length) {
    const c = q.shift(), i = c % GX, j = Math.floor(c / GX);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const u = i + a, v = j + b, k = v * GX + u;
      if (u < 0 || v < 0 || u >= GX || v >= GY || !ok[k]) continue;
      const d = f[c] + GRID * (a && b ? 1.414 : 1);
      if (d < f[k] - 0.01) { f[k] = d; q.push(k); }
    }
  }
  Object.defineProperty(h, '_f', { value: (x, y) => Math.min(f[at(x, y)], 5000) });
  return h._f;
}
export function botShot(h, x, y, t0, level) {
  const far = fieldOf(h);
  const direct = Math.atan2(h.cup[1] - y, h.cup[0] - x);
  let best = null;
  for (let i = 0; i < 36; i++) for (const p of [0.25, 0.42, 0.6, 0.78, 0.96]) {
    const a = direct + (i / 36) * Math.PI * 2;
    const r = simulate(h, x, y, Math.cos(a) * p * VMAX, Math.sin(a) * p * VMAX, t0);
    const cost = r.out === 'cup' ? -200 + p : r.out === 'water' ? 9000 : r.out === 'loon' ? 8000 : far(r.x, r.y) + (Math.hypot(r.x - h.cup[0], r.y - h.cup[1])) * 0.05;
    if (!best || cost < best.cost) best = { cost, a, p };
  }
  const [na, np] = NOISE[level] || NOISE.medium;
  const a = best.a + gauss() * na, p = clamp(best.p * (1 + gauss() * np), 0.08, 1);
  return { vx: Math.round(Math.cos(a) * p * VMAX), vy: Math.round(Math.sin(a) * p * VMAX) };
}

// ---------------- rules ----------------
const holeOf = (s) => HOLES[(s.holes || [0])[s.h || 0]];
function norm(s) {
  s.h = s.h || 0; s.order = s.order || []; s.p = s.p || {};
  for (const id of s.order) { const p = (s.p[id] = s.p[id] || {}); p.card = p.card || {}; p.k = p.k || 0; }
  return s;
}
const here = (ctx, id) => id === CPU || ctx.isOnline(id);
const total = (s, id) => Object.values(s.p[id].card || {}).reduce((a, b) => a + b, 0);
const ranked = (s) => [...s.order].sort((a, b) => total(s, a) - total(s, b));

function teeUp(ctx, s) {
  const h = holeOf(s);
  for (const id of s.order) { const p = s.p[id]; Object.assign(p, { x: h.tee[0], y: h.tee[1], k: 0, done: false, shot: null, wait: ctx.now, note: null }); }
  s.phase = 'play';
  const n = s.order.length;
  s.turn = null;
  if (s.mode === 'turns') { s.turn = s.order[s.h % n]; if (!here(ctx, s.turn)) nextTurn(ctx, s); }
  return s;
}
function nextTurn(ctx, s) {
  const n = s.order.length, i = s.order.indexOf(s.turn);
  for (let k = 1; k <= n; k++) { const id = s.order[(i + k) % n]; if (here(ctx, id) && !s.p[id].done) { s.turn = id; s.p[id].wait = ctx.now; return; } }
}
function shoot(ctx, s, id, vx, vy) {
  const p = s.p[id], h = holeOf(s), at = ctx.now + LEAD;
  const r = simulate(h, p.x, p.y, vx, vy, at);
  s.n = (s.n || 0) + 1;
  p.shot = { n: s.n, at, dur: r.dur, x: p.x, y: p.y, vx, vy, out: r.out, ex: r.x, ey: r.y };
  p.k++; p.note = null;
}
// Finish any shot whose ball has stopped rolling.
function settle(ctx, s) {
  let changed = false;
  for (const id of s.order) {
    const p = s.p[id], sh = p.shot;
    if (!sh || sh.ok || ctx.now < sh.at + sh.dur) continue;
    changed = true; sh.ok = true; p.wait = ctx.now;
    if (sh.out === 'water') { p.k++; p.note = 'water'; } // splash: one extra stroke, play again from the same spot
    else { p.x = sh.ex; p.y = sh.ey; if (sh.out === 'loon') p.note = 'loon'; }
    if (sh.out === 'cup') { p.done = true; p.note = 'cup'; }
    else if (p.k >= MAX_STROKES) { p.k = MAX_STROKES; p.done = true; p.note = 'max'; }
    if (p.done) p.card['h' + s.h] = Math.min(p.k, MAX_STROKES);
    if (s.mode === 'turns' && s.turn === id) nextTurn(ctx, s);
  }
  return changed;
}
const moving = (p) => !!(p.shot && !p.shot.ok);
function closeHole(ctx, s) {
  for (const id of s.order) { const p = s.p[id]; if (!p.done) { p.done = true; p.shot = null; p.note = 'max'; p.card['h' + s.h] = MAX_STROKES; } }
  s.phase = 'card'; s.until = ctx.now + CARD_MS; s.turn = null;
}
function nextHole(ctx, s) {
  if (s.h + 1 < s.holes.length) { s.h++; return { state: teeUp(ctx, s) }; }
  s.phase = 'over';
  const scores = {}, people = ranked(s).filter((id) => id !== CPU);
  people.forEach((id) => { const place = people.filter((o) => total(s, o) < total(s, id)).length; scores[id] = PLACE_POINTS[place] ?? 5; });
  return { state: s, scores };
}
function fresh(ctx, st) {
  const order = ctx.players.map((p) => p.id);
  const cpu = st.cpu === 'auto' || !st.cpu ? (order.length === 1 ? 'medium' : '') : LEVELS[st.cpu] ? st.cpu : '';
  if (cpu) order.push(CPU);
  const all = HOLES.map((_, i) => i);
  const holes = st.len === '3' ? [0, 3, 4] : st.len === '5' ? [0, 1, 3, 4, 6] : all;
  const s = { st: { ...st }, mode: st.mode === 'turns' ? 'turns' : 'together', level: cpu || null, holes, h: 0, order, p: {}, n: 0 };
  for (const id of order) s.p[id] = { card: {} };
  return teeUp(ctx, s);
}

function howToHtml(mode) {
  return `<div class="sh-how">
    <p><b>⛳ Goal:</b> get your ball in the cup in as few flicks as you can. Lowest total wins.</p>
    <p><b>👆 Flick:</b> put your finger anywhere on the course on your phone, <b>pull back</b>, and let go, like a slingshot. The farther you pull, the harder it goes. Slide back to where you started to cancel.</p>
    <p><b>👥 Together:</b> ${mode === 'turns' ? 'players take turns, one flick at a time.' : 'everyone plays the hole at the same time, and balls roll right through each other.'}</p>
    <p><b>⚠ Watch for:</b></p><ul><li><b>Sand</b> slows you way down, and <b>ice</b> hardly slows you at all.</li><li><b>Water</b> costs 1 extra stroke, and you play from where you were.</li><li><b>The loon</b> carries your ball back to its nest.</li><li>After <b>${MAX_STROKES} strokes</b> you pick up and move on.</li></ul>
    <p class="muted small">Turn on <b>Easy aim</b> on your phone to see where the ball will bounce.</p>
  </div>`;
}

// ---------------- drawing ----------------
if (typeof document !== 'undefined' && !document.getElementById('flick-css')) {
  const st = document.createElement('style');
  st.id = 'flick-css';
  st.textContent = `
.fn-cv { display: block; width: 100%; height: auto; border-radius: 14px; background: #2f6b3a; margin: 6px auto; }
.fn-cv.aim { touch-action: none; cursor: crosshair; user-select: none; -webkit-user-select: none; }
html.tv .fn-cv { width: auto; max-width: 100%; height: 66vh; }
html.tv .fn-cv.intro { height: 46vh; }
.fn-head { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; margin: 6px 0 0; } .fn-head b { font-size: 1.15rem; }
.fn-strip { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; margin: 8px 0; }
.fn-chip { display: flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; background: var(--card); border: 2px solid transparent; font-size: .95rem; }
.fn-chip.now { border-color: var(--accent); } .fn-chip.off { opacity: .5; }
.fn-chip i { width: 14px; height: 14px; border-radius: 50%; border: 1px solid #0008; flex: none; }
.fn-tbl { width: 100%; border-collapse: collapse; font-size: .85rem; } .fn-tbl th, .fn-tbl td { padding: 6px 3px; text-align: center; border-bottom: 1px solid var(--line); }
.fn-tbl td:first-child, .fn-tbl th:first-child { text-align: left; max-width: 8.5em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fn-tbl .cur { background: var(--sel); } .fn-tbl .low { color: var(--good); font-weight: 800; } .fn-tbl .tot { font-weight: 900; font-size: 1.05rem; }
html.tv .fn-tbl { font-size: 1.05rem; }
`;
  document.head.appendChild(st);
}

const trace = (c, pts) => { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.closePath(); };
const picture = (c, e, x, y, size) => { c.font = `${size}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText(e, x, y + size * 0.05); };
const bgs = {};
function background(h, i) {
  if (bgs[i]) return bgs[i];
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = '#2f6b3a'; c.fillRect(0, 0, W, H);
  let sd = 11 + i;
  const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 420; n++) { c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.07)'; c.beginPath(); c.arc(rnd() * W, rnd() * H, 3 + rnd() * 9, 0, 7); c.fill(); }
  c.save(); trace(c, h.out); c.fillStyle = '#62b552'; c.fill(); c.clip();
  for (let x = 0; x < W; x += 160) { c.fillStyle = 'rgba(255,255,255,.06)'; c.fillRect(x, 0, 80, H); }
  for (const z of h.zones || []) {
    c.fillStyle = { sand: '#e6cf94', ice: '#cdeefb', water: '#2d7fd0', slope: '#4c9c40' }[z.k];
    if (z.oval) { c.beginPath(); c.ellipse(z.x + z.w / 2, z.y + z.h / 2, z.w / 2, z.h / 2, 0, 0, 7); c.fill(); c.lineWidth = 8; c.strokeStyle = '#e6cf94'; c.stroke(); } else c.fillRect(z.x, z.y, z.w, z.h);
    if (z.k === 'sand') for (let n = 0; n < 70; n++) { c.fillStyle = '#c9ad69'; c.fillRect(z.x + rnd() * z.w, z.y + rnd() * z.h, 4, 4); }
    if (z.k === 'ice') { c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 4; for (let n = 0; n < 12; n++) { const x = z.x + rnd() * z.w * 0.8, y = z.y + rnd() * z.h * 0.9; c.beginPath(); c.moveTo(x, y + 26); c.lineTo(x + 44, y); c.stroke(); } }
    if (z.k === 'water') { c.strokeStyle = 'rgba(255,255,255,.4)'; c.lineWidth = 5; for (let n = 0; n < 9; n++) { const x = z.x + z.w * (0.2 + rnd() * 0.55), y = z.y + z.h * (0.2 + rnd() * 0.6); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 14, y - 12, x + 28, y); c.quadraticCurveTo(x + 42, y + 12, x + 56, y); c.stroke(); } }
    if (z.k === 'slope') { c.strokeStyle = 'rgba(255,255,255,.65)'; c.lineWidth = 7; const s = Math.sign(z.ay || 1); for (let x = z.x + 60; x < z.x + z.w - 30; x += 90) for (let y = z.y + 45; y < z.y + z.h - 10; y += 60) { c.beginPath(); c.moveTo(x - 18, y - 10 * s); c.lineTo(x, y + 8 * s); c.lineTo(x + 18, y - 10 * s); c.stroke(); } }
  }
  for (const w of h.warp || []) for (const [x, y, main] of [[w.x, w.y, 1], [w.tx, w.ty, 0]]) {
    c.beginPath(); c.arc(x, y, 38, 0, 7); c.fillStyle = '#f2fbff'; c.fill(); c.beginPath(); c.arc(x, y, 28, 0, 7); c.fillStyle = main ? '#0d3f66' : '#3f86b5'; c.fill();
    if (main) picture(c, '🎣', x + 40, y - 44, 52);
  }
  for (const m of h.movers || []) if (m.k === 'loon') { c.beginPath(); c.ellipse(m.nx, m.ny, 50, 34, 0, 0, 7); c.fillStyle = '#8b6b3e'; c.fill(); c.beginPath(); c.ellipse(m.nx, m.ny, 34, 21, 0, 0, 7); c.fillStyle = '#5f4726'; c.fill(); }
  c.beginPath(); c.arc(h.tee[0], h.tee[1], 30, 0, 7); c.fillStyle = 'rgba(255,255,255,.28)'; c.fill();
  c.restore();
  c.lineJoin = 'round';
  for (const b of h.blocks || []) { trace(c, b); c.fillStyle = '#8a5a33'; c.fill(); }
  for (const b of [h.out, ...(h.blocks || [])]) { trace(c, b); c.lineWidth = 16; c.strokeStyle = '#5b371b'; c.stroke(); c.lineWidth = 8; c.strokeStyle = '#a8713f'; c.stroke(); }
  for (const b of h.round || []) {
    c.beginPath(); c.arc(b.x + 5, b.y + 8, b.r, 0, 7); c.fillStyle = 'rgba(0,0,0,.28)'; c.fill();
    c.beginPath(); c.arc(b.x, b.y, b.r, 0, 7); c.fillStyle = b.col || '#2f7d3a'; c.fill(); c.lineWidth = 5; c.strokeStyle = 'rgba(255,255,255,.75)'; c.stroke();
    picture(c, b.e, b.x, b.y, b.r * 1.35);
  }
  // cup
  const [cx, cy] = h.cup;
  c.beginPath(); c.arc(cx, cy, CUP + 4, 0, 7); c.fillStyle = 'rgba(255,255,255,.8)'; c.fill(); c.beginPath(); c.arc(cx, cy, CUP, 0, 7); c.fillStyle = '#10241a'; c.fill();
  return (bgs[i] = cv);
}
function drawLoon(c, x, y) {
  const oval = (a, b, rx, ry, col) => { c.beginPath(); c.ellipse(a, b, rx, ry, 0, 0, 7); c.fillStyle = col; c.fill(); };
  oval(x + 4, y + 10, 40, 24, 'rgba(0,0,0,.28)'); oval(x, y, 40, 25, '#1b1f27'); oval(x, y + 13, 30, 10, '#f3f3f0');
  for (const [a, b] of [[-20, -6], [-8, -11], [4, -7], [16, -11], [-14, 3], [0, 4], [14, 2]]) oval(x + a, y + b, 3, 3, '#fff');
  c.fillStyle = '#1b1f27'; c.fillRect(x + 24, y - 34, 11, 26); oval(x + 32, y - 36, 13, 11, '#1b1f27'); c.fillStyle = '#fff'; c.fillRect(x + 24, y - 20, 11, 5);
  c.beginPath(); c.moveTo(x + 42, y - 41); c.lineTo(x + 66, y - 35); c.lineTo(x + 42, y - 31); c.fillStyle = '#3a3f48'; c.fill(); oval(x + 35, y - 38, 3, 3, '#e33');
}
function drawMovers(c, h, t) {
  for (const m of h.movers || []) {
    if (m.k === 'spin') {
      c.lineCap = 'round';
      for (let i = 0; i < m.arms; i++) {
        const a = armTurn(m, t, i), x = m.x + cos1(a) * m.len, y = m.y + sin1(a) * m.len;
        c.lineWidth = m.w * 2 + 6; c.strokeStyle = '#5b1d17'; c.beginPath(); c.moveTo(m.x, m.y); c.lineTo(x, y); c.stroke();
        c.lineWidth = m.w * 2; c.strokeStyle = '#d4483b'; c.beginPath(); c.moveTo(m.x, m.y); c.lineTo(x, y); c.stroke();
        c.lineWidth = 5; c.strokeStyle = '#fff'; c.setLineDash([12, 18]); c.beginPath(); c.moveTo(m.x, m.y); c.lineTo(x, y); c.stroke(); c.setLineDash([]);
      }
      c.beginPath(); c.arc(m.x, m.y, 26, 0, 7); c.fillStyle = '#ffe2b0'; c.fill(); c.lineWidth = 5; c.strokeStyle = '#5b1d17'; c.stroke(); picture(c, '🪓', m.x, m.y, 32);
      c.lineCap = 'butt';
    } else {
      const p = moverAt(m, t);
      if (m.k === 'loon') drawLoon(c, p.x, p.y);
      else { c.beginPath(); c.arc(p.x, p.y, m.r, 0, 7); c.fillStyle = m.col; c.fill(); c.lineWidth = 6; c.strokeStyle = '#fff'; c.stroke(); picture(c, m.e, p.x, p.y, m.r * 1.25); }
    }
  }
}

const sims = new Map(); // finished calculations, so each shot is only worked out once per screen
function simFor(h, id, sh) {
  const k = id + ':' + sh.n + ':' + sh.at;
  if (!sims.has(k)) { if (sims.size > 40) sims.clear(); sims.set(k, simulate(h, sh.x, sh.y, sh.vx, sh.vy, sh.at)); }
  return sims.get(k);
}
function ballAt(h, id, p, t) {
  const sh = p.shot;
  if (!sh || sh.ok || t < sh.at) return { x: p.x, y: p.y };
  const r = simFor(h, id, sh), e = t - sh.at;
  if (e >= r.roll) {
    const f = clamp((e - r.roll) / Math.max(1, sh.dur - r.roll), 0, 1);
    if (sh.out === 'cup') return { x: sh.ex, y: sh.ey, size: 1 - f };
    if (sh.out === 'water') return { x: r.x, y: r.y, size: 1 - f, splash: f };
    if (sh.out === 'loon') { const n = r.path.length, a = r.path[n - 4], b = r.path[n - 3]; return { x: a + (sh.ex - a) * f, y: b + (sh.ey - b) * f - 160 * f * (1 - f), loon: 1 }; }
    return { x: sh.ex, y: sh.ey };
  }
  const i = Math.min(Math.floor((e / 1000) * 60), r.path.length / 2 - 1), f = (e / 1000) * 60 - i, a = r.path;
  let x = a[i * 2], y = a[i * 2 + 1];
  if (Number.isNaN(x)) return { x: a[i * 2 + 2], y: a[i * 2 + 3], size: 0.3 };
  const u = a[i * 2 + 2], v = a[i * 2 + 3];
  if (u !== undefined && !Number.isNaN(u)) { x += (u - x) * clamp(f, 0, 1); y += (v - y) * clamp(f, 0, 1); }
  return { x, y };
}

let G = null, info = { names: {}, me: null }, clockOff = 0, loop = 0, drag = null, view = null, shotFor = null;
let easy = false;
try { easy = localStorage.getItem('rtt-flick-easy') === '1'; } catch { /* storage blocked */ }
const ui = { help: null };

function drawAim(c, h, p, vx, vy, t, guide) {
  const sp = Math.hypot(vx, vy); if (sp < 60) return;
  const f = sp / VMAX;
  if (guide) {
    const r = simulate(h, p.x, p.y, vx, vy, t + 350), n = Math.min(r.path.length / 2, 70);
    c.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 4; i < n; i += 4) if (!Number.isNaN(r.path[i * 2])) { c.beginPath(); c.arc(r.path[i * 2], r.path[i * 2 + 1], 6 - (i / n) * 3, 0, 7); c.fill(); }
  }
  const L = 60 + 190 * f, ux = vx / sp, uy = vy / sp, x = p.x + ux * L, y = p.y + uy * L;
  const col = `hsl(${120 - 120 * f}, 95%, 52%)`;
  c.lineCap = 'round'; c.lineWidth = 17; c.strokeStyle = 'rgba(0,0,0,.55)'; c.beginPath(); c.moveTo(p.x + ux * 24, p.y + uy * 24); c.lineTo(x, y); c.stroke();
  c.lineWidth = 11; c.strokeStyle = col; c.beginPath(); c.moveTo(p.x + ux * 24, p.y + uy * 24); c.lineTo(x, y); c.stroke(); c.lineCap = 'butt';
  c.beginPath(); c.moveTo(x + ux * 28, y + uy * 28); c.lineTo(x - uy * 19, y + ux * 19); c.lineTo(x + uy * 19, y - ux * 19); c.closePath(); c.fillStyle = col; c.fill(); c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.6)'; c.stroke();
}

// The whole hole, in course coordinates (used for the TV, the phone's close-up and its little map)
function drawCourse(c, s, h, t, small) {
  c.drawImage(background(h, s.holes[s.h]), 0, 0);
  drawMovers(c, h, t);
  const [fx, fy] = h.cup;
  const balls = s.order.map((id, i) => ({ id, i, p: s.p[id], b: ballAt(h, id, s.p[id], t) })).filter((o) => !(o.p.done && !moving(o.p)));
  balls.sort((a, b) => (a.id === info.me) - (b.id === info.me));
  for (const o of balls) {
    const { b, p } = o, mine = o.id === info.me, z = b.size ?? 1;
    if (b.splash !== undefined) { c.lineWidth = 6; c.strokeStyle = `rgba(255,255,255,${1 - b.splash})`; for (const r of [20, 44]) { c.beginPath(); c.arc(b.x, b.y, r + 50 * b.splash, 0, 7); c.stroke(); } }
    if (!moving(p) && !small) {
      const a = mine && drag ? drag : G.extra?.['fn_' + o.id];
      if (a && s.phase === 'play' && (a.vx || a.vy) && (mine || a.n === (s.n || 0) || a.k === p.k)) drawAim(c, h, p, a.vx, a.vy, t, mine && easy);
    }
    if (b.loon) drawLoon(c, b.x, b.y - 26);
    c.beginPath(); c.ellipse(b.x + 4, b.y + 6, R * z, R * z, 0, 0, 7); c.fillStyle = 'rgba(0,0,0,.35)'; c.fill();
    if (mine && !small && !moving(p)) { c.beginPath(); c.arc(b.x, b.y, R + 9, 0, 7); c.lineWidth = 4; c.strokeStyle = 'rgba(255,255,255,.9)'; c.stroke(); }
    c.beginPath(); c.arc(b.x, b.y, (small ? R * 2 : R) * z, 0, 7); c.fillStyle = COLORS[o.i % COLORS.length]; c.fill(); c.lineWidth = small ? 7 : 3; c.strokeStyle = '#1c1c1c'; c.stroke();
    if (!small && !mine) { const nm = info.names[o.id]; const me2 = s.p[info.me]; if (nm && !(me2 && Math.abs(me2.x - b.x) + Math.abs(me2.y - b.y) < 12)) { picture(c, nm[0], b.x, b.y - 38, 34); } }
  }
  // flag on top, so it's always easy to find
  c.lineWidth = 6; c.strokeStyle = '#f5f5f5'; c.beginPath(); c.moveTo(fx, fy); c.lineTo(fx, fy - 92); c.stroke();
  c.beginPath(); c.moveTo(fx + 2, fy - 94); c.lineTo(fx + 58, fy - 74); c.lineTo(fx + 2, fy - 54); c.closePath(); c.fillStyle = '#ff3d3d'; c.fill();
}

function frame() {
  loop = 0;
  const cv = document.querySelector('canvas.fn-cv');
  if (!cv || !G || !G.s || !G.s.holes) return;
  loop = requestAnimationFrame(frame);
  const s = G.s, h = holeOf(s), t = Date.now() + clockOff, c = cv.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0);
  const p = info.me && s.p[info.me];
  if (!cv.classList.contains('aim') || !p) { view = null; c.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0); drawCourse(c, s, h, t); return; }
  // phone: a close-up that follows my ball and leans toward the cup, plus a little map
  const b = ballAt(h, info.me, p, t), span = 820, vh = (span * cv.height) / cv.width;
  const dx = h.cup[0] - b.x, dy = h.cup[1] - b.y, d = Math.hypot(dx, dy) || 1, lean = Math.min(d / 2, 230);
  const want = { x: clamp(b.x + (dx / d) * lean, span / 2, W - span / 2), y: clamp(b.y + (dy / d) * lean, vh / 2, H - vh / 2) };
  if (!view || view.h !== s.h) view = { ...want, h: s.h };
  if (!drag) { view.x += (want.x - view.x) * 0.12; view.y += (want.y - view.y) * 0.12; }
  const k = cv.width / span;
  c.setTransform(k, 0, 0, k, cv.width / 2 - view.x * k, cv.height / 2 - view.y * k);
  drawCourse(c, s, h, t);
  const mw = cv.width * 0.32, mh = (mw * H) / W;
  if (!drag && !moving(p) && (!view.map || view.k !== p.k)) { // put the little map in whichever corner hides the least
    const w = mw / k, hh = mh / k, L = want.x - span / 2, T = want.y - vh / 2;
    const things = [[b.x, b.y, 9], [...h.cup, 6], ...(h.movers || []).map((m) => [m.nx ? m.x - m.dx : m.x, m.y, 4]), ...(h.warp || []).flatMap((q) => [[q.x, q.y, 5], [q.tx, q.ty, 2]]), ...(h.round || []).map((q) => [q.x, q.y, 1])];
    view.map = [[1, 0], [0, 0], [1, 1], [0, 1]].map(([a, d2]) => { const x = L + a * (span - w), y = T + d2 * (vh - hh); return { a, b: d2, bad: things.reduce((n, q) => n + (q[0] > x - 60 && q[0] < x + w + 60 && q[1] > y - 60 && q[1] < y + hh + 60 ? q[2] : 0), 0) }; }).sort((m, n) => m.bad - n.bad)[0];
    view.k = p.k;
  }
  const mx = view.map?.a ? cv.width - mw - 12 : 12, my = view.map?.b ? cv.height - mh - 12 : 12;
  c.setTransform(mw / W, 0, 0, mw / W, mx, my);
  drawCourse(c, s, h, t, true);
  c.lineWidth = 14; c.strokeStyle = 'rgba(255,255,255,.85)'; c.strokeRect(view.x - span / 2, view.y - vh / 2, span, vh);
  c.setTransform(1, 0, 0, 1, 0, 0); c.lineWidth = 4; c.strokeStyle = '#fff'; c.strokeRect(mx, my, mw, mh);
}

// ---------------- pulling back ----------------
const bound = new WeakSet();
const canShoot = () => { const s = G?.s, p = s && info.me && s.p[info.me]; return !!p && s.phase === 'play' && !p.done && !moving(p) && (s.mode !== 'turns' || s.turn === info.me) && shotFor !== `${s.h}:${p.k}`; };
let aimSent = 0;
function bindAim(cv) {
  if (!cv || bound.has(cv)) return;
  bound.add(cv);
  let id = null, sx = 0, sy = 0;
  const share = (v) => G && G.put('fn_' + info.me, v); // lets the TV show my arrow while I aim
  cv.addEventListener('pointerdown', (e) => {
    if (id !== null || !cv.classList.contains('aim') || !canShoot()) return;
    id = e.pointerId; sx = e.clientX; sy = e.clientY; drag = { vx: 0, vy: 0 };
    try { cv.setPointerCapture(id); } catch { /* fine */ }
    e.preventDefault();
  });
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const full = Math.min(170, cv.clientWidth * 0.42), dx = sx - e.clientX, dy = sy - e.clientY, d = Math.hypot(dx, dy) || 1, f = Math.min(1, d / full);
    drag = f < 0.07 ? { vx: 0, vy: 0 } : { vx: Math.round((dx / d) * f * VMAX), vy: Math.round((dy / d) * f * VMAX) };
    if (Date.now() - aimSent > 110) { aimSent = Date.now(); share({ ...drag, k: G.s.p[info.me]?.k || 0 }); }
  });
  const up = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    const a = drag; drag = null;
    share(null);
    if (e.type === 'pointercancel' || !a || (!a.vx && !a.vy) || !canShoot()) return;
    const key = `${G.s.h}:${G.s.p[info.me].k}`;
    shotFor = key;
    G.send({ type: 'flick', vx: a.vx, vy: a.vy, k: G.s.p[info.me].k });
    setTimeout(() => { if (shotFor === key) shotFor = null; }, 4000); // it got lost on the way: allow another try
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
}

const vsPar = (n) => (n === 0 ? 'even par' : n > 0 ? `${n} over par` : `${-n} under par`);
const cheer = (k, par) => (k === 1 ? '🏆 HOLE IN ONE!' : k <= par - 2 ? '🦅 Eagle!' : k === par - 1 ? '🐦 Birdie!' : k === par ? '👍 Par' : `In the cup in ${k}`);

export default {
  id: 'flick',
  name: 'Flick Nine',
  emoji: '⛳',
  blurb: 'Finger mini golf, Minnesota style. Pull back on your phone and let go. Nine holes with ice, a windmill, a snowplow and a loon that steals your ball.',
  minPlayers: 1,
  setup: [
    { key: 'len', label: 'How many holes', default: '9', options: [['9', 'All 9 holes'], ['5', '5 holes'], ['3', '3 holes (quick)']] },
    { key: 'mode', label: 'How to play', default: 'together', options: [['together', 'Everyone at once (fastest)'], ['turns', 'Take turns, one flick at a time']] },
    { key: 'cpu', label: 'Computer golfer', default: 'auto', options: [['auto', "Only if I'm playing alone"], ['none', 'None'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']] },
  ],
  howTo: (st) => howToHtml(st.mode),

  init(ctx, st) { return fresh(ctx, st); },

  reduce(ctx, s, from, a) {
    norm(s);
    const settled = s.phase === 'play' && settle(ctx, s);
    const same = settled ? { state: s } : null;
    if (a.type === 'again' && s.phase === 'over' && ctx.isControl(from)) return { state: fresh(ctx, s.st || {}) };
    if (a.type === 'next' && s.phase === 'card' && ctx.isControl(from)) return nextHole(ctx, s);
    if (a.type === 'skip' && s.phase === 'play' && ctx.isControl(from)) { closeHole(ctx, s); return { state: s }; }
    if (a.type === 'flick' && s.phase === 'play') {
      const p = s.p[from];
      if (!p || p.done || moving(p) || a.k !== p.k || (s.mode === 'turns' && s.turn !== from)) return same;
      let { vx, vy } = a;
      if (!Number.isFinite(vx) || !Number.isFinite(vy)) return same;
      const sp = Math.hypot(vx, vy);
      if (sp < 40) return same;
      if (sp > VMAX) { vx *= VMAX / sp; vy *= VMAX / sp; }
      shoot(ctx, s, from, Math.round(vx), Math.round(vy));
      return { state: s };
    }
    return same;
  },

  tick(ctx, s) {
    norm(s);
    if (s.phase === 'card') return ctx.now >= s.until && ctx.players.length ? nextHole(ctx, s) : null;
    if (s.phase !== 'play') return null;
    let changed = settle(ctx, s);
    const ids = s.order.filter((id) => here(ctx, id));
    if (ids.some((id) => id !== CPU) && ids.every((id) => s.p[id].done)) { closeHole(ctx, s); return { state: s }; }
    if (s.mode === 'turns' && (!here(ctx, s.turn) || s.p[s.turn].done) && !moving(s.p[s.turn])) { const was = s.turn; nextTurn(ctx, s); if (s.turn !== was) changed = true; }
    const c = s.p[CPU];
    if (c && !c.done && !moving(c) && (s.mode !== 'turns' || s.turn === CPU) && ctx.now - (c.wait || 0) > BOT_MS) {
      const v = botShot(holeOf(s), c.x, c.y, ctx.now + LEAD, s.level);
      shoot(ctx, s, CPU, v.vx, v.vy);
      changed = true;
    }
    return changed ? { state: s } : null;
  },

  after(root, g) {
    const cv = root.querySelector('.fn-cv');
    G = g; clockOff = g.now - Date.now();
    if (cv) { try { info = { names: JSON.parse(cv.dataset.names || '{}'), me: g.s.p?.[g.me] ? g.me : null }; } catch { /* keep the old names */ } }
    bindAim(cv);
    const s = g.s;
    if (s.phase === 'over' && s.holes?.length === 9 && s.p?.[g.me]) { try { const n = total(s, g.me), b = +localStorage.getItem('flickBest') || 999; if (n < b) localStorage.setItem('flickBest', String(n)); } catch { /* storage blocked */ } }
    if (!loop && cv) loop = requestAnimationFrame(frame);
  },
  // Only someone's aim arrow changed: no need to redraw the page.
  onExtra(root, g) { if (G) { G = { ...G, ...g }; clockOff = g.now - Date.now(); } },

  view(v) {
    const { s, me, control } = v;
    norm(s);
    const h = holeOf(s), playing = me && s.p[me] && s.order.includes(me), p = playing ? s.p[me] : null;
    const P = (id) => (id === CPU ? { name: `Computer (${LEVELS[s.level] || 'Medium'})`, avatar: '🤖' } : v.player(id) || { name: 'Someone', avatar: '🙂' });
    const names = JSON.stringify(Object.fromEntries(s.order.map((id) => [id, [P(id).avatar, P(id).name]])));
    const active = playing && s.phase === 'play' && !(p.done && !moving(p));
    const intro = !me && s.h === 0 && !s.n;
    const canvas = `<canvas class="fn-cv ${active ? 'aim' : ''} ${intro ? 'intro' : ''}" width="${active ? 860 : 1280}" height="${active ? 800 : 720}" data-keep data-names="${esc(names)}"></canvas>`;
    const parSoFar = (n) => s.holes.slice(0, n).reduce((a, i) => a + HOLES[i].par, 0);

    const table = () => {
      const shown = s.holes.map((_, i) => i);
      return `<div class="card"><table class="fn-tbl"><tr><th>Hole</th>${shown.map((i) => `<th class="${s.phase === 'card' && i === s.h ? 'cur' : ''}">${i + 1}</th>`).join('')}<th>Total</th></tr>
        <tr class="muted"><td>Par</td>${shown.map((i) => `<td>${HOLES[s.holes[i]].par}</td>`).join('')}<td>${parSoFar(s.holes.length)}</td></tr>
        ${ranked(s).map((id) => `<tr><td>${P(id).avatar} ${esc(P(id).name)}</td>${shown.map((i) => { const k = s.p[id].card['h' + i]; return `<td class="${s.phase === 'card' && i === s.h ? 'cur' : ''} ${k && k < HOLES[s.holes[i]].par ? 'low' : ''}">${k || ''}</td>`; }).join('')}<td class="tot">${total(s, id)}</td></tr>`).join('')}</table></div>`;
    };
    if (s.phase === 'over') {
      const r = ranked(s), top = r.filter((id) => total(s, id) === total(s, r[0]));
      let best = 0; try { best = +localStorage.getItem('flickBest') || 0; } catch { /* storage blocked */ }
      const mine = playing ? total(s, me) : 0;
      return `<h2 class="center">⛳ ${top.map((id) => who(P(id))).join(' and ')} ${top.length > 1 ? 'tie for the win' : 'wins'}!</h2>` + table() +
        (playing ? `<p class="center">You finished ${mine}, ${vsPar(mine - parSoFar(s.holes.length))}.${s.holes.length === 9 ? (!best || mine <= best ? ' 🏆 Your best round on this device!' : ` Your best on this device: ${best}.`) : ''}</p>` : '') +
        (control ? `<div class="row"><button class="primary" ${act('again')}>🔁 Play again</button><button class="ghost" ${act('core:end')}>Back to game menu</button></div>` : '<p class="muted center">Waiting for the captain…</p>');
    }
    const head = `<div class="fn-head"><b>${s.h + 1}. ${esc(h.name)}</b><span class="muted">Par ${h.par} · hole ${s.h + 1} of ${s.holes.length}</span></div>`;
    if (s.phase === 'card') {
      const k = playing && p.card['h' + s.h];
      return head + (k ? `<p class="center turnmsg mine">${p.note === 'max' ? `Picked up at ${MAX_STROKES}. On to the next one!` : cheer(k, h.par)}</p>` : '') + table() +
        (control ? `<button class="${me ? 'big primary' : 'small ghost'}" ${act('next')}>${s.h + 1 < s.holes.length ? 'Next hole' : 'See the final results'}</button>` : '<p class="muted center">Moving on in a moment…</p>');
    }
    const strip = `<div class="fn-strip">${s.order.map((id, i) => { const q = s.p[id]; return `<span class="fn-chip ${s.turn === id ? 'now' : ''} ${id === CPU || v.isOnline(id) ? '' : 'off'}"><i style="background:${COLORS[i % COLORS.length]}"></i>${P(id).avatar} ${esc(P(id).name)} <b>${q.done && !moving(q) ? '✓ ' : ''}${q.k}</b></span>`; }).join('')}</div>`;
    const skip = control ? `<button class="small ghost" ${act('skip')} data-confirm="Tap again: anyone not done gets ${MAX_STROKES}">Finish this hole now</button>` : '';
    if (!playing) {
      const st = s.mode === 'turns' ? `<p class="center turnmsg">${who(P(s.turn))} is up</p>` : '';
      return head + `<p class="muted center">${esc(h.tip)}</p>` + st + canvas + strip + (intro ? `<div class="card sh-tvhow">${howToHtml(s.mode)}</div>` : '') + skip;
    }
    const myGo = !p.done && (s.mode !== 'turns' || s.turn === me);
    const note = p.note === 'water' ? '💦 Splash! One extra stroke. ' : p.note === 'loon' ? '🐦 The loon took your ball to its nest! ' : '';
    const status = moving(p) ? '<p class="center turnmsg">Rolling…</p>'
      : p.done ? `<p class="center turnmsg mine">${p.note === 'max' ? `Picked up at ${MAX_STROKES}` : cheer(p.k, h.par)} · waiting for the others…</p>`
      : myGo ? `<p class="center turnmsg mine">${note}${p.k ? `Stroke ${p.k + 1}: pull` : '👉 Pull'} back and let go</p>`
      : `<p class="center turnmsg">${note}${who(P(s.turn))} is up</p>`;
    const open = ui.help ?? false;
    return head + `<p class="muted center">${esc(h.tip)}</p>` + canvas + status +
      `<div class="row"><button class="small ${easy ? 'primary' : 'ghost'}" data-g="easy">${easy ? '✓ ' : ''}Easy aim</button><button class="small ghost" data-g="help" data-open="${open ? 1 : 0}">📖 ${open ? 'Hide the rules' : 'How to play'}</button></div>` +
      (open ? `<div class="card">${howToHtml(s.mode)}</div>` : '') + strip + skip;
  },

  local(d) {
    if (d.g === 'help') ui.help = d.open !== '1';
    if (d.g === 'easy') { easy = !easy; try { localStorage.setItem('rtt-flick-easy', easy ? '1' : '0'); } catch { /* storage blocked */ } }
  },
};
