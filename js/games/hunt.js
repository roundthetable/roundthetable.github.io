import { esc, act, who, shuffle, scoreList } from '../util.js';
import { THEMES } from '../data/hunt-scenes.js';

// Scavenger Hunt: a busy drawn scene full of objects and a list of things to find.
// Race: whoever taps an item first gets the point. Team: everyone hunts the same list together.
// The scene is built from a random number (the "seed"), so every phone and the TV draw exactly
// the same picture without sending it around. Nothing waits on the host's timer.

const W = 1200, H = 900;
const DIFF = {
  easy: { decoys: 70, size: [50, 66], rot: 15, gap: 95, op: [1, 1], flip: 0 },
  normal: { decoys: 125, size: [36, 50], rot: 35, gap: 85, op: [0.9, 1], flip: 0.25 },
  hard: { decoys: 180, size: [27, 38], rot: 65, gap: 70, op: [0.72, 0.95], flip: 0.4 },
};

if (typeof document !== 'undefined' && !document.getElementById('hunt-css')) {
  const st = document.createElement('style');
  st.id = 'hunt-css';
  st.textContent = `
.hs-head { display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: baseline; justify-content: space-between; margin: 4px 0; }
.hs-last { text-align: center; margin: 4px 0; min-height: 1.4em; }
.hs-list { display: flex; flex-wrap: wrap; gap: 5px; justify-content: center; margin: 6px 0; }
.hs-item { border: 2px solid var(--line); border-radius: 999px; padding: 3px 10px; font-weight: 700; background: var(--card, transparent); }
.hs-item i { font-style: normal; margin-right: 4px; }
.hs-item.got { opacity: .55; text-decoration: line-through; border-style: dashed; }
.hs-item small { text-decoration: none; display: inline-block; font-weight: 500; }
.hs-tools { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; justify-content: center; margin: 6px 0; }
.hs-tools button { min-width: 3em; margin: 0; }
.hs-msg { font-weight: 700; }
.hs-scroll { overflow: auto; max-height: 64vh; border-radius: 12px; border: 3px solid var(--line); touch-action: pan-x pan-y; -webkit-overflow-scrolling: touch; background: #222; }
.hs-svg { display: block; width: 100%; height: auto; user-select: none; -webkit-user-select: none; cursor: crosshair; }
.hs-svg text { font-family: "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif; text-anchor: middle; }
.hs-svg .hs-tag { font-family: system-ui, sans-serif; font-weight: 800; font-size: 26px; fill: #fff; stroke: #000; stroke-width: 5px; paint-order: stroke; }
body.tv .hs { display: grid; grid-template-columns: 1fr minmax(15em, 24%); gap: 0 1.4vw; align-items: start; }
body.tv #hs-head, body.tv #hs-last { grid-column: 1 / -1; }
body.tv #hs-scroll { grid-column: 1; grid-row: 3 / span 3; max-height: none; overflow: hidden; }
body.tv .hs-svg { max-height: 74vh; }
body.tv #hs-list { grid-column: 2; display: grid; grid-template-columns: 1fr 1fr; align-content: start; gap: .6vh .4vw; font-size: min(1.05em, 2.6vh); }
body.tv #hs-list .hs-item { padding: .4vh .6vw; }
body.tv #hs-tools { display: none; }
body.tv #hs-bottom { grid-column: 2; }`;
  document.head.append(st);
}

