import { esc, act, who } from '../util.js';

// Puzzle Race: everyone solves the same picture on their own phone; the TV shows the picture and the race.
// Pictures come live from the MJM Aloft puzzle site (mjmaloft.github.io/puzzles, its puzzles.js list), so a new
// puzzle added there shows up here too. Or someone uploads their own photo for the whole table.
// The puzzle board is the same engine as the puzzle site (jigsaw cuts, snapping, groups, moving video pieces).

const BASE = 'https://mjmaloft.github.io/puzzles/';
const GALLERY = [];
const abs = (u) => (typeof u === 'string' && u ? (/^https:\/\//.test(u) ? u : BASE + u.replace(/^\.?\//, '')) : '');
const fmt = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const isVid = (u) => /\.(mp4|m4v|webm|mov)(\?|$)/i.test(u || '');

const setup = [
  { key: 'pic', label: 'Picture', default: 'random', options: [['random', '🎲 Surprise me (an MJM Aloft flight)'], ['own', '📷 Our own photo (someone uploads it)']] },
  { key: 'pieces', label: 'Pieces', default: '24', options: [['12', '12 (easy)'], ['24', '24'], ['48', '48'], ['100', '100 (hard)']] },
  { key: 'shape', label: 'Piece shape', default: 'jigsaw', options: [['jigsaw', 'Jigsaw'], ['rect', 'Rectangles'], ['square', 'Squares']] },
  { key: 'motion', label: 'Drone flights', default: 'move', options: [['move', 'Pieces keep playing (video)'], ['still', 'Still picture']] },
];

// Load the puzzle site's list and add each puzzle to the Picture choices.
function loadGallery() {
  if (typeof document === 'undefined') return;
  const sc = document.createElement('script');
  sc.src = BASE + 'puzzles.js?v=' + Math.floor(Date.now() / 600000);
  sc.onload = () => {
    const list = (Array.isArray(window.PUZZLES) ? window.PUZZLES : []).filter((p) => p && p.id && p.clip);
    GALLERY.splice(0, GALLERY.length, ...list);
    setup[0].options.splice(1, 0, ...list.map((p) => ['g:' + p.id, '🚁 ' + (p.title || p.id)]));
  };
  document.head.append(sc);
}
loadGallery();

function norm(s) { s.prog = s.prog || {}; s.fin = s.fin || {}; return s; }

function finish(ctx, s) {
  s.phase = 'over';
  const ids = Object.keys({ ...s.prog, ...s.fin });
  const ranked = ids.sort((a, b) => (s.fin[a] ?? 1e12) - (s.fin[b] ?? 1e12) || ((s.prog[b]?.n || 0) / (s.prog[b]?.of || 1)) - ((s.prog[a]?.n || 0) / (s.prog[a]?.of || 1)));
  const award = [50, 30, 20, 10];
  const scores = {};
  s.place = {};
  ranked.forEach((pid, i) => { s.place[pid] = i + 1; if (s.fin[pid] !== undefined) scores[pid] = award[i] ?? 5; });
  return scores;
}

export default {
  id: 'puzzle',
  name: 'Puzzle Race',
  emoji: '🧩',
  blurb: 'Everyone solves the same jigsaw on their own phone. Use an MJM Aloft drone flight (the pieces keep moving!) or your own photo.',
  minPlayers: 1,
  setup,

  init(ctx, st) {
    const s = { pieces: +st.pieces || 24, shape: st.shape || 'jigsaw', motion: st.motion || 'move', prog: {}, fin: {}, key: Math.random().toString(36).slice(2, 8) };
    let pic = st.pic || 'random';
    if (pic === 'random' && GALLERY.length) pic = 'g:' + GALLERY[Math.floor(Math.random() * GALLERY.length)].id;
    const g = typeof pic === 'string' && pic.startsWith('g:') ? GALLERY.find((p) => 'g:' + p.id === pic) : null;
    if (g) {
      s.pic = { kind: 'gallery', id: g.id, title: g.title || '', place: g.place || '', clip: abs(g.clip), still: abs(g.print || g.poster || ''), poster: abs(g.poster || '') };
      s.phase = 'play'; s.t0 = ctx.now + 5000;
    } else { s.pic = { kind: 'own' }; s.phase = 'upload'; }
    return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (a.type === 'photo' && s.phase === 'upload') { s.pic = { kind: 'own', by: from }; s.phase = 'play'; s.t0 = ctx.now + 5000; s.key = Math.random().toString(36).slice(2, 8); return { state: s }; }
    if (a.type === 'again' && s.phase === 'over' && ctx.isControl(from)) { s.prog = {}; s.fin = {}; s.place = null; s.phase = 'play'; s.t0 = ctx.now + 5000; s.key = Math.random().toString(36).slice(2, 8); return { state: s }; }
    if (s.phase !== 'play') return null;
    if (a.type === 'end' && ctx.isControl(from)) return { state: s, scores: finish(ctx, s) };
    if (a.key !== s.key || s.fin[from] !== undefined) return null;
    if (a.type === 'prog') { s.prog[from] = { n: Math.max(0, +a.n || 0), of: Math.max(1, +a.of || 1) }; return { state: s }; }
    if (a.type === 'done' && ctx.now >= s.t0) {
      s.fin[from] = ctx.now - s.t0;
      s.prog[from] = { n: +a.of || 1, of: +a.of || 1 };
      const racers = ctx.players.filter((p) => s.prog[p.id]);
      if (racers.length && racers.every((p) => s.fin[p.id] !== undefined) && ctx.players.every((p) => s.prog[p.id])) return { state: s, scores: finish(ctx, s) };
      return { state: s };
    }
    return null;
  },

  noReactions(s) { return s.phase === 'play'; },

  view(v) {
    const { s, me, tv, control, player, now } = v;
    norm(s);
    const pic = s.pic || {};
    const title = pic.kind === 'gallery' ? `${esc(pic.title)}${pic.place ? ` <small class="muted">· ${esc(pic.place)}</small>` : ''}` : pic.by && player(pic.by) ? `${esc(player(pic.by).name)}'s photo` : 'Your own photo';

    const race = (heading) => {
      const ids = [...new Set([...v.players.map((p) => p.id), ...Object.keys(s.prog)])].filter((id) => player(id));
      ids.sort((a, b) => (s.place?.[a] || 99) - (s.place?.[b] || 99) || (s.fin[a] ?? 1e12) - (s.fin[b] ?? 1e12) || (s.prog[b]?.n || 0) / (s.prog[b]?.of || 1) - (s.prog[a]?.n || 0) / (s.prog[a]?.of || 1));
      let n = 0;
      const rows = ids.map((id) => {
        const p = s.prog[id] || { n: 0, of: s.pieces }, f = s.fin[id];
        const place = f !== undefined ? Object.values(s.fin).filter((x) => x < f).length + 1 : 0;
        n++;
        return `<div class="racerow"><div class="rname">${who(player(id))}</div><div class="rbar"><i style="width:${Math.round((100 * p.n) / p.of)}%"></i></div>
          <div class="rstat">${f !== undefined ? `🏁 #${place} ${fmt(f)}` : `${p.n}/${p.of}`}</div></div>`;
      }).join('');
      return n ? `<div class="card race"><h3>${heading}</h3>${rows}</div>` : '';
    };
    const picture = () => {
      if (pic.kind === 'gallery') return s.motion === 'move' && isVid(pic.clip)
        ? `<video class="pz-show" data-keep src="${esc(pic.clip)}" poster="${esc(pic.poster)}" muted autoplay loop playsinline></video>`
        : `<img class="pz-show" src="${esc(pic.still || pic.poster)}" alt="">`;
      const img = v.extra?.pzimg;
      return typeof img === 'string' && img.startsWith('data:image/') ? `<img class="pz-show" src="${img}" alt="">` : '';
    };

    if (s.phase === 'upload') {
      if (me) return `<h2 class="center">🧩 Pick a photo for everyone</h2>
        <div class="card center"><p>Anyone can choose it. Everyone gets the same picture as a ${s.pieces}-piece puzzle.</p>
        <label class="pz-drop big primary">📷 Choose a photo<input type="file" class="pz-file" accept="image/*,video/*"></label>
        <p class="muted pz-upnote" data-keep>A video works too (we use one still frame from it).</p></div>`;
      return `<h2 class="center">🧩 Puzzle Race</h2><p class="center wait">📷 Waiting for someone to pick a photo on their phone…</p>`;
    }

    const counting = now < s.t0;
    if (s.phase === 'over') {
      return `<h2 class="center">🧩 Puzzle solved!</h2><div class="pz-tvpic">${picture()}</div><p class="center">${title}</p>` + race('Final standings') +
        (control ? `<div class="row"><button class="big primary" ${act('again')}>Race again (same picture)</button></div><button class="ghost" ${act('core:end')}>Back to game menu</button>` : `<p class="muted center">Waiting for the captain…</p>`);
    }

    // TV (or a screen that isn't playing): the picture plus the race
    if (!me) {
      return `<h2 class="center">🧩 ${title}</h2>` +
        (counting ? `<div class="pz-count">Get ready… <b data-deadline="${s.t0}"></b></div>` : '') +
        `<div class="pz-tvgrid"><div class="pz-tvpic">${picture()}</div>${race(`Race · ${s.pieces} pieces`) || '<div class="card"><p class="muted">Pieces are being shuffled…</p></div>'}</div>` +
        (control ? `<button class="small ghost" data-confirm ${act('end')}>End the race</button>` : '');
    }

    // A player's phone: the puzzle board
    const done = s.fin[me] !== undefined;
    return `<div class="pz-top"><b>🧩 ${title}</b><span class="pz-stat" data-keep></span></div>
      <div class="row pz-tools"><button class="small ghost" data-g="hint">Hint picture</button><button class="small ghost" data-g="scatter">Scatter</button><button class="small ghost" data-g="fit">Fit</button></div>
      <div class="pz-play"><div class="pz-wrap" data-keep data-key="${esc(s.key)}"></div>
      <div class="pz-side">${done ? `<div class="result good">✅ Solved in ${fmt(s.fin[me])}! ${Object.keys(s.fin).length === 1 ? 'You were first! 🥇' : ''}</div>` : ''}` +
      race('The race') + `</div></div>` +
      (control ? `<button class="small ghost" data-confirm ${act('end')}>End the race for everyone</button>` : '');
  },

  local(d) {
    if (!B) return;
    if (d.g === 'hint') B.hint = !B.hint;
    else if (d.g === 'scatter') B.scatter();
    else if (d.g === 'fit') B.fit();
    B.dirty = true;
  },

  after(root, g) {
    const s = norm(g.s || {});
    const f = root.querySelector('input.pz-file');
    if (f && !f._b) { f._b = 1; f.addEventListener('change', (e) => upload(e.target.files[0], g, root)); }
    const wrap = root.querySelector('.pz-wrap');
    if (!wrap) { if (B) { B.destroy(); B = null; } return; }
    if (B && B.wrap === wrap && B.key === s.key) { B.confirmed = s.fin[g.me] !== undefined; return; }
    const pic = s.pic || {};
    let url, video = false;
    if (pic.kind === 'gallery') { video = s.motion === 'move' && isVid(pic.clip); url = video ? pic.clip : pic.still || pic.poster; }
    else { url = g.extra?.pzimg; if (typeof url !== 'string' || !url.startsWith('data:image/')) return; }
    if (B) B.destroy();
    const offset = g.now - Date.now();
    B = new Board(wrap, root.querySelector('.pz-stat'), { key: s.key, url, video, pieces: s.pieces, shape: s.shape, startAt: s.t0 - offset, already: s.fin[g.me] !== undefined,
      onProg: throttle((n, of) => g.send({ type: 'prog', key: s.key, n, of }), 700),
      onDone: (of) => g.send({ type: 'done', key: s.key, of }) });
    B.confirmed = s.fin[g.me] !== undefined;
  },
};

function throttle(fn, ms) {
  let last = 0, t = null, args = null;
  return (...a) => {
    args = a; const wait = last + ms - Date.now();
    if (wait <= 0) { last = Date.now(); fn(...args); }
    else if (!t) t = setTimeout(() => { t = null; last = Date.now(); fn(...args); }, wait);
  };
}

// ---------- uploading your own photo (shrunk so it travels quickly to everyone's phone) ----------
const loadImg = (u) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; });
const frameOf = (u) => new Promise((ok, no) => {
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
  v.onseeked = () => ok(v); v.onerror = no; v.src = u; v.load();
});
async function upload(file, g, root) {
  if (!file) return;
  const note = root.querySelector('.pz-upnote');
  const say = (t) => { if (note) note.textContent = t; };
  say('Getting your photo ready…');
  try {
    const u = URL.createObjectURL(file);
    const el = file.type.startsWith('video/') ? await frameOf(u) : await loadImg(u);
    const W = el.videoWidth || el.naturalWidth, H = el.videoHeight || el.naturalHeight;
    let data = '';
    for (const [max, q] of [[1400, 0.82], [1100, 0.75], [800, 0.7]]) {
      const k = Math.min(1, max / Math.max(W, H)), c = document.createElement('canvas');
      c.width = Math.round(W * k); c.height = Math.round(H * k);
      c.getContext('2d').drawImage(el, 0, 0, c.width, c.height);
      data = c.toDataURL('image/jpeg', q);
      if (data.length < 900000) break;
    }
    say('Sending it to everyone…');
    await g.put('pzimg', data);
    g.send({ type: 'photo' });
  } catch (e) {
    say("That picture didn't open on this phone. Try a different photo.");
  }
}

