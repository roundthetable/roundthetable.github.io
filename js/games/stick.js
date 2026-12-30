import { esc, act, who, shuffle } from '../util.js';

// Stick It!: suction-cup darts tossed down a long table. Two sides, three darts each, thrown in turn.
// Closest dart = 3, any other dart that sticks = 1, touching the target = +1, right on top of it = 10.
// The two sides' points cancel out, and the first side to the goal (21 or 11) wins.
//  - The host works out where every dart ends up; each screen then plays the same throw as an animation.
//  - "fly" waits for that animation, so nothing on screen gives the result away early.

const TW = 180, TL = 1000;              // table: x from -180 to 180, y from 0 (thrower) to 1000 (far end)
const R = 20;                           // radius of a suction cup, and of the target
const START_Y = -60;
const COL = { a: '#2f8fff', b: '#ff5148' };
const DARK = { a: '#1b5cad', b: '#ab2d27' };
const NAME = { a: 'Blue', b: 'Red' };
const PER_SIDE = 3;
const SETTLE = 350, PAUSE = 800, COUNT_MS = 7000, BOT_MS = 1100;
const NOISE = { easy: [125, 46], medium: [68, 27], hard: [32, 13] };
const LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const CPU = 'cpu';
const flip = (side) => (side === 'a' ? 'b' : 'a');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(Math.random() * Math.PI * 2);
const r1 = (v) => Math.round(v * 10) / 10;

// ---------------- rules ----------------
const onTable = (d) => Math.abs(d.x) <= TW && d.y >= 0 && d.y <= TL;

// Where a swipe lands. v = swipe speed in pixels a second, k = sideways lean (dx / dy).
export function landing(v, k) {
  const y = 18.5 * Math.sqrt(clamp(v, 0, 9000));
  return { x: clamp(k, -1.5, 1.5) * (y - START_Y), y };
}

// Land one dart. Returns the new list of darts and what happened: stick | kiss | top | bump | flop | off
export function resolve(darts, target, side, at) {
  const list = darts.map((d) => ({ ...d }));
  const d = { side, x: at.x, y: at.y, st: 'up' };
  if (!onTable(d)) return { darts: list, res: 'off' };
  let res = 'stick';
  const near = list.filter((o) => o.st === 'up').sort((p, q) => dist(p, d) - dist(q, d))[0];
  const gap = near ? dist(near, d) : 999;
  if (near && gap < 2 * R) {
    // hit another dart: knock it away
    let nx = (near.x - d.x) / (gap || 1), ny = (near.y - d.y) / (gap || 1);
    if (gap < 1) { nx = 0; ny = 1; }
    const shove = 34 + 80 * (1 - gap / (2 * R));
    near.x += nx * shove * 0.8; near.y += ny * shove * 0.8 + 14;
    near.top = false;
    if (gap < 9) { d.st = 'down'; d.x -= nx * 46; d.y -= 46; res = 'flop'; } // dead center: yours topples over
    else res = 'bump';
  }
  if (d.st === 'up') {
    const td = dist(d, target);
    if (td < 13 && !list.some((o) => o.top)) { d.x = target.x; d.y = target.y; d.top = true; res = 'top'; }
    else if (td < 2 * R) {
      const nx = td > 0.5 ? (d.x - target.x) / td : 0, ny = td > 0.5 ? (d.y - target.y) / td : -1;
      d.x = target.x + nx * 2 * R; d.y = target.y + ny * 2 * R;
      if (res === 'stick') res = 'kiss';
    }
  }
  list.push(d);
  // nothing may overlap: spread darts apart, and keep them beside the target rather than inside it
  for (let n = 0; n < 6; n++) {
    for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) {
      const p = list[i], q = list[j], g = dist(p, q);
      if (g >= 2 * R) continue;
      const ux = g ? (p.x - q.x) / g : 1, uy = g ? (p.y - q.y) / g : 0, m = 2 * R - g;
      if (p.top) { q.x -= ux * m; q.y -= uy * m; } else if (q.top) { p.x += ux * m; p.y += uy * m; }
      else { p.x += (ux * m) / 2; p.y += (uy * m) / 2; q.x -= (ux * m) / 2; q.y -= (uy * m) / 2; }
    }
    for (const o of list) {
      if (o.top) continue;
      const g = dist(o, target);
      if (g < 2 * R) { const ux = g ? (o.x - target.x) / g : 0, uy = g ? (o.y - target.y) / g : -1; o.x = target.x + ux * 2 * R; o.y = target.y + uy * 2 * R; }
    }
  }
  const kept = list.filter(onTable);
  if (!kept.includes(d)) res = 'off';
  for (const o of kept) { o.x = r1(o.x); o.y = r1(o.y); }
  return { darts: kept, res };
}

