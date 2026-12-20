import { esc, act, who } from '../util.js';

// Dutch Dash (a Dutch Blitz-style game): everyone plays their OWN 40-card deck at the same time.
// Shared "Dutch piles" in the middle build UP 1→10 in one color; anyone can play on any of them.
// Your 3 Post piles build DOWN, alternating boy (red/blue) and girl (green/yellow) cards.
// Empty your 10-card Blitz pile and the round ends. +1 per card in the middle, −2 per card left in Blitz.
// The host owns the middle and decides who got there first (same pattern as Nerts).

const COLORS = ['Red', 'Blue', 'Green', 'Yellow'];
const nm = (c) => `${COLORS[c >= 0 ? Math.floor(c / 10) : 0]} ${(c % 10) + 1}`;
const color = (c) => Math.floor(c / 10);
const val = (c) => (c % 10) + 1;
const boy = (c) => color(c) < 2; // red & blue = boy cards, green & yellow = girl cards
const key = (c) => 'c' + c; // object keys must not look like array indexes in Firebase
const POSTS = 3, BLITZ = 10;

function rng(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (str) => { let h = 11; for (const ch of String(str)) h = (h * 31 + ch.charCodeAt(0)) | 0; return h; };
function deal(seed) {
  const r = rng(seed);
  const d = [...Array(40).keys()];
  for (let i = 39; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return { blitz: d.slice(0, BLITZ), posts: [[d[10]], [d[11]], [d[12]]], stock: d.slice(13), waste: [] };
}

// Does the shared middle take this card right now (as far as this device knows)?
const centerTakes = (center, c) => val(c) === 1 || (center || []).some((p) => p.k === color(c) && p.v === val(c) - 1 && p.v < 10);
// Post piles count down, boy/girl alternating
const stacks = (c, onto) => onto !== undefined && boy(c) !== boy(onto) && val(onto) === val(c) + 1;

function norm(s) { s.center = s.center || []; s.acc = s.acc || {}; s.rej = s.rej || {}; s.played = s.played || {}; s.left = s.left || {}; s.totals = s.totals || {}; s.done = s.done || 0; return s; }

function endRound(ctx, s, caller) {
  const scores = {};
  s.roundPts = {};
  for (const p of ctx.allPlayers) {
    if (s.played[p.id] === undefined && s.left[p.id] === undefined) continue;
    const pts = (s.played[p.id] || 0) - 2 * (s.left[p.id] ?? BLITZ);
    s.roundPts[p.id] = pts;
    s.totals[p.id] = (s.totals[p.id] || 0) + pts;
    if (pts > 0) scores[p.id] = pts;
  }
  s.caller = caller || null;
  const top = Math.max(0, ...Object.values(s.totals));
  s.phase = (s.target ? top >= s.target : s.round + 1 >= 1) ? 'over' : 'results';
  return scores;
}

// ---------- this device's own cards ----------
let L = null;
function local(s, me) {
  const seed = (s.seed ^ hash(me)) | 0;
  if (!L || L.seed !== seed) {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem('rtt-dutch-' + seed)); } catch {}
    L = saved && saved.seed === seed ? saved : { seed, ...deal(seed), pending: {}, rejSeen: {}, sentLeft: -1 };
  }
  return L;
}
function save() { try { sessionStorage.setItem('rtt-dutch-' + L.seed, JSON.stringify(L)); } catch {} }
const top = (a) => a[a.length - 1];
// Take card c off the top of wherever it is on my side.
function remove(c) {
  if (top(L.blitz) === c) { L.blitz.pop(); return true; }
  if (top(L.waste) === c) { L.waste.pop(); return true; }
  for (const p of L.posts) if (top(p) === c) { p.pop(); return true; }
  return false;
}
// An empty Post pile is filled straight away from the top of the Blitz pile.
function refill() {
  const pend = Object.values(L.pending);
  for (const p of L.posts) {
    if (!p.length && L.blitz.length && !pend.includes(top(L.blitz))) p.push(L.blitz.pop());
  }
}
function report(send) {
  if (L.blitz.length !== L.sentLeft && send) { L.sentLeft = L.blitz.length; send({ type: 'left', n: L.blitz.length }); }
}
// Apply the host's decisions about cards I tried to play to the middle.
function sync(s, me, send) {
  const acc = s.acc[me] || {}, rej = s.rej[me] || {};
  let changed = false;
  for (const k of Object.keys(L.pending)) {
    if (acc[k]) { L.msg = `✅ ${nm(L.pending[k])} went to the middle (+1 point)`; remove(L.pending[k]); delete L.pending[k]; changed = true; }
    else if (rej[k] && rej[k] !== L.rejSeen[k]) { L.rejSeen[k] = rej[k]; L.bad = L.pending[k]; L.msg = `😬 Too slow! Someone else played on that pile first.`; delete L.pending[k]; changed = true; }
  }
  if (changed) { refill(); save(); }
  report(send);
}

