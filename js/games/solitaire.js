import { esc, act, who } from '../util.js';

// Solitaire Race: everyone plays the SAME shuffled Klondike deal on their own device.
// The cards live only on each player's device; the host just tracks progress and the race.

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const suit = (c) => Math.floor(c / 13);
const rank = (c) => c % 13;
const red = (c) => suit(c) === 1 || suit(c) === 2;
const PLACE_BONUS = [100, 70, 50];

function rng(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function deal(seed) {
  const r = rng(seed);
  const d = [...Array(52).keys()];
  for (let i = 51; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
  const tab = [];
  let k = 0;
  for (let p = 0; p < 7; p++) {
    const pile = [];
    for (let i = 0; i <= p; i++) pile.push({ c: d[k++], up: i === p });
    tab.push(pile);
  }
  return { tab, stock: d.slice(k), waste: [], found: [[], [], [], []], moves: 0 };
}

// ---------- the solitaire rules (run on each player's own device) ----------
const canFound = (g, c) => rank(c) === g.found[suit(c)].length;
const canStack = (c, onto) => (onto == null ? rank(c) === 12 : red(c) !== red(onto) && rank(onto) === rank(c) + 1);
const homeCount = (g) => g.found.reduce((n, f) => n + f.length, 0);
function flipTops(g) { for (const pile of g.tab) { const t = pile[pile.length - 1]; if (t && !t.up) t.up = true; } }

// Where can this card (or the run starting at it) go? Returns a move or null.
function findMove(g, from) {
  let card, run = 1, src = from.where;
  if (src === 'waste') card = g.waste[g.waste.length - 1];
  else if (src === 'found') card = g.found[from.s][g.found[from.s].length - 1];
  else { const pile = g.tab[from.p]; card = pile[from.i]?.up ? pile[from.i].c : undefined; run = pile.length - from.i; }
  if (card === undefined) return null;
  if (src !== 'found' && run === 1 && canFound(g, card)) return { ...from, to: 'found' };
  for (let k = 1; k <= 7; k++) {
    const q = src === 'tab' ? (from.p + k) % 7 : k - 1;
    if (src === 'tab' && q === from.p) continue;
    const pile = g.tab[q];
    const top = pile[pile.length - 1];
    if (top && top.up && canStack(card, top.c)) return { ...from, to: 'tab', q };
    if (!top && rank(card) === 12 && !(src === 'tab' && from.i === 0)) return { ...from, to: 'tab', q };
  }
  return null;
}
function doMove(g, m) {
  let cards;
  if (m.where === 'waste') cards = [g.waste.pop()];
  else if (m.where === 'found') cards = [g.found[m.s].pop()];
  else cards = g.tab[m.p].splice(m.i).map((x) => x.c);
  if (m.to === 'found') g.found[suit(cards[0])].push(cards[0]);
  else g.tab[m.q].push(...cards.map((c) => ({ c, up: true })));
  flipTops(g);
  g.moves++;
}
function drawStock(g, n) {
  if (g.stock.length) { for (let i = 0; i < n && g.stock.length; i++) g.waste.push(g.stock.shift()); }
  else if (g.waste.length) { g.stock = g.waste; g.waste = []; }
  else return false;
  g.moves++;
  return true;
}
const canAutoFinish = (g) => !g.stock.length && !g.waste.length && g.tab.every((p) => p.every((x) => x.up)) && homeCount(g) < 52;
function autoFinish(g) {
  let moved = true;
  while (moved) {
    moved = false;
    for (let p = 0; p < 7; p++) {
      const pile = g.tab[p];
      if (pile.length && canFound(g, pile[pile.length - 1].c)) { doMove(g, { where: 'tab', p, i: pile.length - 1, to: 'found' }); moved = true; }
    }
  }
}
function hint(g) {
  if (g.waste.length && findMove(g, { where: 'waste' })) return 'w';
  for (let p = 0; p < 7; p++) { const pile = g.tab[p]; if (pile.length && canFound(g, pile[pile.length - 1].c)) return `t${p}-${pile.length - 1}`; }
  for (let p = 0; p < 7; p++) {
    const pile = g.tab[p];
    const i = pile.findIndex((x) => x.up);
    if (i < 0) continue;
    const m = findMove(g, { where: 'tab', p, i });
    const useful = i > 0 ? !pile[i - 1].up : g.tab[m?.q]?.length > 0; // reveals a card or empties a column
    if (m && m.to === 'tab' && useful) return `t${p}-${i}`;
  }
  return g.stock.length || g.waste.length ? 'stock' : null;
}

// ---------- this device's game (not shared) ----------
let L = null;
function local(s) {
  if (!L || L.seed !== s.seed) {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem('rtt-sol-' + s.seed)); } catch {}
    L = saved && saved.seed === s.seed ? { ...saved, undo: [] } : { seed: s.seed, g: deal(s.seed), undo: [], sent: -1, done: false, out: false };
  }
  return L;
}
function save() { try { sessionStorage.setItem('rtt-sol-' + L.seed, JSON.stringify({ seed: L.seed, g: L.g, sent: L.sent, done: L.done, out: L.out })); } catch {} }