// Count a round. Each dart gets pts and a label, then the two sides cancel out.
export function tally(darts, target) {
  const up = darts.filter((d) => d.st === 'up');
  const D = (d) => (d.top ? 0 : dist(d, target));
  const best = up.length ? Math.min(...up.map(D)) : 0;
  const lead = up.filter((d) => D(d) - best < 0.6);
  const tied = lead.some((d) => d.side !== lead[0].side); // equally close: nobody gets the "closest" points
  const rows = darts.map((d) => {
    if (d.st !== 'up') return { side: d.side, pts: 0, why: 'fell over' };
    if (d.top) return { side: d.side, pts: 10, why: 'right on top!' };
    const touch = D(d) <= 2 * R + 1;
    const close = !tied && d === lead[0];
    return { side: d.side, pts: (close ? 3 : 1) + (touch ? 1 : 0), why: [close ? 'closest' : 'stuck', touch ? 'touching' : ''].filter(Boolean).join(' + ') };
  });
  const sum = { a: 0, b: 0 };
  rows.forEach((r) => (sum[r.side] += r.pts));
  const win = sum.a === sum.b ? null : sum.a > sum.b ? 'a' : 'b';
  return { rows, sum, win, net: Math.abs(sum.a - sum.b) };
}

const newTarget = () => ({ x: Math.round((Math.random() - 0.5) * 190), y: Math.round(560 + Math.random() * 290) });

function norm(s) {
  s.darts = s.darts || []; s.score = { a: 0, b: 0, ...s.score }; s.sides = { a: [], b: [], ...s.sides };
  s.at = { a: 0, b: 0, ...s.at }; s.left = { a: 0, b: 0, ...s.left };
  if (s.shot) s.shot.from = s.shot.from || [];
  return s;
}
function makeSides(ctx, st) {
  const ids = shuffle(ctx.players.map((p) => p.id));
  if (st.vs === 'cpu' || ids.length < 2) return { a: ids, b: [CPU] };
  return { a: ids.filter((_, i) => i % 2 === 0), b: ids.filter((_, i) => i % 2) };
}
function fresh(ctx, st) {
  const first = Math.random() < 0.5 ? 'a' : 'b';
  const s = { st: { vs: st.vs === 'cpu' ? 'cpu' : 'auto', level: LEVELS[st.level] ? st.level : 'medium', goal: +st.goal === 11 ? 11 : 21 }, sides: makeSides(ctx, st), score: { a: 0, b: 0 }, at: { a: 0, b: 0 }, round: 0, n: 0, first };
  return newRound(ctx, s);
}
function newRound(ctx, s) {
  s.round++; s.darts = []; s.shot = null; s.count = null;
  s.target = newTarget(); s.left = { a: PER_SIDE, b: PER_SIDE };
  s.phase = 'aim'; s.side = s.first; s.since = ctx.now;
  s.turn = nextUp(ctx, s, s.side);
  return s;
}
// Who throws next for a side: teammates take turns, skipping anyone who has left.
function nextUp(ctx, s, side) {
  const t = s.sides[side];
  for (let i = 0; i < t.length; i++) { const id = t[(s.at[side] + i) % t.length]; if (id === CPU || ctx.isOnline(id)) { s.at[side] = (s.at[side] + i) % t.length; return id; } }
  return t[s.at[side] % t.length];
}
function doThrow(ctx, s, by, at) {
  const { darts, res } = resolve(s.darts, s.target, s.side, at);
  const x = r1(clamp(at.x, -420, 420)), y = r1(clamp(at.y, 30, 1350));
  const dur = Math.round(560 + y * 0.4);
  s.shot = { n: ++s.n, by, side: s.side, at: ctx.now + 150, dur, x, y, res, from: s.darts };
  s.darts = darts;
  s.left[s.side]--;
  s.at[s.side] = (s.at[s.side] + 1) % s.sides[s.side].length;
  s.phase = 'fly'; s.until = s.shot.at + dur + SETTLE + PAUSE;
  return { state: s };
}
function botThrow(ctx, s, by, level) {
  const [ny, nx] = NOISE[level];
  return doThrow(ctx, s, by, { x: s.target.x + gauss() * nx, y: s.target.y + gauss() * ny });
}