function howToHtml(st = {}) {
  const draw = st.draw === '1' ? '1 card' : '3 cards';
  return `<div class="sh-how">
    <p><b>🎯 Goal:</b> get rid of your <b>Blitz pile</b> (10 cards) before anyone else. There are no turns, everyone plays at once!</p>
    <p><b>🟥 The middle (Dutch piles):</b> anyone can start one with a <b>1</b>. Then build it <b>up</b> to 10 in the <b>same color</b>. Anyone's cards can go on anyone's pile, so be quick.</p>
    <p><b>📚 Your 3 Post piles:</b> build <b>down</b>, switching between <b>👦 boy</b> cards (red, blue) and <b>👧 girl</b> cards (green, yellow). Example: a green 6 on a red 7. When a Post pile empties, your next Blitz card fills it.</p>
    <p><b>🪵 Your Wood pile:</b> tap the deck to flip ${draw}. Only the top flipped card can be played. When it runs out, tap ↻ to start it over.</p>
    <p><b>👆 Playing:</b> tap a card. It goes to the middle if it fits, otherwise onto one of your Post piles.</p>
    <p><b>🏁 Scoring:</b> when someone empties their Blitz pile, the round ends. <b>+1</b> for each card you got into the middle, <b>−2</b> for each card still in your Blitz pile. ${st.target === '0' ? 'One round decides it.' : `First to <b>${st.target || 75}</b> points wins.`}</p>
  </div>`;
}