// ---------- the puzzle board (same engine as the MJM Aloft puzzle site) ----------
const TAB = [[0, 0], [0.3, 0], [0.45, 0.05], [0.4, 0.1], [0.3, 0.2], [0.4, 0.26], [0.5, 0.26], [0.6, 0.26], [0.7, 0.2], [0.6, 0.1], [0.55, 0.05], [0.7, 0], [1, 0]];
const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
let B = null;
let hctx = null;

function edge(ax, ay, bx, by, straight, S) {
  if (straight) return [[ax, ay], [ax, ay], [bx, by], [bx, by]];
  const L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L, nx = uy, ny = ux;
  const sg = Math.random() < 0.5 ? 1 : -1, sc = S * (0.88 + Math.random() * 0.2), off = (Math.random() - 0.5) * 0.12 * S;
  const p = TAB.map(([t, h]) => { const a = L / 2 + off + (t - 0.5) * sc, q = h * sc * sg; return [ax + ux * a + nx * q, ay + uy * a + ny * q]; });
  return [[ax, ay], [ax, ay], p[0], p[0], ...p.slice(1), p[12], [bx, by], [bx, by]];
}

class Board {
  constructor(wrap, statEl, o) {
    this.wrap = wrap; this.statEl = statEl; this.o = o; this.key = o.key;
    this.hint = true; this.dirty = true; this.view = { s: 1, x: 0, y: 0 }; this.ptrs = new Map(); this.drag = null; this.pan = null; this.pinch = null;
    this.done = false; this.alive = true; this.g = null; this.lastSent = -1;
    wrap.innerHTML = '';
    const cv = (this.cv = document.createElement('canvas'));
    cv.className = 'pz-board';
    wrap.append(cv);
    this.ctx = cv.getContext('2d');
    if (!hctx) hctx = document.createElement('canvas').getContext('2d');
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(cv);
    this.bind();
    this.load();
    const loop = () => { if (!this.alive) return; if (!this.wrap.isConnected) { this.destroy(); if (B === this) B = null; return; } this.frame(); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
    // keep telling the host we finished until it shows in the results (a message can get lost on a bad connection)
    this.retry = setInterval(() => { if (this.done && !this.confirmed && this.g && Date.now() - (this.sentAt || 0) > 2500) { this.sentAt = Date.now(); this.o.onDone(this.g.pieces.length); } }, 1000);
    this.resize();
  }
  destroy() { this.alive = false; cancelAnimationFrame(this.raf); clearInterval(this.retry); this.ro.disconnect(); if (this.v) { this.v.pause(); this.v.remove(); } }
  status(t) { if (this.statEl && this.statEl.textContent !== t) this.statEl.textContent = t; }

  load() {
    const o = this.o;
    this.status('Loading the picture…');
    if (o.video) {
      const v = (this.v = document.createElement('video'));
      v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.loop = true; v.preload = 'auto'; v.autoplay = true;
      v.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:0;pointer-events:none';
      document.body.append(v);
      v.onloadeddata = () => { v.onloadeddata = null; this.build(v, v.videoWidth, v.videoHeight); v.play().catch(() => {}); };
      v.onerror = () => this.status("This flight couldn't play here — try 'Still picture'.");
      v.src = o.url;
    } else {
      loadImg(o.url).then((im) => this.build(im, im.naturalWidth, im.naturalHeight)).catch(() => this.status("The picture didn't load."));
    }
  }

  build(el, w, h) {
    if (!this.alive) return;
    const o = this.o, shape = o.shape;
    const a = w / h, n = o.pieces, rows = Math.max(2, Math.round(Math.sqrt(n / a))), cols = Math.max(2, Math.round(n / rows));
    const crop = { x: 0, y: 0, w, h };
    if (shape === 'square') { const ca = cols / rows; if (w / h > ca) { crop.w = h * ca; crop.x = (w - crop.w) / 2; } else { crop.h = w / ca; crop.y = (h - crop.h) / 2; } }
    const PW = 1200, PH = (PW * crop.h) / crop.w, cw = PW / cols, ch = PH / rows, S = Math.min(cw, ch), pad = shape === 'jigsaw' ? S * 0.32 : 0;
    const k = Math.min(crop.w, this.v ? 1400 : 2000) / PW;
    const fc = document.createElement('canvas'); fc.width = Math.ceil((PW + 2 * pad) * k); fc.height = Math.ceil((PH + 2 * pad) * k);
    const fx = fc.getContext('2d');
    const paint = () => fx.drawImage(el, crop.x, crop.y, crop.w, crop.h, pad * k, pad * k, PW * k, PH * k);
    const jig = shape === 'jigsaw', Hh = [], Vv = [];
    for (let r = 0; r <= rows; r++) { Hh[r] = []; for (let c = 0; c < cols; c++) Hh[r][c] = edge(c * cw, r * ch, (c + 1) * cw, r * ch, !jig || r === 0 || r === rows, S); }
    for (let r = 0; r < rows; r++) { Vv[r] = []; for (let c = 0; c <= cols; c++) Vv[r][c] = edge(c * cw, r * ch, c * cw, (r + 1) * ch, !jig || c === 0 || c === cols, S); }
    const piecePath = (r, c) => {
      const x0 = c * cw, y0 = r * ch, p = new Path2D(), es = [Hh[r][c], Vv[r][c + 1], [...Hh[r + 1][c]].reverse(), [...Vv[r][c]].reverse()];
      p.moveTo(es[0][0][0] - x0, es[0][0][1] - y0);
      for (const e of es) for (let j = 1; j < e.length; j += 3) p.bezierCurveTo(e[j][0] - x0, e[j][1] - y0, e[j + 1][0] - x0, e[j + 1][1] - y0, e[j + 2][0] - x0, e[j + 2][1] - y0);
      p.closePath(); return p;
    };
    const bb = this.cv.getBoundingClientRect();
    const ca = Math.min(3, Math.max(0.35, bb.width / Math.max(1, bb.height)));
    // Fit the table to the screen: a phone needs lots of spare table for loose pieces; a tablet or laptop
    // has room for a much bigger picture (the table is this many times the picture's area).
    const short = Math.min(bb.width, bb.height);
    const spread = short >= 640 ? 1.9 : short >= 480 ? 2.5 : 3.4;
    let th = Math.sqrt((spread * PW * PH) / ca), tw = th * ca;
    if (tw < PW * 1.25) { tw = PW * 1.25; th = tw / ca; }
    if (th < PH * 1.25) { th = PH * 1.25; tw = th * ca; }
    const slotsFor = (tw, th) => {
      const ox = (tw - PW) / 2, oy = (th - PH) / 2, m = pad + 6, sx = cw * 0.82 + pad, sy = ch * 0.82 + pad, out = [];
      for (let y = m; y <= th - ch - m; y += sy) for (let x = m; x <= tw - cw - m; x += sx) if (x + cw + pad < ox - 4 || x - pad > ox + PW + 4 || y + ch + pad < oy - 4 || y - pad > oy + PH + 4) out.push([x, y]);
      return out;
    };
    for (let i = 0; i < 14 && slotsFor(tw, th).length < cols * rows * 0.9; i++) { tw *= 1.07; th *= 1.07; }
    const ox = (tw - PW) / 2, oy = (th - PH) / 2, pieces = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const p = { r, c, path: piecePath(r, c), hx: ox + c * cw, hy: oy + r * ch, x: 0, y: 0, locked: false }; p.g = { pieces: [p], locked: false }; pieces.push(p); }
    this.g = { cols, rows, cw, ch, S, pad, k, fc, paint, PW, PH, ox, oy, tw, th, pieces, slots: slotsFor(tw, th), order: pieces.slice(), locked: new Path2D(), lockedN: 0, flashes: [], noAdd: false };
    paint();
    if (this.o.already) { for (const p of pieces) { p.x = p.hx; p.y = p.hy; } this.lock({ pieces, locked: false }, true); }
    else this.scatter();
    this.fit();
    this.o.onProg(this.g.lockedN, pieces.length);
  }