function howToHtml() {
  return `<div class="sh-how">
    <p><b>🎯 Goal:</b> stick your suction-cup darts closest to the orange target. First side to the winning score takes it.</p>
    <p><b>👆 Throw:</b> swipe up on the table on your phone. A <b>faster</b> swipe goes farther, and the <b>angle</b> of your swipe is your aim.</p>
    <p><b>🔁 A round:</b> the sides take turns until each has thrown 3 darts. The side that scores throws first next time.</p>
    <p><b>🧮 Points:</b></p><ul>
      <li><b>Closest dart:</b> 3</li><li><b>Any other dart that sticks:</b> 1</li>
      <li><b>Touching the target:</b> +1</li><li><b>Right on top of the target:</b> 10!</li><li><b>Fell over or off the table:</b> 0</li></ul>
    <p><b>➖ They cancel out:</b> if Blue has 5 and Red has 2, Blue scores 3 and Red scores nothing.</p>
    <p class="muted small">You can knock other darts away. New to it? Turn on <b>Easy aim</b> on your phone and your throws steer toward the target.</p>
  </div>`;
}

// ---------------- drawing ----------------
if (typeof document !== 'undefined' && !document.getElementById('stick-css')) {
  const st = document.createElement('style');
  st.id = 'stick-css';
  st.textContent = `
.sk-cv { display: block; width: 100%; height: auto; border-radius: 14px; background: #1a2036; margin: 6px auto; }
html.tv .sk-cv { width: auto; max-width: 100%; height: 64vh; }
.sk-bar { display: grid; grid-template-columns: 1fr auto 1fr; gap: 8px; align-items: center; margin: 6px 0; }
.sk-side { border-radius: 14px; padding: 8px 12px; color: #fff; display: grid; grid-template-columns: 1fr auto; gap: 0 8px; align-items: center; border: 3px solid transparent; min-width: 0; }
.sk-side.a { background: #1b5cad; } .sk-side.b { background: #ab2d27; }
.sk-side.now { border-color: #ffd54a; }
.sk-side b.pts2 { font-size: 2rem; line-height: 1; grid-row: span 2; grid-column: 2; grid-row-start: 1; }
.sk-side .nm { font-size: .85rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 700; }
.sk-side .lf { font-size: .8rem; letter-spacing: 2px; min-height: 1.2em; }
.sk-goal { text-align: center; font-size: .8rem; color: var(--muted); }
.sk-cv.aim { touch-action: none; user-select: none; -webkit-user-select: none; cursor: grab; box-shadow: 0 0 0 4px var(--accent); }
html.tv .sk-cv.intro { height: 42vh; }
.sk-count { list-style: none; margin: 8px 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 4px 12px; }
.sk-count li { display: flex; justify-content: space-between; gap: 6px; border-left: 8px solid; padding: 3px 8px; }
.sk-count li.a { border-color: ${COL.a}; grid-column: 1; } .sk-count li.b { border-color: ${COL.b}; grid-column: 2; }
.sk-count { grid-auto-flow: dense; }
`;
  document.head.appendChild(st);
}

// A camera looking down the table from behind the thrower.
function camera(W, H) {
  const wide = W > H;
  const cy = -470, cz = 640, P = 0.66, sin = Math.sin(P), cos = Math.cos(P);
  const F = wide ? H * 1.42 : H * 1.4, oy = wide ? H * 0.5 : H * 0.49, ox = wide ? W * 0.46 : W * 0.41;
  return (x, y, z = 0) => {
    const ry = y - cy, rz = z - cz;
    const depth = Math.max(60, ry * cos - rz * sin), up = ry * sin + rz * cos;
    const k = F / depth;
    return { x: ox + x * k, y: oy - up * k, k };
  };
}
const poly = (c, pts, fill) => { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.closePath(); c.fillStyle = fill; c.fill(); };
const oval = (c, x, y, rx, ry, fill) => { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); c.fillStyle = fill; c.fill(); };

