import { esc, act, who } from '../util.js';
import { TP_PHRASES } from '../data/tp-phrases.js';

// Telephone Pictionary: write → draw → describe → draw … each chain passes around the table.
// Drawings and phrases are saved by each phone straight into the room's "extra" area;
// the host only keeps track of who's done, so the game state stays tiny.

const COLORS = ['#1c2233', '#e53935', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#795548', '#fdd835'];
const SIZES = [[6, 'Thin'], [16, 'Medium'], [34, 'Thick']];
const kind = (k) => (k % 2 === 0 ? 'text' : 'draw');
const chainOf = (s, pid, k) => { const n = s.order.length, i = s.order.indexOf(pid); return i < 0 ? -1 : (((i - k) % n) + n) % n; };
const owner = (s, c, k) => s.order[(c + k) % s.order.length];
const keyOf = (s, c, k) => `tp${s.gid}_${c}_${k}`;

// strokes <-> compact text ("color|width|x,y x,y …", coordinates 0-1000)
const encode = (strokes) => strokes.map((st) => `${st.c}|${st.w}|${st.p.map((q) => q.join(',')).join(' ')}`);
const decode = (arr) => (Array.isArray(arr) ? arr : []).map((t) => { const [c, w, pts] = String(t).split('|'); return { c, w: +w, p: (pts || '').split(' ').filter(Boolean).map((q) => q.split(',').map(Number)) }; });

function paint(cv, strokes, upto = Infinity) {
  const g = cv.getContext('2d'), W = cv.width;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, W);
  g.lineCap = g.lineJoin = 'round';
  let n = 0;
  for (const st of strokes) {
    if (n >= upto) break;
    g.strokeStyle = g.fillStyle = st.c;
    g.lineWidth = (st.w * W) / 1000;
    const p = st.p;
    if (p.length === 1) { g.beginPath(); g.arc((p[0][0] * W) / 1000, (p[0][1] * W) / 1000, g.lineWidth / 2, 0, 7); g.fill(); n++; continue; }
    g.beginPath(); g.moveTo((p[0][0] * W) / 1000, (p[0][1] * W) / 1000);
    for (let i = 1; i < p.length && n < upto; i++, n++) g.lineTo((p[i][0] * W) / 1000, (p[i][1] * W) / 1000);
    g.stroke();
  }
  return n;
}
function replay(cv, strokes) {
  const total = strokes.reduce((t, st) => t + Math.max(1, st.p.length - 1), 0) || 1;
  const t0 = performance.now(), dur = Math.min(3500, 600 + total * 6);
  cv._painting = true;
  const step = (t) => { const f = Math.min(1, (t - t0) / dur); paint(cv, strokes, Math.ceil(total * f)); if (f < 1 && cv.isConnected) requestAnimationFrame(step); else cv._painting = false; };
  requestAnimationFrame(step);
}

// ---------- this device ----------
let L = { key: null, strokes: [], color: COLORS[0], size: 16, sent: {}, timers: {} };
const replayed = new Set();
function forStep(k) { if (L.key !== k) { L.key = k; L.strokes = []; } }
function submit(s, c, k, ctx, auto) {
  const id = keyOf(s, c, k);
  if (L.sent[id]) return;
  let entry;
  if (kind(k) === 'draw') entry = { by: ctx.me, t: 'draw', v: encode(L.strokes) };
  else {
    const el = document.getElementById('tp-in-' + id);
    const txt = (el?.value || '').trim().slice(0, 80);
    if (!txt && !auto) { el?.classList.add('shake'); setTimeout(() => el?.classList.remove('shake'), 500); return; }
    entry = { by: ctx.me, t: 'text', v: txt || '(ran out of time)' };
  }
  L.sent[id] = true;
  ctx.put(id, entry);
  ctx.send({ type: 'done', c, k });
}