const fmt = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };

function finishRace(s) {
  const scores = {};
  for (const [pid, p] of Object.entries(s.prog)) {
    const pts = 2 * (p.f || 0) + (p.place ? (PLACE_BONUS[p.place - 1] ?? 30) : 0);
    if (pts) scores[pid] = pts;
    p.pts = pts;
  }
  s.phase = 'results';
  return scores;
}

export default {
  id: 'solitaire',
  name: 'Solitaire Race',
  emoji: '🃏',
  blurb: 'Everyone plays the same shuffled deck of solitaire at the same time. First to clear the board wins!',
  minPlayers: 1,
  noReactions: (s) => s.phase === 'playing',
  setup: [
    { key: 'draw', label: 'Cards to draw', default: '1', options: [['1', 'Draw 1 (easier)'], ['3', 'Draw 3 (classic)']] },
    { key: 'time', label: 'Time limit', default: '15', options: [['10', '10 minutes'], ['15', '15 minutes'], ['20', '20 minutes'], ['0', 'No limit']] },
  ],

  init(ctx, st) {
    const minutes = +st.time || 0;
    return { phase: 'playing', seed: Math.floor(Math.random() * 2e9), draw: +st.draw || 1, minutes, start: ctx.now, deadline: minutes ? ctx.now + minutes * 60000 : 0, prog: {} };
  },

  reduce(ctx, s, from, a) {
    s.prog = s.prog || {};
    if (a.type === 'progress' && s.phase === 'playing') {
      const p = s.prog[from] || { f: 0 };
      if (p.place || p.out) return null;
      p.f = Math.max(0, Math.min(52, +a.f || 0));
      p.m = +a.m || 0;
      if (a.done && p.f === 52) {
        p.place = Object.values(s.prog).filter((x) => x.place).length + 1;
        p.time = ctx.now - s.start;
      }
      if (a.out) p.out = true;
      s.prog[from] = p;
      if (ctx.players.every((pl) => s.prog[pl.id]?.place || s.prog[pl.id]?.out)) return { state: s, scores: finishRace(s) };
      return { state: s };
    }
    if (a.type === 'end' && s.phase === 'playing' && ctx.isControl(from)) return { state: s, scores: finishRace(s) };
    if (a.type === 'again' && s.phase === 'results' && ctx.isControl(from)) {
      return { state: { ...this.init(ctx, { draw: s.draw, time: s.minutes }) } };
    }
    return null;
  },

  tick(ctx, s) {
    s.prog = s.prog || {};
    if (s.phase === 'playing' && s.deadline && ctx.now > s.deadline) return { state: s, scores: finishRace(s) };
    return null;
  },

  // Taps on this device's own cards
  local(d, { send }) {
    if (!L) return;
    const g = L.g;
    L.hint = null; L.bad = null;
    if (L.done || L.out) return;
    const snap = JSON.stringify(g);
    let changed = false;
    if (d.g === 'stock') changed = drawStock(g, L.draw || 1);
    else if (d.g === 'waste' || d.g === 'found' || d.g === 'tab') {
      const from = d.g === 'tab' ? { where: 'tab', p: +d.p, i: +d.i } : d.g === 'found' ? { where: 'found', s: +d.s } : { where: 'waste' };
      const m = findMove(g, from);
      if (m) { doMove(g, m); changed = true; } else L.bad = d.g === 'tab' ? `t${d.p}-${d.i}` : d.g === 'found' ? 'f' + d.s : 'w';
    } else if (d.g === 'undo') {
      const prev = L.undo.pop();
      if (prev) { L.g = JSON.parse(prev); }
      save();
      return;
    } else if (d.g === 'hint') { L.hint = hint(g) || 'none'; return; }
    else if (d.g === 'auto' && canAutoFinish(g)) { autoFinish(g); changed = true; }
    else if (d.g === 'giveup') {
      if (!L.armed) { L.armed = true; setTimeout(() => { if (L) L.armed = false; }, 3000); return; }
      L.out = true;
      send({ type: 'progress', f: homeCount(g), m: g.moves, out: true });
      save();
      return;
    }
    if (changed) {
      L.undo.push(snap);
      if (L.undo.length > 200) L.undo.shift();
      const f = homeCount(g);
      if (f === 52) L.done = true;
      if (f !== L.sent || L.done) { L.sent = f; send({ type: 'progress', f, m: g.moves, done: L.done }); }
      save();
    }
  },

  view(v) {
    const { s, me, control, player } = v;
    s.prog = s.prog || {};
    const elapsed = v.now - s.start;
    const clock = s.deadline
      ? `<div class="timer sol-clock" data-fmt="mmss" data-deadline="${s.deadline}" data-total="${s.minutes * 60000}"><span class="t">${fmt(s.deadline - v.now)}</span> left<div class="bar"><i style="width:${100 * Math.max(0, s.deadline - v.now) / (s.minutes * 60000)}%"></i></div></div>` : '';

    const board = (title) => {
      const rows = v.allPlayers.filter((p) => s.prog[p.id] || v.isOnline(p.id)).map((p) => ({ p, x: s.prog[p.id] || { f: 0 } }))
        .sort((a, b) => (a.x.place || 99) - (b.x.place || 99) || (b.x.f || 0) - (a.x.f || 0));
      return `<div class="card race"><h3>${title}</h3>${rows.map(({ p, x }) => `
        <div class="racerow"><div class="rname">${who(p)}</div>
          <div class="rbar"><i style="width:${(100 * (x.f || 0)) / 52}%"></i></div>
          <div class="rstat">${x.place ? `🏁 #${x.place} ${fmt(x.time)}` : x.out ? `🏳️ ${x.f}/52` : `${x.f || 0}/52`}${s.phase === 'results' && x.pts ? ` <b>+${x.pts}</b>` : ''}</div></div>`).join('')}</div>`;
    };

    if (s.phase === 'results') {
      return `<h2 class="center">🃏 Race over!</h2>` + board('Final standings') +
        (control ? `<div class="row"><button class="primary" ${act('again')}>Play again (new deal)</button><button class="ghost" ${act('core:end')}>Game menu</button></div>` : `<p class="muted center">Waiting for the next game…</p>`);
    }

    if (!me) {
      return `<p class="center muted">Everyone has the same deal · Draw ${s.draw}</p>` + clock + board('The race') +
        (control ? `<button class="small ghost" ${act('end')}>End the race now</button>` : '');
    }

    const Lx = local(s);
    Lx.draw = s.draw;
    const g = Lx.g;
    const f = homeCount(g);
    const mine = s.prog[me] || {};
    const cls = (id) => (Lx.hint === id ? ' hint' : '') + (Lx.bad === id ? ' nope' : '');
    const face = (c, attrs, id, style = '') => `<button class="pc up${red(c) ? ' red' : ''}${cls(id)}" ${attrs} style="${style}"><span class="cr">${RANKS[rank(c)]}${SUITS[suit(c)]}</span><span class="cs">${SUITS[suit(c)]}</span></button>`;

    const top = `<div class="sol-top">
      <button class="pc ${g.stock.length ? 'back' : 'empty'}${cls('stock')}" data-g="stock">${g.stock.length ? `<span class="cnt">${g.stock.length}</span>` : '↻'}</button>
      <div class="sslot">${g.waste.length ? face(g.waste[g.waste.length - 1], 'data-g="waste"', 'w') : '<div class="pc empty"></div>'}</div>
      <div></div>
      ${g.found.map((fd, si) => `<div class="sslot">${fd.length ? face(fd[fd.length - 1], `data-g="found" data-s="${si}"`, 'f' + si) : `<div class="pc empty suit${si === 1 || si === 2 ? ' red' : ''}">${SUITS[si]}</div>`}</div>`).join('')}
    </div>`;

    const tab = `<div class="sol-tab">${g.tab.map((pile, p) => {
      let y = 0;
      const cards = pile.map((x, i) => {
        const st = `top:${y.toFixed(2)}em`;
        y += x.up ? 1.45 : 0.55;
        return x.up ? face(x.c, `data-g="tab" data-p="${p}" data-i="${i}"`, `t${p}-${i}`, st) : `<div class="pc back" style="${st}"></div>`;
      }).join('');
      const h = (pile.length ? y - (pile[pile.length - 1].up ? 1.45 : 0.55) : 0) + 4.2;
      return `<div class="pile" style="height:${h.toFixed(2)}em">${pile.length ? cards : '<div class="pc empty"></div>'}</div>`;
    }).join('')}</div>`;

    let banner = '';
    if (Lx.done || mine.place) banner = `<div class="result good">🎉 You cleared the board!${mine.place ? ` #${mine.place} in ${fmt(mine.time)}` : ''}</div>`;
    else if (Lx.out || mine.out) banner = `<div class="result bad">🏳️ You're out with ${f}/52 cards home. Watch the others finish!</div>`;
    else if (Lx.hint === 'none') banner = `<div class="msg bad">No moves left. You can give up, or undo and try another way.</div>`;

    const others = v.players.filter((p) => p.id !== me).map((p) => {
      const x = s.prog[p.id] || {};
      return `<span class="chip in" title="${esc(p.name)}">${esc(p.avatar)} ${x.place ? '🏁' : (x.f || 0)}</span>`;
    }).join('');

    const tools = Lx.done || Lx.out ? '' : `<div class="sol-tools">
      <button data-g="undo" ${Lx.undo.length ? '' : 'disabled'}>↩ Undo</button>
      <button data-g="hint">💡 Hint</button>
      ${canAutoFinish(g) ? '<button class="primary" data-g="auto">✨ Finish</button>' : `<button data-g="giveup" class="${Lx.armed ? 'armed' : ''}">${Lx.armed ? 'Tap again' : '🏳️ Give up'}</button>`}
    </div>`;

    return `<div class="sol-head"><span>🏠 <b>${f}</b>/52</span><span>Moves ${g.moves}</span><span>${s.deadline ? `⏱ <span class="sol-left" data-fmt="mmss" data-deadline="${s.deadline}" data-total="${s.minutes * 60000}"><span class="t">${fmt(s.deadline - v.now)}</span></span>` : `⏱ ${fmt(elapsed)}`}</span></div>
      ${banner}<div class="sol">${top}${tab}</div>${tools}
      ${others ? `<div class="answered">${others}</div>` : ''}
      ${control && v.players.length > 1 ? `<button class="small ghost" ${act('end')}>End the race for everyone</button>` : ''}`;
  },
};
export const _engine = { deal, findMove, doMove, drawStock, homeCount, hint, canAutoFinish, autoFinish };
