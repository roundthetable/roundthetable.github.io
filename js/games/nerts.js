import { esc, act, who } from '../util.js';

// Nerts ("wild solitaire"): everyone plays their OWN deck at once, racing to play cards onto
// SHARED piles in the middle. Empty your 13-card Nerts pile and shout NERTS to end the round.
// The host owns the shared piles and decides who got there first.

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const suit = (c) => Math.floor(c / 13);
const rank = (c) => c % 13;
const red = (c) => suit(c) === 1 || suit(c) === 2;
const key = (c) => 'c' + c; // object keys must not look like array indexes in Firebase

function rng(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (str) => { let h = 7; for (const ch of String(str)) h = (h * 31 + ch.charCodeAt(0)) | 0; return h; };
function deal(seed) {
  const r = rng(seed);
  const d = [...Array(52).keys()];
  for (let i = 51; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  return { nerts: d.slice(0, 13), work: [[d[13]], [d[14]], [d[15]], [d[16]]], stock: d.slice(17), waste: [] };
}

// Does the shared middle accept this card right now (as far as this device knows)?
const centerTakes = (center, c) => rank(c) === 0 || (center || []).some((p) => p.s === suit(c) && p.r === rank(c) - 1);
const stacks = (c, onto) => onto === undefined || (red(c) !== red(onto) && rank(onto) === rank(c) + 1);

function norm(s) { s.center = s.center || []; s.acc = s.acc || {}; s.rej = s.rej || {}; s.played = s.played || {}; s.left = s.left || {}; s.totals = s.totals || {}; return s; }

function endRound(ctx, s, caller) {
  const scores = {};
  s.roundPts = {};
  for (const p of ctx.allPlayers) {
    if (s.played[p.id] === undefined && s.left[p.id] === undefined) continue;
    const pts = (s.played[p.id] || 0) - 2 * (s.left[p.id] ?? 13);
    s.roundPts[p.id] = pts;
    s.totals[p.id] = (s.totals[p.id] || 0) + pts;
    if (pts > 0) scores[p.id] = pts;
  }
  s.caller = caller || null;
  s.phase = s.round + 1 >= s.rounds ? 'over' : 'results';
  return scores;
}

// ---------- this device's own cards ----------
let L = null;
function local(s, me) {
  const seed = (s.seed ^ hash(me)) | 0;
  if (!L || L.seed !== seed) {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem('rtt-nerts-' + seed)); } catch {}
    L = saved && saved.seed === seed ? saved : { seed, ...deal(seed), pending: {}, rejSeen: {}, sentLeft: -1 };
  }
  return L;
}
function save() { try { sessionStorage.setItem('rtt-nerts-' + L.seed, JSON.stringify(L)); } catch {} }
// Where is card c on my side? Only top cards can be played to the middle.
function remove(c) {
  if (L.nerts[L.nerts.length - 1] === c) { L.nerts.pop(); return true; }
  if (L.waste[L.waste.length - 1] === c) { L.waste.pop(); return true; }
  for (const w of L.work) if (w[w.length - 1] === c) { w.pop(); return true; }
  return false;
}
// Apply the host's decisions about cards I tried to play to the middle.
function sync(s, me, send) {
  const acc = s.acc[me] || {}, rej = s.rej[me] || {};
  let changed = false;
  for (const k of Object.keys(L.pending)) {
    if (acc[k]) { remove(L.pending[k]); delete L.pending[k]; changed = true; }
    else if (rej[k] && rej[k] !== L.rejSeen[k]) { L.rejSeen[k] = rej[k]; L.bad = L.pending[k]; delete L.pending[k]; changed = true; }
  }
  if (changed) save();
  if (L.nerts.length !== L.sentLeft && send) { L.sentLeft = L.nerts.length; send({ type: 'left', n: L.nerts.length }); }
}