// ---------------- building a scene (same result on every device) ----------------
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
let cache = { key: '', sc: null };
export function buildScene(theme, seed, n, diff) {
  const key = [theme, seed, n, diff].join('|');
  if (cache.key === key) return cache.sc;
  const th = THEMES[theme] || THEMES[0], cfg = DIFF[diff] || DIFF.normal, r = rng(seed);
  const between = (a, b) => a + r() * (b - a);
  // pick the items to find
  const idx = th.items.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  const want = idx.slice(0, Math.min(n, idx.length - 8));
  const rest = idx.slice(want.length);
  const targets = [];
  for (const i of want) {
    const s = between(...cfg.size);
    let x = 0, y = 0;
    for (let tries = 0; tries < 300; tries++) {
      x = between(45, W - 45); y = between(50, H - 45);
      if (targets.every((t) => Math.hypot(t.x - x, t.y - y) >= cfg.gap)) break;
    }
    targets.push({ e: th.items[i][0], name: th.items[i][1], x, y, s, rot: between(-cfg.rot, cfg.rot), f: r() < cfg.flip ? -1 : 1, o: between(...cfg.op) });
  }
  const under = [], over = [];
  for (let k = 0; k < cfg.decoys; k++) {
    const i = rest[Math.floor(r() * rest.length)];
    const d = { e: th.items[i][0], x: between(10, W - 10), y: between(15, H - 10), s: between(26, 78), rot: between(-50, 50), f: r() < 0.3 ? -1 : 1, o: 1 };
    // some clutter sits on top, but never right over the middle of something you need to find
    if (r() < 0.3 && targets.every((t) => Math.hypot(t.x - d.x, t.y - d.y) > t.s * 0.55 + d.s * 0.4)) over.push(d); else under.push(d);
  }
  cache = { key, sc: { th, targets, under, over } };
  return cache.sc;
}
const sceneOf = (s) => buildScene(s.theme, s.seed, s.n, s.diff);
const obj = (o) => `<text transform="translate(${o.x.toFixed(1)} ${o.y.toFixed(1)}) rotate(${o.rot.toFixed(1)})${o.f < 0 ? ' scale(-1 1)' : ''}" font-size="${o.s.toFixed(1)}" y="${(o.s * 0.36).toFixed(1)}"${o.o < 1 ? ` opacity="${o.o.toFixed(2)}"` : ''}>${o.e}</text>`;
function sceneSVG(s) {
  const sc = sceneOf(s);
  return `<svg class="hs-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${sc.th.bg('hs' + s.round + '-')}`
    + `<g>${sc.under.map(obj).join('')}${sc.targets.map(obj).join('')}${sc.over.map(obj).join('')}</g><g class="hs-marks"></g><g class="hs-fx"></g></svg>`;
}

// ---------------- game rules (run by the host) ----------------
function norm(s) { s.found = s.found || {}; s.scores = s.scores || {}; s.themes = s.themes || [0]; return s; }
const foundCount = (s) => Object.keys(s.found).length;
function startScene(s) {
  s.theme = s.themes[s.round % s.themes.length];
  s.seed = 1 + Math.floor(Math.random() * 2e9);
  s.found = {}; s.last = null; s.phase = 'hunt'; s.round++;
}
function finishScene(s) { s.phase = s.round >= s.rounds ? 'over' : 'done'; }
function nightScores(ctx, s) {
  const ids = [...new Set([...(ctx.players || []).map((p) => p.id), ...Object.keys(s.scores)])];
  if (s.mode === 'team') return Object.fromEntries(ids.map((id) => [id, 30]));
  ids.sort((a, b) => (s.scores[b] || 0) - (s.scores[a] || 0));
  let rank = 0;
  return Object.fromEntries(ids.map((id, i) => { if (i && (s.scores[id] || 0) !== (s.scores[ids[i - 1]] || 0)) rank = i; return [id, [50, 30, 20][rank] ?? 10]; }));
}

// ---------------- this device only ----------------
const L = { z: 1, misses: [], lock: 0, hint: null, hintUsed: '', zoomTo: null };
let cur = { s: null, g: null };
let nameOf = () => 'Someone';