  scatter() {
    const g = this.g; if (!g || this.done) return;
    const singles = [], rest = [], sl = g.slots.slice().sort(() => Math.random() - 0.5), j = () => (Math.random() - 0.5) * g.S * 0.25;
    let n = 0;
    for (const p of g.order) {
      if (p.g.pieces.length > 1) { rest.push(p); continue; }
      const s = sl.length ? sl[n++ % sl.length] : [Math.random() * (g.tw - g.cw), Math.random() * (g.th - g.ch)];
      p.x = Math.max(0, Math.min(g.tw - g.cw, s[0] + j())); p.y = Math.max(0, Math.min(g.th - g.ch, s[1] + j()));
      singles.splice(Math.floor(Math.random() * (singles.length + 1)), 0, p);
    }
    g.order = singles.concat(rest); this.dirty = true;
  }
  resize() {
    const b = this.cv.getBoundingClientRect(), dpr = (this.dpr = Math.min(2, window.devicePixelRatio || 1));
    this.cv.width = Math.max(1, Math.round(b.width * dpr)); this.cv.height = Math.max(1, Math.round(b.height * dpr));
    if (this.g) this.fit();
    this.dirty = true;
  }
  fit() { const g = this.g; if (!g) return; const b = this.cv.getBoundingClientRect(), s = Math.min(b.width / g.tw, b.height / g.th); this.view = { s, x: (b.width - g.tw * s) / 2, y: (b.height - g.th * s) / 2 }; this.dirty = true; }