function drawDart(c, cam, d) {
  const z = d.z || 0, b = cam(d.x, d.y, z + (d.top ? 12 : 0)), k = b.k, col = COL[d.side], dk = DARK[d.side];
  const g = cam(d.x, d.y, 0);
  oval(c, g.x + (3 + z * 0.12) * k, g.y + 3 * k, R * k * 0.95, R * k * 0.55, 'rgba(0,0,0,.33)');
  c.save(); c.translate(b.x, b.y);
  if (d.st === 'down') c.rotate(1.35);
  oval(c, 0, 0, R * k, R * k * 0.56, dk);
  poly(c, [{ x: -R * k * 0.9, y: -2 * k }, { x: -5 * k, y: -22 * k }, { x: 5 * k, y: -22 * k }, { x: R * k * 0.9, y: -2 * k }], col);
  c.fillStyle = dk; c.fillRect(-4.5 * k, -58 * k, 9 * k, 38 * k);
  poly(c, [{ x: 0, y: -44 * k }, { x: -17 * k, y: -62 * k }, { x: -17 * k, y: -90 * k }, { x: 0, y: -76 * k }, { x: 17 * k, y: -90 * k }, { x: 17 * k, y: -62 * k }], col);
  c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2 * k; c.beginPath(); c.moveTo(0, -46 * k); c.lineTo(0, -76 * k); c.stroke();
  c.restore();
}

// Everything on the table at time t (server clock), including a throw in progress.
function scene(s, t) {
  const sh = s.shot;
  if (!sh || (s.phase !== 'fly' && s.phase !== 'count' && s.phase !== 'over')) return { darts: s.darts || [], done: true };
  const e = t - sh.at, land = sh.dur, before = sh.from || [], after = s.darts || [];
  if (e >= land + SETTLE) return { darts: after, done: true };
  if (e < land) {
    const f = clamp(e / land, 0, 1);
    return { darts: before, fly: { side: sh.side, st: 'up', x: sh.x * f, y: START_Y + (sh.y - START_Y) * f, z: 60 * (1 - f) + 4 * 170 * f * (1 - f) }, done: false };
  }
  // just landed: slide everything to where it ends up. A dart that left the table skids away.
  const f = (e - land) / SETTLE, u = 1 - (1 - f) * (1 - f);
  const out = [];
  const rest = after.slice();
  const take = (side, x, y) => { // match each dart to its new spot (nearest one of the same color)
    let bi = -1, bd = 175;
    rest.forEach((q, i) => { const g = Math.hypot(q.x - x, q.y - y); if (q.side === side && g < bd) { bd = g; bi = i; } });
    return bi < 0 ? null : rest.splice(bi, 1)[0];
  };
  const thrownTo = sh.res === 'off' ? null : after[after.length - 1];
  if (thrownTo) rest.splice(rest.indexOf(thrownTo), 1);
  for (const d of before) {
    const q = take(d.side, d.x, d.y);
    if (q) out.push({ ...q, x: d.x + (q.x - d.x) * u, y: d.y + (q.y - d.y) * u });
    else out.push({ ...d, top: false, x: d.x + (d.x < 0 ? -90 : 90) * u, y: d.y + 40 * u, z: -240 * f * f });
  }
  if (thrownTo) out.push({ ...thrownTo, st: f > 0.4 ? thrownTo.st : 'up', x: sh.x + (thrownTo.x - sh.x) * u, y: sh.y + (thrownTo.y - sh.y) * u });
  else out.push({ side: sh.side, st: 'down', x: sh.x * (1 + 0.15 * f), y: sh.y + 60 * f, z: -300 * f * f });
  return { darts: out, done: false };
}