export default {
  id: 'hunt',
  name: 'Scavenger Hunt',
  emoji: '🔍',
  blurb: 'A busy picture packed with stuff, and a list of things to find. Race to tap them first, or hunt together as a team.',
  minPlayers: 1,
  setup: [
    { key: 'mode', label: 'How to play?', default: 'race', options: [['race', 'Race: first to tap an item gets the point'], ['team', 'Team: everyone hunts together']] },
    { key: 'n', label: 'Things to find', default: '12', options: [['8', '8 per picture'], ['12', '12 per picture'], ['16', '16 per picture']] },
    { key: 'rounds', label: 'How many pictures?', default: '3', options: [['1', '1 picture'], ['3', '3 pictures'], ['5', '5 pictures']] },
    { key: 'diff', label: 'How hard?', default: 'normal', options: [['easy', 'Easy: bigger things, pictures in the list'], ['normal', 'Normal'], ['hard', 'Hard: tiny, tilted and buried']] },
  ],

  init(ctx, st) {
    const s = { mode: st.mode === 'team' ? 'team' : 'race', n: +st.n || 12, rounds: +st.rounds || 3, diff: DIFF[st.diff] ? st.diff : 'normal', themes: shuffle([...THEMES.keys()]), round: 0, scores: {} };
    norm(s); startScene(s);
    return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (a.type === 'find' && s.phase === 'hunt') {
      const i = Math.floor(+a.i), key = 'k' + i;
      if (s.found[key]) return null; // someone beat you to it
      const t = sceneOf(s).targets[i];
      if (!t || Math.hypot(t.x - +a.x, t.y - +a.y) > t.s * 0.6 + 70) return null;
      s.found[key] = from;
      s.scores[from] = (s.scores[from] || 0) + 1;
      s.last = { p: from, i };
      if (foundCount(s) >= sceneOf(s).targets.length) finishScene(s);
      return { state: s, scores: s.phase === 'over' ? nightScores(ctx, s) : null };
    }
    if (a.type === 'reveal' && s.phase === 'hunt' && ctx.isControl(from)) {
      sceneOf(s).targets.forEach((_, i) => { if (!s.found['k' + i]) s.found['k' + i] = '-'; });
      s.last = null; finishScene(s);
      return { state: s, scores: s.phase === 'over' ? nightScores(ctx, s) : null };
    }
    if (a.type === 'next' && s.phase === 'done' && ctx.isControl(from)) { startScene(s); return { state: s }; }
    return null;
  },

  local(d, g) {
    const steps = [1, 1.5, 2, 3, 4];
    if (d.g === 'zoom') {
      if (d.z === 'fit') L.z = 1;
      else if (d.z === 'in') L.z = steps.find((z) => z > L.z + 0.01) || 4;
      else L.z = [...steps].reverse().find((z) => z < L.z - 0.01) || 1;
    } else if (d.g === 'hint') {
      const s = g?.s; if (!s || !s.seed) return;
      const left = sceneOf(s).targets.map((t, i) => ({ t, i })).filter(({ i }) => !s.found['k' + i]);
      if (!left.length || L.hintUsed === String(s.seed)) return;
      const { t } = left[Math.floor(Math.random() * left.length)];
      const ang = Math.random() * Math.PI * 2, off = 40 + Math.random() * 50;
      L.hint = { seed: s.seed, x: t.x + Math.cos(ang) * off, y: t.y + Math.sin(ang) * off };
      L.hintUsed = String(s.seed);
      if (L.z < 1.5 && window.innerWidth < 700) L.z = 2;
      L.zoomTo = { x: L.hint.x, y: L.hint.y };
    }
  },

  view(v) {
    const { s, me, control, player, players, tv } = v;
    norm(s);
    nameOf = (pid) => player(pid)?.name || 'Someone';
    const nm = (pid) => esc(nameOf(pid));
    const sc = sceneOf(s);
    const all = [...new Set([...players.map((p) => p.id), ...Object.keys(s.scores)])].map((id) => player(id)).filter(Boolean);
    const board = scoreList(all, s.scores, s.mode === 'team' ? 'Who found what' : 'Found so far');

    if (s.phase === 'over') {
      const ranked = [...all].sort((a, b) => (s.scores[b.id] || 0) - (s.scores[a.id] || 0));
      const top = ranked[0];
      const head = s.mode === 'team'
        ? `<div class="result good">🎉 Team hunt finished! ${Object.values(s.scores).reduce((a, b) => a + b, 0)} things found together.</div>`
        : `<div class="result good">🏆 ${who(top)} wins with ${s.scores[top?.id] || 0} finds!</div>`;
      return head + board + (control ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : '<p class="muted center">Thanks for playing!</p>');
    }

    const pics = s.diff === 'easy';
    const got = foundCount(s), total = sc.targets.length;
    const lastName = s.last ? sc.targets[s.last.i]?.name : '';
    const lastLine = s.phase === 'done'
      ? (Object.values(s.found).includes('-') ? '🔎 Here’s where the rest were hiding.' : '🎉 All found!')
      : s.last ? `✅ ${nm(s.last.p)} found the <b>${esc(lastName)}</b>!` : (s.mode === 'team' ? 'Find everything on the list together!' : 'First to tap an item gets the point!');
    const list = sc.targets.map((t, i) => {
      const f = s.found['k' + i];
      return `<span class="hs-item ${f ? 'got' : ''}">${pics || f ? `<i>${t.e}</i>` : ''}${esc(t.name)}${f && f !== '-' ? ` <small>· ${nm(f)}</small>` : ''}</span>`;
    }).join('');
    const playing = !tv && me && s.phase === 'hunt';
    const tools = playing
      ? `<button class="small" data-g="zoom" data-z="out" aria-label="Zoom out">➖</button><button class="small" data-g="zoom" data-z="in" aria-label="Zoom in">➕</button><button class="small ghost" data-g="zoom" data-z="fit">Fit</button>`
        + `<button class="small ghost" data-g="hint" ${L.hintUsed === String(s.seed) ? 'disabled' : ''}>💡 Hint${L.hintUsed === String(s.seed) ? ' used' : ''}</button><span id="hs-msg" class="hs-msg" data-keep></span>`
      : '';
    const howto = tv || !me ? '' : `<details class="card th-rules"><summary><b>How to play</b> (first time? tap here)</summary><ol>
      <li>Find the things on the list in the picture and tap them.</li>
      <li>Use ➕ and ➖ (or pinch with two fingers) to zoom, and drag to look around.</li>
      <li>${s.mode === 'team' ? 'Everyone works on the same list. Once someone finds a thing, it’s crossed off for all.' : 'Whoever taps a thing first gets the point, and it’s crossed off for everyone.'}</li>
      <li>One 💡 hint per picture circles the area where something is hiding. Tapping wildly makes you wait a few seconds!</li></ol></details>`;
    const bottom = s.phase === 'done'
      ? (control ? `<button class="big primary" ${act('next')}>Next picture (${s.round + 1} of ${s.rounds})</button>` : '<p class="center muted">Waiting for the captain to start the next picture…</p>') + board
      : board + (control && !tv ? `<button class="small ghost" ${act('reveal')} data-confirm="Tap again to show where everything is">Stuck? Show the rest</button>` : '') + howto;

    return `<div class="hs">`
      + `<div id="hs-head" class="hs-head"><b>${sc.th.emoji} ${esc(sc.th.name)}</b><span class="muted">Picture ${s.round} of ${s.rounds} · ${s.mode === 'team' ? 'Team' : 'Race'}</span><b>${got} of ${total} found</b></div>`
      + `<div id="hs-last" class="hs-last">${lastLine}</div>`
      + `<div id="hs-list" class="hs-list">${list}</div>`
      + `<div id="hs-tools" class="hs-tools">${tools}</div>`
      + `<div id="hs-scroll" class="hs-scroll" data-keep data-scene="${s.seed}"></div>`
      + `<div id="hs-bottom">${bottom}</div></div>`;
  },

  after(root, g) {
    const s = g.s;
    const w = root.querySelector('#hs-scroll');
    if (!s || !s.seed || !w) return;
    norm(s);
    cur = { s, g };
    const tv = document.body.classList.contains('tv');
    if (w._built !== s.seed || !w.querySelector('svg')) {
      w.innerHTML = sceneSVG(s);
      w._built = s.seed; w._marks = ''; w._fx = '';
      L.z = tv ? 1 : (window.innerWidth < 700 ? 2 : 1);
      w._z = 0;
    }
    if (!tv && !w._hooked) { w._hooked = true; hook(w); }
    if (w._z !== L.z) zoom(w, L.z);
    if (L.zoomTo) { centerOn(w, L.zoomTo.x, L.zoomTo.y); L.zoomTo = null; }
    // circles around found things, with who found them
    const sc = sceneOf(s);
    const marks = sc.targets.map((t, i) => {
      const f = s.found['k' + i]; if (!f) return '';
      const r = t.s * 0.75 + 8;
      if (f === '-') return `<circle cx="${t.x}" cy="${t.y}" r="${r}" fill="none" stroke="#ff5252" stroke-width="6" stroke-dasharray="10 7"/>`;
      return `<circle cx="${t.x}" cy="${t.y}" r="${r}" fill="none" stroke="#000" stroke-width="10" opacity=".45"/><circle cx="${t.x}" cy="${t.y}" r="${r}" fill="none" stroke="#ffd54a" stroke-width="6"/>`
        + `<text class="hs-tag" x="${t.x}" y="${Math.min(H - 8, t.y + r + 26)}">${esc(nameOf(f))}</text>`;
    }).join('');
    if (w._marks !== marks) { w.querySelector('.hs-marks').innerHTML = marks; w._marks = marks; }
    const fx = L.hint && L.hint.seed === s.seed && s.phase === 'hunt'
      ? `<circle cx="${L.hint.x}" cy="${L.hint.y}" r="140" fill="rgba(255,235,59,.12)" stroke="#ffeb3b" stroke-width="6" stroke-dasharray="16 10"/>` : '';
    if (w._fx !== fx) { const gfx = w.querySelector('.hs-fx'); gfx.querySelectorAll('.hint').forEach((e) => e.remove()); if (fx) gfx.insertAdjacentHTML('afterbegin', `<g class="hint">${fx}</g>`); w._fx = fx; }
  },
};