export default {
  id: 'telephone',
  name: 'Telephone Pictionary',
  emoji: '🖍️',
  blurb: 'Write a phrase, the next person draws it, the next guesses the drawing… then watch how it all went wrong!',
  minPlayers: 3,
  noReactions: (s) => s.phase === 'play',
  setup: [
    { key: 'timer', label: 'Time limit', default: 'relaxed', options: [['relaxed', 'Relaxed (90s to draw, 45s to write)'], ['quick', 'Quick (60s / 30s)'], ['none', 'No timer']] },
  ],

  init(ctx, st) {
    const order = ctx.players.map((p) => p.id);
    const s = { phase: 'play', order, steps: Math.min(order.length, 8), k: 0, done: {}, timer: st.timer || 'relaxed', gid: Math.floor(Math.random() * 1e6) };
    setDeadline(ctx, s);
    return s;
  },

  reduce(ctx, s, from, a) {
    s.done = s.done || {};
    if (a.type === 'done' && s.phase === 'play' && a.k === s.k && owner(s, a.c, a.k) === from) {
      s.done['c' + a.c] = 1;
      if (Object.keys(s.done).length >= s.order.length) advance(ctx, s);
      return { state: s };
    }
    if (a.type === 'skip' && s.phase === 'play' && ctx.isControl(from)) { advance(ctx, s); return { state: s }; }
    if (a.type === 'next' && s.phase === 'reveal' && ctx.isControl(from)) {
      s.show.k++;
      if (s.show.k >= s.steps) { s.show.c++; s.show.k = 0; }
      if (s.show.c >= s.order.length) s.phase = 'end';
      return { state: s };
    }
    if (a.type === 'again' && s.phase === 'end' && ctx.isControl(from)) return { state: this.init(ctx, { timer: s.timer }) };
    return null;
  },

  tick(ctx, s) {
    if (s.phase === 'play' && s.deadline && ctx.now > s.deadline + 6000) { advance(ctx, s); return { state: s }; }
    return null;
  },

  local(d, ctx) {
    if (d.g === 'color') L.color = d.v;
    else if (d.g === 'size') L.size = +d.v;
    else if (d.g === 'undo') L.strokes.pop();
    else if (d.g === 'clear') L.strokes = [];
    else if (d.g === 'idea') { const el = document.getElementById(d.target); if (el) { el.value = TP_PHRASES[Math.floor(Math.random() * TP_PHRASES.length)]; } }
    else if (d.g === 'send' && ctx.s) submit(ctx.s, +d.c, +d.k, ctx, false);
  },

  // Bind the drawing canvas, paint drawings, replay new ones, and auto-send when time runs out.
  after(root, ctx) {
    const s = ctx.s || {};
    const cv = root.querySelector('canvas.tp-draw');
    if (cv && !cv._bound) {
      cv._bound = true;
      let cur = null;
      const pt = (e) => { const r = cv.getBoundingClientRect(); return [Math.round(((e.clientX - r.left) / r.width) * 1000), Math.round(((e.clientY - r.top) / r.height) * 1000)]; };
      cv.addEventListener('pointerdown', (e) => { e.preventDefault(); cv.setPointerCapture(e.pointerId); cur = { c: L.color, w: L.size, p: [pt(e)] }; L.strokes.push(cur); paint(cv, L.strokes); });
      cv.addEventListener('pointermove', (e) => { if (!cur) return; const q = pt(e), last = cur.p[cur.p.length - 1]; if (Math.abs(q[0] - last[0]) + Math.abs(q[1] - last[1]) > 4) { cur.p.push(q); paint(cv, L.strokes); } });
      const end = () => { cur = null; };
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    }
    if (cv) paint(cv, L.strokes);
    root.querySelectorAll('canvas.tp-view').forEach((v) => {
      const strokes = decode((ctx.extra || {})[v.dataset.key]?.v);
      if (v.dataset.replay && !replayed.has(v.dataset.key)) { replayed.add(v.dataset.key); replay(v, strokes); }
      else if (!v._painting) paint(v, strokes);
    });
    // auto-send when the timer runs out
    if (s.phase === 'play' && s.deadline && ctx.me) {
      const c = chainOf(s, ctx.me, s.k), id = c >= 0 ? keyOf(s, c, s.k) : null;
      if (id && !L.sent[id] && !L.timers[id]) {
        L.timers[id] = setTimeout(() => submit(s, c, s.k, ctx, true), Math.max(0, s.deadline - ctx.now - 300));
      }
    }
  },

  view(v) {
    const { s, me, control, player, extra = {} } = v;
    s.done = s.done || {};
    const n = s.order.length;
    const entry = (c, k) => extra[keyOf(s, c, k)];
    const total = s.timer === 'quick' ? (kind(s.k) === 'draw' ? 60 : 30) : (kind(s.k) === 'draw' ? 90 : 45);
    const timer = s.phase === 'play' && s.deadline ? `<div class="timer" data-deadline="${s.deadline}" data-total="${total * 1000}"><span class="t">${Math.ceil(Math.max(0, s.deadline - v.now) / 1000)}</span><div class="bar"><i style="width:${(100 * Math.max(0, s.deadline - v.now)) / (total * 1000)}%"></i></div></div>` : '';
    const stepName = s.k === 0 ? '✏️ Everyone writes a phrase' : kind(s.k) === 'draw' ? '🖍️ Everyone draws' : '🤔 Everyone guesses the drawing';

    if (s.phase === 'end') {
      return `<h2 class="center">🖍️ That's every chain!</h2><p class="center muted">Which one went the most off the rails? 😂</p>` +
        (control ? `<div class="row"><button class="primary" ${act('again')}>Play again</button><button class="ghost" ${act('core:end')}>Game menu</button></div>` : '');
    }

    if (s.phase === 'reveal') {
      const { c, k } = s.show;
      const items = [];
      for (let i = 0; i <= k; i++) {
        const e = entry(c, i), by = player(e?.by || owner(s, c, i));
        const newest = i === k;
        if (kind(i) === 'draw') items.push(`<div class="tp-step ${newest ? 'new' : ''}"><canvas class="tp-view" width="500" height="500" data-key="${keyOf(s, c, i)}" ${newest ? 'data-replay="1"' : ''}></canvas><div class="tp-by">🖍️ drawn by ${who(by)}</div></div>`);
        else items.push(`<div class="tp-step text ${newest ? 'new' : ''}"><div class="tp-phrase">“${esc(e?.v || '(nothing came through)')}”</div><div class="tp-by">${i === 0 ? '✏️ started by' : '🤔 guessed by'} ${who(by)}</div></div>`);
      }
      const last = c === n - 1 && k === s.steps - 1;
      return `<div class="roundinfo">Chain ${c + 1} of ${n} · step ${k + 1} of ${s.steps}</div><div class="tp-chain">${items.reverse().join('')}</div>` +
        (control ? `<button class="big primary" ${act('next')}>${last ? 'Finish' : k === s.steps - 1 ? 'Next chain ›' : 'Next ›'}</button>` : `<p class="center muted">The ${v.tv ? 'captain' : 'host'} is revealing the chains…</p>`);
    }

    // play
    const doneCount = Object.keys(s.done).length;
    const chips = `<div class="answered">${s.order.map((pid) => { const p = player(pid); const c = chainOf(s, pid, s.k); return p ? `<span class="chip ${s.done['c' + c] ? 'in' : ''}" title="${esc(p.name)}">${esc(p.avatar)}</span>` : ''; }).join('')}</div>`;
    const head = `<div class="roundinfo">Step ${s.k + 1} of ${s.steps} · ${stepName}</div>${timer}`;
    const wait = control ? `<button class="small ghost" ${act('skip')}>Don't wait for everyone (${doneCount}/${n} done)</button>` : '';
    const c = me ? chainOf(s, me, s.k) : -1;

    if (!me || c < 0) return head + `<p class="center wait">${doneCount}/${n} done…</p>` + chips + wait;
    const id = keyOf(s, c, s.k);
    if (s.done['c' + c] || L.sent[id]) return head + `<div class="result good">✅ Sent! Waiting for the others…</div>` + chips + wait;

    const prev = s.k > 0 ? entry(c, s.k - 1) : null;
    let body;
    if (kind(s.k) === 'draw') {
      forStep(id);
      const prompt = prev?.v ? `<div class="bigq">Draw: “${esc(prev.v)}”</div>` : `<div class="bigq">Nothing came through. Draw anything you like!</div>`;
      body = prompt + `<canvas class="tp-draw" width="600" height="600"></canvas>
        <div class="tp-tools"><div class="tp-colors">${COLORS.map((col) => `<button class="tp-color ${L.color === col ? 'sel' : ''}" style="background:${col}" data-g="color" data-v="${col}" aria-label="color"></button>`).join('')}</div>
        <div class="row">${SIZES.map(([w, label]) => `<button class="small ${L.size === w ? 'primary' : 'ghost'}" data-g="size" data-v="${w}">${label}</button>`).join('')}</div>
        <div class="row"><button class="small ghost" data-g="undo">↩ Undo</button><button class="small ghost" data-g="clear">🗑 Clear</button></div></div>
        <button class="big primary" data-g="send" data-c="${c}" data-k="${s.k}">Send my drawing</button>`;
    } else if (s.k === 0) {
      body = `<div class="card"><h3>Write something for the next person to draw</h3><p class="muted">Keep it secret! Short and silly works best.</p>
        <input id="tp-in-${id}" maxlength="80" autocomplete="off" placeholder="e.g. A moose wearing sunglasses">
        <div class="row"><button class="ghost" data-g="idea" data-target="tp-in-${id}">💡 Need an idea?</button><button class="primary" data-g="send" data-c="${c}" data-k="${s.k}">Send</button></div></div>`;
    } else {
      body = `<div class="bigq">What is this a drawing of?</div><canvas class="tp-view big" width="500" height="500" data-key="${keyOf(s, c, s.k - 1)}"></canvas>
        <div class="card"><input id="tp-in-${id}" maxlength="80" autocomplete="off" placeholder="I think it's…"><button class="big primary" data-g="send" data-c="${c}" data-k="${s.k}">Send my guess</button></div>`;
    }
    return head + body + chips + wait;
  },
};

function setDeadline(ctx, s) {
  if (s.timer === 'none') { s.deadline = 0; return; }
  const sec = s.timer === 'quick' ? (kind(s.k) === 'draw' ? 60 : 30) : (kind(s.k) === 'draw' ? 90 : 45);
  s.deadline = ctx.now + sec * 1000;
}
function advance(ctx, s) {
  s.k++;
  s.done = {};
  if (s.k >= s.steps) { s.phase = 'reveal'; s.show = { c: 0, k: 0 }; s.deadline = 0; }
  else setDeadline(ctx, s);
}