  frame() {
    const g = this.g, now = Date.now();
    const counting = now < this.o.startAt;
    if (g && this.v && this.v.readyState >= 2) { if (this.v.paused) this.v.play().catch(() => {}); g.paint(); this.dirty = true; }
    if (g && g.flashes.length) { g.flashes = g.flashes.filter((f) => now - f.t < 500); this.dirty = true; }
    if (g) {
      if (counting) { this.status(`Starting in ${Math.ceil((this.o.startAt - now) / 1000)}…`); this.dirty = true; }
      else if (this.done) this.status(`✅ Solved in ${fmt((this.doneAt || now) - this.o.startAt)}`);
      else this.status(`${g.lockedN} / ${g.pieces.length} placed · ${fmt(now - this.o.startAt)}`);
    }
    if (this.dirty) { this.dirty = false; this.draw(counting); }
  }

  draw(counting) {
    const C = this.ctx, g = this.g, V = this.view, px = this.dpr || 1;
    C.setTransform(1, 0, 0, 1, 0, 0); C.clearRect(0, 0, this.cv.width, this.cv.height);
    if (!g) return;
    const lw = 1 / V.s, P = g.pad, k = g.k;
    C.setTransform(px * V.s, 0, 0, px * V.s, px * V.x, px * V.y);
    C.fillStyle = '#2a2340'; C.beginPath(); C.roundRect ? C.roundRect(0, 0, g.tw, g.th, 28) : C.rect(0, 0, g.tw, g.th); C.fill();
    C.fillStyle = '#15111f'; C.fillRect(g.ox, g.oy, g.PW, g.PH);
    if (this.done && g.lockedN === g.pieces.length) C.drawImage(g.fc, P * k, P * k, g.PW * k, g.PH * k, g.ox, g.oy, g.PW, g.PH);
    else if (!counting) {
      if (this.hint) { C.globalAlpha = 0.2; C.drawImage(g.fc, P * k, P * k, g.PW * k, g.PH * k, g.ox, g.oy, g.PW, g.PH); C.globalAlpha = 1; }
      if (g.lockedN) {
        if (!g.noAdd) { C.save(); C.translate(g.ox, g.oy); C.clip(g.locked); C.drawImage(g.fc, 0, 0, (g.PW + 2 * P) * k, (g.PH + 2 * P) * k, -P, -P, g.PW + 2 * P, g.PH + 2 * P); C.restore(); }
        else for (const p of g.pieces) if (p.locked) this.img(C, p);
      }
    }
    C.strokeStyle = 'rgba(255,255,255,.2)'; C.lineWidth = 2 * lw; C.strokeRect(g.ox, g.oy, g.PW, g.PH);
    if (counting) {
      C.fillStyle = '#ffcf4a'; C.textAlign = 'center'; C.textBaseline = 'middle'; C.font = `800 ${g.PH * 0.4}px system-ui, sans-serif`;
      C.fillText(String(Math.ceil((this.o.startAt - Date.now()) / 1000)), g.ox + g.PW / 2, g.oy + g.PH / 2);
      return;
    }
    const dg = this.drag ? this.drag.g : null;
    for (const p of g.order) if (p.g !== dg) this.piece(C, p, lw);
    if (dg) {
      for (const p of dg.pieces) { C.save(); C.translate(p.x, p.y); C.shadowColor = 'rgba(0,0,0,.55)'; C.shadowBlur = 22 * px * V.s; C.shadowOffsetY = 10 * px * V.s; C.fillStyle = '#000'; C.fill(p.path); C.restore(); }
      for (const p of dg.pieces) this.piece(C, p, lw);
    }
    const now = performance.now();
    for (const f of g.flashes) { const a = 1 - (now - f.t) / 500; if (a <= 0) continue; C.globalAlpha = a; C.strokeStyle = '#ff7a59'; C.lineWidth = 4 * lw; for (const p of f.ps) { C.save(); C.translate(p.x, p.y); C.stroke(p.path); C.restore(); } C.globalAlpha = 1; }
  }
  img(C, p) { const g = this.g, P = g.pad, k = g.k; C.save(); C.translate(p.x, p.y); C.clip(p.path); C.drawImage(g.fc, p.c * g.cw * k, p.r * g.ch * k, (g.cw + 2 * P) * k, (g.ch + 2 * P) * k, -P, -P, g.cw + 2 * P, g.ch + 2 * P); C.restore(); }
  piece(C, p, lw) { this.img(C, p); C.save(); C.translate(p.x, p.y); C.lineWidth = 1.5 * lw; C.strokeStyle = 'rgba(0,0,0,.55)'; C.stroke(p.path); C.translate(-0.9 * lw, -0.9 * lw); C.strokeStyle = 'rgba(255,255,255,.3)'; C.stroke(p.path); C.restore(); }