// ---------------- tapping, zooming and pinching (phones/tablets) ----------------
function svgPoint(svg, cx, cy) {
  const pt = svg.createSVGPoint(); pt.x = cx; pt.y = cy;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}
function zoom(w, z, ax, ay) {
  const svg = w.querySelector('svg'); if (!svg) return;
  const box = w.getBoundingClientRect();
  const px = ax === undefined ? w.clientWidth / 2 : ax - box.left, py = ay === undefined ? w.clientHeight / 2 : ay - box.top;
  const fx = (w.scrollLeft + px) / (svg.clientWidth || 1), fy = (w.scrollTop + py) / (svg.clientHeight || 1);
  svg.style.width = (z * 100) + '%';
  w.scrollLeft = fx * svg.clientWidth - px; w.scrollTop = fy * svg.clientHeight - py;
  w._z = z;
}
function centerOn(w, x, y) {
  const svg = w.querySelector('svg'); if (!svg) return;
  const k = svg.clientWidth / W;
  w.scrollLeft = x * k - w.clientWidth / 2; w.scrollTop = y * k - w.clientHeight / 2;
}
function say(text, ms = 1600) {
  const m = document.getElementById('hs-msg'); if (!m) return;
  m.textContent = text; clearTimeout(say.t); say.t = setTimeout(() => { if (m.textContent === text) m.textContent = ''; }, ms);
}
function blip(svg, x, y, r, good) {
  const g = svg.querySelector('.hs-fx'); if (!g) return;
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  el.setAttribute('cx', x); el.setAttribute('cy', y); el.setAttribute('r', r);
  el.setAttribute('fill', good ? 'rgba(102,187,106,.35)' : 'none');
  el.setAttribute('stroke', good ? '#66bb6a' : '#ff5252'); el.setAttribute('stroke-width', good ? 6 : 5);
  g.append(el); setTimeout(() => el.remove(), good ? 900 : 500);
}
function hook(w) {
  w.addEventListener('click', (e) => {
    const { s, g } = cur;
    if (!s || s.phase !== 'hunt' || !g) return;
    const svg = w.querySelector('svg'); if (!svg) return;
    const now = Date.now();
    if (now < L.lock) { say('⏳ Hold on a moment…'); return; }
    const p = svgPoint(svg, e.clientX, e.clientY);
    const k = svg.clientWidth / W || 1;
    const sc = sceneOf(s);
    let best = -1, bd = Infinity;
    sc.targets.forEach((t, i) => {
      if (s.found['k' + i]) return;
      const d = Math.hypot(t.x - p.x, t.y - p.y);
      if (d <= t.s * 0.6 + 12 / k && d < bd) { bd = d; best = i; }
    });
    if (best >= 0) {
      const t = sc.targets[best];
      blip(svg, t.x, t.y, t.s * 0.75 + 8, true);
      say(`✅ ${t.name}!`);
      L.misses = [];
      g.send({ type: 'find', i: best, x: Math.round(p.x), y: Math.round(p.y) });
    } else {
      blip(svg, p.x, p.y, 22 / k, false);
      L.misses = L.misses.filter((t) => now - t < 6000); L.misses.push(now);
      if (L.misses.length >= 4) { L.misses = []; L.lock = now + 4000; say('🙂 Slow down! Wait 4 seconds…', 4000); }
    }
  });
  // two-finger pinch zoom inside the picture
  let pinch = null;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  w.addEventListener('touchstart', (e) => { if (e.touches.length === 2) pinch = { d: dist(e.touches), z: L.z }; }, { passive: true });
  w.addEventListener('touchmove', (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const z = Math.max(1, Math.min(5, pinch.z * dist(e.touches) / pinch.d));
    L.z = Math.round(z * 100) / 100;
    zoom(w, L.z, (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
  }, { passive: false });
  w.addEventListener('touchend', (e) => { if (e.touches.length < 2) pinch = null; }, { passive: true });
}

export const _test = { buildScene, THEMES, DIFF };