function paint(cv, s, t) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height, wide = W > H, cam = camera(W, H);
  const bg = c.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2a3358'); bg.addColorStop(1, '#141a2e');
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  // table: side, top, boards
  const q = (x, y, z) => cam(x, y, z);
  poly(c, [q(-TW - 14, -40, -34), q(TW + 14, -40, -34), q(TW + 14, -40, 0), q(-TW - 14, -40, 0)], '#4b2c17');
  poly(c, [q(-TW - 14, -40, 0), q(TW + 14, -40, 0), q(TW + 14, TL + 14, 0), q(-TW - 14, TL + 14, 0)], '#6b4122');
  for (let i = 0; i < 6; i++) { const x0 = -TW + i * 60; poly(c, [q(x0, -30), q(x0 + 60, -30), q(x0 + 60, TL), q(x0, TL)], i % 2 ? '#c98d52' : '#d59a5e'); }
  c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 3; c.beginPath(); let p = q(-TW, 60); c.moveTo(p.x, p.y); p = q(TW, 60); c.lineTo(p.x, p.y); c.stroke();
  // target
  const tg = s.target, g = q(tg.x, tg.y);
  for (const [r, a] of [[130, 0.1], [80, 0.14]]) oval(c, g.x, g.y, r * g.k, r * g.k * 0.62, `rgba(255,255,255,${a})`);
  oval(c, g.x, g.y + 3 * g.k, (R + 2) * g.k, (R + 2) * g.k * 0.6, '#9a4a00');
  oval(c, g.x, g.y - 5 * g.k, R * g.k, R * g.k * 0.58, '#ff9d1e'); oval(c, g.x, g.y - 5 * g.k, 8 * g.k, 8 * g.k * 0.58, '#fff3d6');
  const sc = scene(s, t);
  const all = sc.fly ? [...sc.darts, sc.fly] : sc.darts;
  [...all].sort((m, n) => n.y - m.y || (m.z || 0) - (n.z || 0)).forEach((d) => drawDart(c, cam, d));
  // close-up of the target from straight above, so everyone can see who's closest
  const S = wide ? H * 0.46 : W * 0.3, ix = W - S / 2 - (wide ? W * 0.035 : 12), iy = S / 2 + (wide ? H * 0.06 : 12), z = S / 330;
  c.save(); c.beginPath(); c.arc(ix, iy, S / 2, 0, 7); c.fillStyle = '#d59a5e'; c.fill(); c.clip();
  c.translate(ix, iy); c.scale(z, -z); c.translate(-tg.x, -tg.y);
  c.fillStyle = '#20284a'; c.fillRect(-900, -900, 900 - TW, 3000); c.fillRect(TW, -900, 900, 3000); c.fillRect(-900, TL, 1800, 900);
  c.lineWidth = 2; c.strokeStyle = 'rgba(60,30,10,.35)';
  for (const r of [60, 100, 140]) { c.beginPath(); c.arc(tg.x, tg.y, r, 0, 7); c.stroke(); }
  c.beginPath(); c.arc(tg.x, tg.y, R, 0, 7); c.fillStyle = '#ff9d1e'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#9a4a00'; c.stroke();
  for (const d of sc.darts) {
    if (d.z < -5) continue;
    c.beginPath(); c.arc(d.x, d.y, d.top ? R * 0.72 : R - 1, 0, 7); c.fillStyle = d.st === 'up' ? COL[d.side] : 'rgba(120,120,120,.75)'; c.fill(); c.strokeStyle = d.st === 'up' ? '#fff' : DARK[d.side]; c.stroke();
    if (d.st !== 'up') { c.beginPath(); c.moveTo(d.x - 9, d.y - 9); c.lineTo(d.x + 9, d.y + 9); c.moveTo(d.x + 9, d.y - 9); c.lineTo(d.x - 9, d.y + 9); c.stroke(); }
  }
  c.restore();
  c.beginPath(); c.arc(ix, iy, S / 2, 0, 7); c.lineWidth = wide ? 6 : 4; c.strokeStyle = '#fff'; c.stroke();
  // a word about the throw once it has landed
  const sh = s.shot;
  if (sc.done && sh && s.phase === 'fly') {
    const txt = { top: '🎯 ON TOP! 10 points!', kiss: 'Touching the target!', bump: '💥 Knocked one away!', flop: 'Bonk! It fell over', off: 'Off the table!' }[sh.res];
    if (txt) {
      c.font = `900 ${wide ? 64 : 46}px system-ui, sans-serif`; c.textAlign = wide ? 'left' : 'center'; c.textBaseline = 'middle'; c.lineWidth = 10; c.strokeStyle = 'rgba(0,0,0,.75)'; c.lineJoin = 'round';
      const tx = wide ? W * 0.03 : W / 2, ty = wide ? H * 0.12 : H * 0.9;
      c.strokeText(txt, tx, ty, W * 0.94); c.fillStyle = sh.res === 'off' || sh.res === 'flop' ? '#ffb3ab' : '#ffe07a'; c.fillText(txt, tx, ty, W * 0.94);
    }
  }
  return sc.done;
}