  at(r, c) { const g = this.g; return r >= 0 && c >= 0 && r < g.rows && c < g.cols ? g.pieces[r * g.cols + c] : null; }
  pick(w) {
    const g = this.g;
    for (let i = g.order.length - 1; i >= 0; i--) { const p = g.order[i], lx = w.x - p.x, ly = w.y - p.y; if (lx < -g.pad || ly < -g.pad || lx > g.cw + g.pad || ly > g.ch + g.pad) continue; if (hctx.isPointInPath(p.path, lx, ly)) return p; }
    for (let i = g.order.length - 1; i >= 0; i--) { const p = g.order[i], lx = w.x - p.x, ly = w.y - p.y; if (lx >= 0 && ly >= 0 && lx <= g.cw && ly <= g.ch) return p; }
    return null;
  }
  drop(grp) {
    const G = this.g, th = G.S * 0.3, shift = (gr, dx, dy) => { for (const p of gr.pieces) { p.x += dx; p.y += dy; } };
    let changed = true, merged = false;
    while (changed && !grp.locked) {
      changed = false; const p0 = grp.pieces[0];
      if (Math.hypot(p0.x - p0.hx, p0.y - p0.hy) < th) { shift(grp, p0.hx - p0.x, p0.hy - p0.y); this.lock(grp); break; }
      outer: for (const p of grp.pieces) for (const [dr, dc] of DIRS) {
        const q = this.at(p.r + dr, p.c + dc); if (!q || q.g === grp) continue;
        const dx = q.x - (p.x + dc * G.cw), dy = q.y - (p.y + dr * G.ch);
        if (Math.hypot(dx, dy) < th) {
          shift(grp, dx, dy);
          if (q.g.locked) this.lock(grp);
          else { const t = q.g; for (const r of grp.pieces) { r.g = t; t.pieces.push(r); } grp = t; G.order = G.order.filter((o) => o.g !== t).concat(t.pieces); changed = true; merged = true; }
          break outer;
        }
      }
    }
    if (merged && !grp.locked) G.flashes.push({ ps: grp.pieces.slice(), t: performance.now() });
    this.dirty = true;
  }
  lock(grp, quiet) {
    const G = this.g; grp.locked = true;
    for (const p of grp.pieces) {
      p.x = p.hx; p.y = p.hy; p.locked = true;
      if (!G.noAdd) try { G.locked.addPath(p.path, new DOMMatrix([1, 0, 0, 1, p.c * G.cw, p.r * G.ch])); } catch (e) { G.noAdd = true; }
    }
    G.lockedN += grp.pieces.length; G.order = G.order.filter((o) => !o.locked);
    if (!quiet) G.flashes.push({ ps: grp.pieces.slice(), t: performance.now() });
    if (G.lockedN === G.pieces.length) {
      if (!this.done) { this.done = true; this.doneAt = this.sentAt = Date.now(); if (!quiet) this.o.onDone(G.pieces.length); }
      this.view = this.view; this.fit();
    } else if (!quiet) this.o.onProg(G.lockedN, G.pieces.length);
    this.dirty = true;
  }