export default {
  id: 'dutch',
  name: 'Dutch Dash',
  emoji: '🌷',
  blurb: 'A Dutch Blitz-style race: everyone plays their own deck at once, building shared color piles 1 to 10 in the middle. First to empty their Blitz pile ends the round! Start it by yourself to practice.',
  minPlayers: 1,
  noReactions: (s) => s.phase === 'playing',
  howTo: (st) => howToHtml(st),
  setup: [
    { key: 'target', label: 'Play to', default: '75', options: [['75', '75 points (classic)'], ['50', '50 points'], ['30', '30 points (quick)'], ['0', 'Just 1 round']] },
    { key: 'draw', label: 'Cards to flip from your Wood pile', default: '3', options: [['3', '3 at a time (classic)'], ['1', '1 at a time (easier)']] },
  ],

  init(ctx, st) {
    return { phase: 'playing', round: 0, target: +st.target || 0, draw: +st.draw || 3, seed: Math.floor(Math.random() * 2e9), center: [], done: 0, acc: {}, rej: {}, played: {}, left: {}, totals: {}, n: 0 };
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (a.type === 'play' && s.phase === 'playing') {
      const c = +a.c;
      if (!(c >= 0 && c < 40)) return null;
      const k = key(c);
      if (s.acc[from]?.[k]) return null;
      let ok = false;
      if (val(c) === 1) { s.center.push({ k: color(c), v: 1, by: from }); ok = true; }
      else {
        const i = s.center.findIndex((p) => p.k === color(c) && p.v === val(c) - 1);
        if (i >= 0) {
          ok = true;
          if (val(c) === 10) { s.center.splice(i, 1); s.done += 1; } // finished piles leave the table
          else { s.center[i].v = val(c); s.center[i].by = from; }
        }
      }
      if (ok) {
        s.acc[from] = { ...(s.acc[from] || {}), [k]: 1 };
        s.played[from] = (s.played[from] || 0) + 1;
      } else {
        s.n = (s.n || 0) + 1;
        s.rej[from] = { ...(s.rej[from] || {}), [k]: s.n };
      }
      return { state: s };
    }
    if (a.type === 'left' && s.phase === 'playing') {
      s.left[from] = Math.max(0, Math.min(BLITZ, +a.n || 0));
      if (s.left[from] === 0) return { state: s, scores: endRound(ctx, s, from) };
      return { state: s };
    }
    if (a.type === 'end' && s.phase === 'playing' && ctx.isControl(from)) return { state: s, scores: endRound(ctx, s, null) };
    if (a.type === 'again' && s.phase === 'results' && ctx.isControl(from)) {
      return { state: { ...s, phase: 'playing', round: s.round + 1, seed: Math.floor(Math.random() * 2e9), center: [], done: 0, acc: {}, rej: {}, played: {}, left: {}, caller: null, roundPts: {} } };
    }
    return null;
  },

  local(d, { send }) {
    if (!L) return;
    L.bad = null;
    const src = d.g;
    if (src === 'flip') {
      if (L.stock.length) { for (let i = 0; i < (L.draw || 3) && L.stock.length; i++) L.waste.push(L.stock.shift()); L.msg = 'You flipped your Wood pile. Only the top flipped card can be played.'; }
      else if (L.waste.length) {
        // Start the Wood pile over, moving one card to the bottom so a stuck order changes.
        L.stock = L.waste; L.waste = [];
        if (L.stock.length > 1) L.stock.push(L.stock.shift());
        L.msg = 'Wood pile started over.';
      }
      save();
      return;
    }
    let c, from = null;
    if (src === 'blitz') c = top(L.blitz);
    else if (src === 'waste') c = top(L.waste);
    else if (src === 'post') { from = +d.w; c = top(L.posts[from]); }
    const pend = Object.values(L.pending);
    if (c === undefined || pend.includes(c)) return;
    // 1) the shared middle
    if (centerTakes(L.center, c)) {
      L.msg = `${nm(c)} → the middle…`;
      L.pending[key(c)] = c;
      send({ type: 'play', c });
      save();
      return;
    }
    // 2) one of my Post piles (counting down, boy/girl alternating)
    const target = [0, 1, 2].find((q) => q !== from && !pend.includes(top(L.posts[q])) && stacks(c, top(L.posts[q])));
    if (target === undefined) {
      L.bad = c;
      L.msg = val(c) === 10 || !L.center.length ? `${nm(c)} doesn't fit anywhere yet. Try another card or flip the Wood pile.` : `${nm(c)} doesn't fit anywhere yet. The middle needs a ${COLORS[color(c)]} ${val(c) - 1} first, or a Post with a ${boy(c) ? 'girl' : 'boy'} ${val(c) + 1}.`;
      return;
    }
    const onto = top(L.posts[target]);
    remove(c);
    L.posts[target].push(c);
    L.msg = `${nm(c)} → onto your ${nm(onto)} (Posts count down, 👦/👧 switching)`;
    refill();
    save();
    report(send);
  },

  view(v) {
    const { s, me, control, player } = v;
    norm(s);
    const face = (c, attrs = '', extra = '', style = '') => `<button class="pc up db db${color(c)}${extra}" ${attrs} style="${style}" title="${COLORS[color(c)]} ${val(c)}"><span class="cr">${val(c)}</span><span class="dbn">${val(c)}</span><span class="dbg">${boy(c) ? '👦' : '👧'}</span></button>`;
    const center = (big) => `<div class="nz-center ${big ? 'big' : ''}">${s.center.length ? s.center.map((p) => {
      const c = p.k * 10 + p.v - 1;
      return `<div class="nz-pile ${p.by === me ? 'mine' : ''}" title="${esc(player(p.by)?.name || '')}">${face(c, 'tabindex="-1"')}<span class="nz-by">${esc(player(p.by)?.avatar || '')}</span></div>`;
    }).join('') : '<p class="muted">The middle is empty. Play a 1 to start a pile!</p>'}</div>${s.done ? `<p class="center muted small">✅ ${s.done} pile${s.done > 1 ? 's' : ''} finished to 10</p>` : ''}`;

    const standings = (title, showRound) => {
      const rows = v.allPlayers.filter((p) => s.played[p.id] !== undefined || s.left[p.id] !== undefined || s.totals[p.id] !== undefined || v.isOnline(p.id))
        .sort((a, b) => (showRound ? (s.totals[b.id] || 0) - (s.totals[a.id] || 0) : (s.left[a.id] ?? BLITZ) - (s.left[b.id] ?? BLITZ)));
      return `<div class="card race"><h3>${title}</h3>${rows.map((p) => {
        const left = s.left[p.id] ?? BLITZ;
        return `<div class="racerow"><div class="rname">${who(p)}${s.caller === p.id ? ' 🌷' : ''}</div>
          <div class="rbar"><i style="width:${(100 * (BLITZ - left)) / BLITZ}%"></i></div>
          <div class="rstat">${showRound ? `${(s.roundPts?.[p.id] ?? 0) >= 0 ? '+' : ''}${s.roundPts?.[p.id] ?? 0} · total ${s.totals[p.id] || 0}` : `${left} in Blitz · ${s.played[p.id] || 0} played`}</div></div>`;
      }).join('')}</div>`;
    };
    const goal = s.target ? `Round ${s.round + 1} · first to ${s.target}` : 'One round';

    if (s.phase === 'results' || s.phase === 'over') {
      const caller = s.caller ? `<div class="farkle-bang nz">BLITZ! 🌷</div><p class="center">${who(player(s.caller))} emptied their Blitz pile!</p>` : '<h2 class="center">Round over</h2>';
      const best = Object.entries(s.totals).sort((a, b) => b[1] - a[1])[0];
      return `<div class="roundinfo">${goal}</div>` + caller +
        `<p class="center muted">+1 for each card you played to the middle, −2 for each card left in your Blitz pile</p>` +
        standings(s.phase === 'over' ? 'Final scores' : 'Scores so far', true) +
        (s.phase === 'over' && best ? `<div class="result good">🏆 ${who(player(best[0]))} wins with ${best[1]}!</div>` : '') +
        (control ? (s.phase === 'over' ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : `<button class="big primary" ${act('again')}>Deal round ${s.round + 2}</button>`) : `<p class="muted center">Waiting for the next round…</p>`);
    }

    if (!me) {
      return `<div class="roundinfo">${goal}</div><h3 class="center">The Dutch piles</h3>` + center(true) + standings('Race to empty the Blitz pile', false) +
        `<details class="rules"><summary>📖 How to play</summary>${howToHtml({ target: String(s.target), draw: String(s.draw) })}</details>` +
        (control ? `<button class="small ghost" ${act('end')}>Everyone stuck? End the round</button>` : '');
    }

    const Lx = local(s, me);
    Lx.draw = s.draw;
    Lx.center = s.center;
    sync(s, me, v.send);
    const pend = new Set(Object.values(Lx.pending));
    const fits = (c, from) => c !== undefined && !pend.has(c) && (centerTakes(s.center, c) || [0, 1, 2].some((q) => q !== from && stacks(c, top(Lx.posts[q]))));
    const playable = new Set([[top(Lx.blitz), -1], [top(Lx.waste), -1], ...Lx.posts.map((p, q) => [top(p), q])].filter(([c, f]) => fits(c, f)).map(([c]) => c));
    const fx = (c) => (pend.has(c) ? ' pending' : '') + (Lx.bad === c ? ' nope' : '') + (playable.has(c) ? ' hint' : '');

    const bTop = top(Lx.blitz);
    const blitzPile = `<div class="sslot nz-nerts"><div class="nz-label">BLITZ <b>${Lx.blitz.length}</b></div>${bTop !== undefined ? face(bTop, 'data-g="blitz"', fx(bTop)) : '<div class="pc empty">🌷</div>'}</div>`;
    const posts = Lx.posts.map((p, wi) => {
      let y = 0;
      const cards = p.map((c, i) => { const st = `top:${y.toFixed(2)}em`; y += 1.45; return face(c, i === p.length - 1 ? `data-g="post" data-w="${wi}"` : 'tabindex="-1"', fx(c), st); }).join('');
      return `<div class="pile" style="height:${(Math.max(0, p.length - 1) * 1.45 + 4.2).toFixed(2)}em">${p.length ? cards : '<div class="pc empty"></div>'}</div>`;
    }).join('');
    const wTop = top(Lx.waste);
    const deck = `<div class="sslot"><div class="nz-label">WOOD</div><button class="pc ${Lx.stock.length ? 'back' : 'empty'}" data-g="flip">${Lx.stock.length ? `<span class="cnt">${Lx.stock.length}</span>` : '↻'}</button></div>
      <div class="sslot"><div class="nz-label">&nbsp;</div>${wTop !== undefined ? face(wTop, 'data-g="waste"', fx(wTop)) : '<div class="pc empty"></div>'}</div>`;

    const tip = Lx.msg ? esc(Lx.msg) : playable.size ? 'Glowing cards can be played. Tap one!' : 'Nothing fits right now. Tap the Wood pile to flip more cards.';
    return `<div class="roundinfo">${goal} · tap a card to play it</div>
      <p class="db-tip">${tip}</p>
      <div class="nz-mid"><div class="nz-label center">The Dutch piles (everyone's)</div>${center(false)}</div>
      <div class="sol nz-me">
        <div class="sol-top nz-row">${blitzPile}<div></div>${posts}</div>
        <div class="sol-top nz-row">${deck}</div>
      </div>
      <p class="center muted">Middle: same color, 1 up to 10. Your Posts: count down, 👦 and 👧 take turns.</p>
      <details class="rules"><summary>📖 How to play</summary>${howToHtml({ target: String(s.target), draw: String(s.draw) })}</details>
      ${standings('Everyone', false)}
      ${control ? `<button class="small ghost" ${act('end')}>Everyone stuck? End the round</button>` : ''}`;
  },
};
export const _dutch = { deal, centerTakes, stacks };