let G = null, clockOff = 0, loop = 0;
function frame() {
  loop = 0;
  const cv = document.querySelector('canvas.sk-cv');
  if (!cv || !G || !G.s || !G.s.target) return;
  const done = paint(cv, G.s, Date.now() + clockOff);
  drawSwipe(cv);
  if (!done || trail) loop = requestAnimationFrame(frame);
}

// ---------------- swiping ----------------
let easy = false;
try { easy = localStorage.getItem('rtt-stick-easy') === '1'; } catch { /* storage blocked */ }
const ui = { help: null };
let sentFor = -1;
const bound = new WeakSet();
let trail = null, tip = '';
const canThrow = () => { const s = G?.s; return !!s && s.phase === 'aim' && s.turn === G.me && sentFor !== s.n; };
const kick = () => { if (!loop) loop = requestAnimationFrame(frame); };
function drawSwipe(cv) {
  if (!cv.classList.contains('aim')) return;
  const c = cv.getContext('2d'), k = cv.width / (cv.clientWidth || cv.width), H = cv.height, x0 = cv.width * 0.41;
  if (trail && trail.length > 1) {
    c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 26; c.strokeStyle = 'rgba(255,213,74,.75)';
    c.beginPath(); trail.slice(-14).forEach((p, i) => (i ? c.lineTo(p.lx * k, p.ly * k) : c.moveTo(p.lx * k, p.ly * k))); c.stroke();
  } else if (!trail && canThrow()) {
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const [w, col] of [[30, 'rgba(0,0,0,.45)'], [18, '#ffd54a']]) { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); c.moveTo(x0, H * 0.8); c.lineTo(x0, H * 0.55); c.moveTo(x0 - 44, H * 0.61); c.lineTo(x0, H * 0.55); c.lineTo(x0 + 44, H * 0.61); c.stroke(); }
    c.font = '800 40px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 9; c.strokeStyle = 'rgba(0,0,0,.7)'; c.fillStyle = '#fff';
    const m = tip || 'Swipe up to throw'; c.strokeText(m, x0, H * 0.87); c.fillText(m, x0, H * 0.87);
  }
}
function bindPad(pad) {
  if (!pad || bound.has(pad)) return;
  bound.add(pad);
  let id = null, pts = [];
  const add = (e) => { const r = pad.getBoundingClientRect(); pts.push({ x: e.clientX, y: e.clientY, lx: e.clientX - r.left, ly: e.clientY - r.top, t: performance.now() }); if (pts.length > 60) pts.shift(); trail = pts; kick(); };
  pad.addEventListener('pointerdown', (e) => { if (id !== null || !pad.classList.contains('aim') || !canThrow()) return; id = e.pointerId; pts = []; try { pad.setPointerCapture(id); } catch { /* fine */ } add(e); e.preventDefault(); });
  pad.addEventListener('pointermove', (e) => { if (e.pointerId === id) add(e); });
  const up = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    if (e.type === 'pointercancel') { trail = null; kick(); return; }
    add(e); trail = null;
    // speed over the last bit of the swipe, like a real flick of the wrist
    const last = pts[pts.length - 1];
    const old = pts.find((p) => last.t - p.t <= 130) || pts[0];
    const dx = last.x - old.x, dy = old.y - last.y, ms = Math.max(12, last.t - old.t);
    if (dy < 25) { tip = 'Swipe up, then let go'; return; }
    const g = G;
    if (!g || g.s.phase !== 'aim' || g.s.turn !== g.me || sentFor === g.s.n) return;
    sentFor = g.s.n; tip = '';
    g.send({ type: 'throw', v: Math.round((Math.hypot(dx, dy) / ms) * 1000), k: Math.round((dx / dy) * 1000) / 1000, easy });
    setTimeout(() => { if (G && G.s.n === sentFor) sentFor = -1; }, 4000); // the throw got lost on the way: allow another try
  };
  pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
}