  bind() {
    const cv = this.cv;
    const pos = (e) => { const b = cv.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    const toW = (q) => ({ x: (q.x - this.view.x) / this.view.s, y: (q.y - this.view.y) / this.view.s });
    const clampS = (s) => { const b = cv.getBoundingClientRect(), f = Math.min(b.width / this.g.tw, b.height / this.g.th); return Math.min(f * 8, Math.max(f * 0.6, s)); };
    cv.addEventListener('pointerdown', (e) => {
      if (!this.g) return;
      e.preventDefault(); cv.setPointerCapture(e.pointerId);
      const q = pos(e); this.ptrs.set(e.pointerId, q);
      if (this.ptrs.size === 2) {
        if (this.drag) { const gr = this.drag.g; this.drag = null; this.drop(gr); }
        this.pan = null; const [a, b] = [...this.ptrs.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: this.view.s, w: toW({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }) }; return;
      }
      if (this.ptrs.size > 2) return;
      const w = toW(q), p = this.done || Date.now() < this.o.startAt ? null : this.pick(w);
      if (p) { this.drag = { g: p.g, id: e.pointerId, w }; this.g.order = this.g.order.filter((o) => o.g !== p.g).concat(p.g.pieces); }
      else this.pan = { id: e.pointerId, q, vx: this.view.x, vy: this.view.y };
      this.dirty = true;
    });
    cv.addEventListener('pointermove', (e) => {
      if (!this.ptrs.has(e.pointerId)) return;
      const q = pos(e); this.ptrs.set(e.pointerId, q);
      if (this.pinch && this.ptrs.size === 2) { const [a, b] = [...this.ptrs.values()], m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, s = clampS((this.pinch.s * Math.hypot(a.x - b.x, a.y - b.y)) / this.pinch.d); this.view = { s, x: m.x - this.pinch.w.x * s, y: m.y - this.pinch.w.y * s }; this.dirty = true; return; }
      if (this.drag && this.drag.id === e.pointerId) { const w = toW(q); for (const p of this.drag.g.pieces) { p.x += w.x - this.drag.w.x; p.y += w.y - this.drag.w.y; } this.drag.w = w; this.dirty = true; }
      else if (this.pan && this.pan.id === e.pointerId) { this.view.x = this.pan.vx + q.x - this.pan.q.x; this.view.y = this.pan.vy + q.y - this.pan.q.y; this.dirty = true; }
    });
    const up = (e) => {
      if (!this.ptrs.delete(e.pointerId)) return;
      if (this.drag && this.drag.id === e.pointerId) { const gr = this.drag.g; this.drag = null; this.drop(gr); }
      if (this.pan && this.pan.id === e.pointerId) this.pan = null;
      if (this.ptrs.size < 2) this.pinch = null;
      this.dirty = true;
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { if (!this.g) return; e.preventDefault(); const q = pos(e), w = toW(q), s = clampS(this.view.s * Math.exp(-e.deltaY * 0.0015)); this.view = { s, x: q.x - w.x * s, y: q.y - w.y * s }; this.dirty = true; }, { passive: false });
  }
}

// for tests
export const _board = () => B;