export default {
  id: 'nerts',
  name: 'Nerts (Wild Solitaire)',
  emoji: '⚡',
  blurb: 'Everyone plays their own solitaire at the same time, racing to slap cards onto shared piles in the middle. Fast and chaotic!',
  minPlayers: 2,
  noReactions: (s) => s.phase === 'playing',
  setup: [
    { key: 'rounds', label: 'Rounds', default: '3', options: [['1', '1'], ['3', '3'], ['5', '5']] },
    { key: 'draw', label: 'Cards to flip from your deck', default: '3', options: [['1', '1 at a time (easier)'], ['3', '3 at a time (classic)']] },
  ],

  init(ctx, st) {
    return { phase: 'playing', round: 0, rounds: +st.rounds || 3, draw: +st.draw || 3, seed: Math.floor(Math.random() * 2e9), center: [], acc: {}, rej: {}, played: {}, left: {}, totals: {}, n: 0 };
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (a.type === 'play' && s.phase === 'playing') {
      const c = +a.c;
      if (!(c >= 0 && c < 52)) return null;
      const k = key(c);
      if (s.acc[from]?.[k]) return null;
      let ok = false;
      if (rank(c) === 0) { s.center.push({ s: suit(c), r: 0, by: from }); ok = true; }
      else {
        const pile = s.center.find((p) => p.s === suit(c) && p.r === rank(c) - 1);
        if (pile) { pile.r = rank(c); pile.by = from; ok = true; }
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
      s.left[from] = Math.max(0, Math.min(13, +a.n || 0));
      if (s.left[from] === 0) return { state: s, scores: endRound(ctx, s, from) };
      return { state: s };
    }
    if (a.type === 'end' && s.phase === 'playing' && ctx.isControl(from)) return { state: s, scores: endRound(ctx, s, null) };
    if (a.type === 'again' && s.phase === 'results' && ctx.isControl(from)) {
      return { state: { ...s, phase: 'playing', round: s.round + 1, seed: Math.floor(Math.random() * 2e9), center: [], acc: {}, rej: {}, played: {}, left: {}, caller: null, roundPts: {} } };
    }
    return null;
  },

  local(d, { send, me }) {
    if (!L) return;
    L.bad = null;
    const src = d.g;
    if (src === 'flip') {
      if (L.stock.length) { for (let i = 0; i < (L.draw || 3) && L.stock.length; i++) L.waste.push(L.stock.shift()); }
      else if (L.waste.length) { L.stock = L.waste; L.waste = []; }
      save();
      return;
    }
    let c, run = null;
    if (src === 'nerts') c = L.nerts[L.nerts.length - 1];
    else if (src === 'waste') c = L.waste[L.waste.length - 1];
    else if (src === 'work') { const w = L.work[+d.w]; run = { w: +d.w, i: +d.i }; c = w[+d.i]; }
    const pend = Object.values(L.pending);
    if (c === undefined || pend.includes(c)) return;
    if (run && L.work[run.w].slice(run.i).some((x) => pend.includes(x))) return;
    const isTop = !run || run.i === L.work[run.w].length - 1;
    // 1) the shared middle
    if (isTop && centerTakes(L.center, c)) {
      L.pending[key(c)] = c;
      send({ type: 'play', c });
      save();
      return;
    }
    // 2) my work piles (alternate colors, counting down; an empty pile takes anything)
    const order = [0, 1, 2, 3].filter((q) => (!run || q !== run.w) && !pend.includes(L.work[q][L.work[q].length - 1]));
    const target = order.find((q) => L.work[q].length && stacks(c, L.work[q][L.work[q].length - 1]))
      ?? order.find((q) => !L.work[q].length && !(run && run.i === 0));
    if (target === undefined) { L.bad = c; return; }
    if (src === 'nerts') L.nerts.pop();
    else if (src === 'waste') L.waste.pop();
    const cards = run ? L.work[run.w].splice(run.i) : [c];
    L.work[target].push(...cards);
    save();
    if (src === 'nerts') { L.sentLeft = L.nerts.length; send({ type: 'left', n: L.nerts.length }); }
  },

  view(v) {
    const { s, me, control, player } = v;
    norm(s);
    const face = (c, attrs = '', extra = '', style = '') => `<button class="pc up${red(c) ? ' red' : ''}${extra}" ${attrs} style="${style}"><span class="cr">${RANKS[rank(c)]}${SUITS[suit(c)]}</span><span class="cs">${SUITS[suit(c)]}</span></button>`;
    const center = (big) => `<div class="nz-center ${big ? 'big' : ''}">${s.center.length ? s.center.map((p) => {
      const c = p.s * 13 + p.r;
      return `<div class="nz-pile ${p.r === 12 ? 'done' : ''} ${p.by === me ? 'mine' : ''}" title="${esc(player(p.by)?.name || '')}">${face(c, 'tabindex="-1"')}<span class="nz-by">${esc(player(p.by)?.avatar || '')}</span></div>`;
    }).join('') : '<p class="muted">The middle is empty. Play an Ace to start a pile!</p>'}</div>`;

    const standings = (title, showRound) => {
      const rows = v.allPlayers.filter((p) => s.played[p.id] !== undefined || s.left[p.id] !== undefined || s.totals[p.id] !== undefined || v.isOnline(p.id))
        .sort((a, b) => (showRound ? (s.totals[b.id] || 0) - (s.totals[a.id] || 0) : (s.left[a.id] ?? 13) - (s.left[b.id] ?? 13)));
      return `<div class="card race"><h3>${title}</h3>${rows.map((p) => {
        const left = s.left[p.id] ?? 13;
        return `<div class="racerow"><div class="rname">${who(p)}${s.caller === p.id ? ' ⚡' : ''}</div>
          <div class="rbar"><i style="width:${(100 * (13 - left)) / 13}%"></i></div>
          <div class="rstat">${showRound ? `${(s.roundPts?.[p.id] ?? 0) >= 0 ? '+' : ''}${s.roundPts?.[p.id] ?? 0} · total ${s.totals[p.id] || 0}` : `🂠 ${left} left · ${s.played[p.id] || 0} played`}</div></div>`;
      }).join('')}</div>`;
    };

    if (s.phase === 'results' || s.phase === 'over') {
      const caller = s.caller ? `<div class="farkle-bang nz">NERTS! ⚡</div><p class="center">${who(player(s.caller))} emptied their Nerts pile!</p>` : '<h2 class="center">Round over</h2>';
      const best = Object.entries(s.totals).sort((a, b) => b[1] - a[1])[0];
      return `<div class="roundinfo">Round ${s.round + 1} of ${s.rounds}</div>` + caller +
        `<p class="center muted">+1 for each card you played to the middle, −2 for each card left in your Nerts pile</p>` +
        standings(s.phase === 'over' ? 'Final scores' : 'Round scores', true) +
        (s.phase === 'over' && best ? `<div class="result good">🏆 ${who(player(best[0]))} wins with ${best[1]}!</div>` : '') +
        (control ? (s.phase === 'over' ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : `<button class="big primary" ${act('again')}>Deal round ${s.round + 2}</button>`) : `<p class="muted center">Waiting for the next round…</p>`);
    }

    if (!me) {
      return `<div class="roundinfo">Round ${s.round + 1} of ${s.rounds}</div><h3 class="center">The middle</h3>` + center(true) + standings('Race to empty the Nerts pile', false) +
        (control ? `<button class="small ghost" ${act('end')}>Everyone stuck? End the round</button>` : '');
    }

    const Lx = local(s, me);
    Lx.draw = s.draw;
    Lx.center = s.center;
    sync(s, me, v.send);
    const pend = new Set(Object.values(Lx.pending));
    const fx = (c) => (pend.has(c) ? ' pending' : '') + (Lx.bad === c ? ' nope' : '');

    const nertsTop = Lx.nerts[Lx.nerts.length - 1];
    const nertsPile = `<div class="sslot nz-nerts"><div class="nz-label">NERTS <b>${Lx.nerts.length}</b></div>${nertsTop !== undefined ? face(nertsTop, 'data-g="nerts"', fx(nertsTop)) : '<div class="pc empty">⚡</div>'}</div>`;
    const work = Lx.work.map((w, wi) => {
      let y = 0;
      const cards = w.map((c, i) => { const st = `top:${y.toFixed(2)}em`; y += 1.45; return face(c, `data-g="work" data-w="${wi}" data-i="${i}"`, fx(c), st); }).join('');
      return `<div class="pile" style="height:${(Math.max(0, w.length - 1) * 1.45 + 4.2).toFixed(2)}em">${w.length ? cards : '<div class="pc empty"></div>'}</div>`;
    }).join('');
    const wasteTop = Lx.waste[Lx.waste.length - 1];
    const deck = `<button class="pc ${Lx.stock.length ? 'back' : 'empty'}" data-g="flip">${Lx.stock.length ? `<span class="cnt">${Lx.stock.length}</span>` : '↻'}</button>
      <div class="sslot">${wasteTop !== undefined ? face(wasteTop, 'data-g="waste"', fx(wasteTop)) : '<div class="pc empty"></div>'}</div>`;

    return `<div class="roundinfo">Round ${s.round + 1} of ${s.rounds} · tap a card to play it</div>
      <div class="nz-mid"><div class="nz-label center">The middle (everyone's)</div>${center(false)}</div>
      <div class="sol nz-me">
        <div class="sol-top nz-row">${nertsPile}<div></div>${work}</div>
        <div class="sol-top nz-row">${deck}</div>
      </div>
      <p class="center muted">Empty your Nerts pile first to end the round. Cards in the middle = +1, cards left in Nerts = −2.</p>
      ${standings('Everyone', false)}
      ${control ? `<button class="small ghost" ${act('end')}>Everyone stuck? End the round</button>` : ''}`;
  },
};
export const _nerts = { deal, centerTakes, stacks };