export default {
  id: 'stick',
  name: 'Stick It!',
  emoji: '🎯',
  blurb: 'Suction-cup darts down a long table. Swipe up on your phone to throw, land closest to the target and knock the other side away. Teams, 1-on-1, or against the computer.',
  minPlayers: 1,
  setup: [
    { key: 'vs', label: 'Who plays who', default: 'auto', options: [['auto', 'Two sides (alone = against the computer)'], ['cpu', 'All of us against the computer']] },
    { key: 'level', label: 'Computer skill (if it plays)', default: 'medium', options: [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']] },
    { key: 'goal', label: 'Play to', default: '21', options: [['21', '21 points (the usual)'], ['11', '11 points (quick)']] },
  ],
  howTo: () => howToHtml(),

  init(ctx, st) { return fresh(ctx, st); },

  reduce(ctx, s, from, a) {
    norm(s);
    if (a.type === 'again' && s.phase === 'over' && ctx.isControl(from)) return { state: fresh(ctx, s.st) };
    if (a.type === 'next' && s.phase === 'count' && ctx.isControl(from)) return { state: newRound(ctx, s) };
    if (a.type === 'skip' && s.phase === 'aim' && s.turn !== CPU && ctx.isControl(from)) return botThrow(ctx, s, s.turn, 'easy');
    if (a.type === 'throw' && s.phase === 'aim' && from === s.turn && Number.isFinite(a.v) && Number.isFinite(a.k)) {
      const at = landing(a.v, a.k);
      if (a.easy) { at.x = s.target.x + (at.x - s.target.x) * 0.4; at.y = s.target.y + (at.y - s.target.y) * 0.4; }
      return doThrow(ctx, s, from, at);
    }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    if (s.phase === 'aim') {
      if (s.turn === CPU) return ctx.now - s.since > BOT_MS ? botThrow(ctx, s, CPU, s.st.level) : null;
      if (ctx.isOnline(s.turn)) return null;
      const id = nextUp(ctx, s, s.side); // the thrower left: a teammate steps in, or the throw is made for them
      if (id !== s.turn) { s.turn = id; s.since = ctx.now; return { state: s }; }
      return ctx.players.length && ctx.now - s.since > 4000 ? botThrow(ctx, s, s.turn, 'easy') : null;
    }
    if (s.phase === 'fly' && ctx.now >= s.until) {
      if (s.left.a + s.left.b > 0) {
        s.side = s.left[flip(s.side)] > 0 ? flip(s.side) : s.side;
        s.phase = 'aim'; s.since = ctx.now; s.turn = nextUp(ctx, s, s.side);
        return { state: s };
      }
      const c = tally(s.darts, s.target);
      s.count = c;
      if (c.win) { s.score[c.win] += c.net; s.first = c.win; } else s.first = flip(s.first);
      if (c.win && s.score[c.win] >= s.st.goal) {
        s.phase = 'over'; s.winner = c.win;
        const scores = {};
        for (const k of ['a', 'b']) for (const id of s.sides[k]) if (id !== CPU) scores[id] = k === c.win ? 50 : 20;
        return { state: s, scores };
      }
      s.phase = 'count'; s.until = ctx.now + COUNT_MS;
      return { state: s };
    }
    if (s.phase === 'count' && ctx.now >= s.until && ctx.players.length) return { state: newRound(ctx, s) };
    return null;
  },

  after(root, g) {
    G = g; clockOff = g.now - Date.now();
    bindPad(root.querySelector('.sk-cv'));
    if (!loop) loop = requestAnimationFrame(frame);
  },

  view(v) {
    const { s, me, control } = v;
    norm(s);
    const P = (id) => (id === CPU ? { name: `Computer (${LEVELS[s.st.level]})`, avatar: '🤖' } : v.player(id));
    const nm = (id) => { const p = P(id); return p ? `${p.avatar} ${esc(p.name)}` : 'Someone'; };
    const mySide = me && (s.sides.a.includes(me) ? 'a' : s.sides.b.includes(me) ? 'b' : null);
    const live = s.phase === 'aim' || s.phase === 'fly';
    const sideBox = (k) => `<div class="sk-side ${k} ${live && s.side === k ? 'now' : ''}"><span class="nm">${s.sides[k].map(nm).join(', ')}</span><b class="pts2">${s.score[k]}</b><span class="lf">${NAME[k]}${mySide === k ? ' (you)' : ''} ${live ? '●'.repeat(s.left[k]) + '○'.repeat(PER_SIDE - s.left[k]) : ''}</span></div>`;
    const bar = `<div class="sk-bar">${sideBox('a')}<div class="sk-goal">Round ${s.round}<br>to <b>${s.st.goal}</b></div>${sideBox('b')}</div>`;
    const mine = s.phase === 'aim' && s.turn === me && !!me;
    const intro = !me && s.round === 1 && s.n === 0;
    const canvas = `<canvas class="sk-cv ${mine ? 'aim' : ''} ${intro ? 'intro' : ''}" width="${me ? 900 : 1440}" height="${me ? 900 : 810}" data-keep></canvas>`;
    const c = s.count;
    const count = c ? `<div class="card"><h3 class="center">${c.win ? `${NAME[c.win]} scores ${c.net}!` : 'All even: no points this round'}</h3>
      <ul class="sk-count">${['a', 'b'].map((k) => c.rows?.filter((r) => r.side === k).map((r) => `<li class="${k}"><span>${r.why}</span><b>${r.pts}</b></li>`).join('') || '').join('')}</ul>
      <p class="center muted">${NAME.a} ${c.sum.a} − ${NAME.b} ${c.sum.b}</p></div>` : '';

    if (s.phase === 'over') {
      return `<h2 class="center">🎯 ${s.sides[s.winner].map(nm).join(', ')} ${s.sides[s.winner].length > 1 ? 'win' : 'wins'}!</h2>` + bar + canvas + (me ? count : '') +
        (control ? `<div class="row"><button class="primary" ${act('again')}>🔁 Play again${s.sides.a.length + s.sides.b.length > 2 ? ' (mix the teams)' : ''}</button><button class="ghost" ${act('core:end')}>Back to game menu</button></div>` : '<p class="muted center">Waiting for the captain…</p>');
    }
    if (s.phase === 'count') {
      return bar + canvas + count + (control ? `<button class="${me ? 'big primary' : 'small ghost'}" ${act('next')}>Next round</button>` : '<p class="muted center">Next round in a moment…</p>');
    }
    const status = s.phase === 'fly' ? `<p class="center turnmsg">${nm(s.shot.by)} throws…</p>`
      : mine ? '<p class="center turnmsg mine">👉 Your throw! Faster swipe = farther</p>' : `<p class="center turnmsg">${nm(s.turn)} is up${s.turn === CPU ? ' 🤔' : ''}</p>`;
    const skip = control && s.phase === 'aim' && s.turn !== CPU && s.turn !== me ? `<button class="small ghost" ${act('skip')}>Throw for ${nm(s.turn)}</button>` : '';
    if (!me) return bar + status + canvas + (intro ? `<div class="card sh-tvhow">${howToHtml()}</div>` : '') + skip;
    const open = ui.help ?? false;
    const opts = mySide ? `<div class="row"><button class="small ${easy ? 'primary' : 'ghost'}" data-g="easy">${easy ? '✓ ' : ''}Easy aim</button><button class="small ghost" data-g="help" data-open="${open ? 1 : 0}">📖 ${open ? 'Hide the rules' : 'How to play'}</button></div>` : '';
    return bar + status + canvas + opts + (open ? `<div class="card">${howToHtml()}</div>` : '') + skip;
  },

  local(d) {
    if (d.g === 'help') ui.help = d.open !== '1';
    if (d.g === 'easy') { easy = !easy; try { localStorage.setItem('rtt-stick-easy', easy ? '1' : '0'); } catch { /* storage blocked */ } }
  },
};
