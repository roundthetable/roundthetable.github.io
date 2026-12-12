import { esc, act, who, shuffle } from '../util.js';

// Casino: capture cards from the table with cards from your hand.
//  - Capture: a card takes table cards of the same rank, and (number cards) groups of cards that add up to it.
//    Face cards (J Q K) only take one card of the same rank. Aces count 1.
//  - Build: add a hand card to table cards to make a total you hold another card for; capture it on a later turn.
//    Anyone holding that total can steal it; anyone can raise a single build if they hold the new total.
//    While you own a build you can't just trail.
//  - Trail: put a card on the table.
//  Deal 4 each (and 4 to the table at the start of a hand); deal 4 more when hands run out.
//  Last capture of the hand takes whatever is left on the table.
//  Scoring each hand: most cards 3, most spades 1, Big Casino (10♦) 2, Little Casino (2♠) 1, each Ace 1, each sweep 1 (optional).
// Everything happens the moment someone acts, so nothing waits on the host's timer.

const SUITS = [
  { sym: '♠', name: 'Spades', col: '#1c2233' },
  { sym: '♥', name: 'Hearts', col: '#d32f2f' },
  { sym: '♦', name: 'Diamonds', col: '#d32f2f' },
  { sym: '♣', name: 'Clubs', col: '#1c2233' },
];
const RN = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
const R = (id) => 1 + (id % 13);
const SU = (id) => Math.floor(id / 13);
const rn = (r) => RN[r] || String(r);
const BIG = 2 * 13 + 9; // 10 of diamonds
const LITTLE = 0 * 13 + 1; // 2 of spades
const word = (id) => `${{ 1: 'Ace', 11: 'Jack', 12: 'Queen', 13: 'King' }[R(id)] || R(id)} of ${SUITS[SU(id)].name}`;
const sortHand = (a, b) => R(a) - R(b) || SU(a) - SU(b);

if (typeof document !== 'undefined' && !document.getElementById('casino-css')) {
  const st = document.createElement('style');
  st.id = 'casino-css';
  st.textContent = `
.cs { position: relative; width: 3.1em; height: 4.4em; min-height: 0; padding: 0; margin: 0; border-radius: .45em; background: #fff; color: var(--csc, #111);
  border: 1px solid #0006; box-shadow: 0 3px 6px rgba(0,0,0,.35); display: inline-flex; flex-direction: column; align-items: center; justify-content: center;
  font-weight: 900; line-height: 1; flex: none; transition: transform .12s; }
.cs .r { font-size: 1.4em; } .cs .s { font-size: 1.3em; margin-top: .08em; }
.cs .tag { position: absolute; bottom: .15em; left: 50%; transform: translateX(-50%); font-size: .42em; background: #f2b705; color: #222; padding: .1em .3em; border-radius: .3em; white-space: nowrap; }
.cs.sel { transform: translateY(-.45em); box-shadow: 0 0 0 .2em #ffd54a, 0 6px 10px rgba(0,0,0,.4); }
.cs.can { box-shadow: 0 0 0 .18em #4caf50, 0 3px 6px rgba(0,0,0,.35); }
.cs.back { background: repeating-linear-gradient(45deg, #0f5c3a 0 .3em, #157a4d .3em .6em); border: .2em solid #fff; color: #fff; }
.cs.back b { background: rgba(0,0,0,.45); padding: .15em .4em; border-radius: .3em; font-size: .85em; }
.cs-felt { background: radial-gradient(ellipse at top, #2a8a4c 0%, #1f6b3a 70%, #17542d 100%); border: 6px solid #6b4423; border-radius: 18px; padding: 10px; margin: 8px 0; color: #fff; }
.cs-felt .lbl { font-size: .8em; opacity: .9; text-transform: uppercase; letter-spacing: .5px; text-align: center; }
.cs-table { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; min-height: 4.6em; margin: 6px 0; padding-top: .45em; }
.cs-build { display: inline-flex; flex-direction: column; align-items: center; gap: 2px; padding: 4px 6px 6px; border: 2px dashed #ffd54a; border-radius: 10px; background: rgba(0,0,0,.18); cursor: pointer; color: #fff; min-height: 0; margin: 0; font: inherit; }
.cs-build .cards { display: flex; } .cs-build .cards .cs { margin-left: -1.6em; } .cs-build .cards .cs:first-child { margin-left: 0; }
.cs-build small { font-weight: 800; font-size: .75em; }
.cs-build.sel { border-style: solid; box-shadow: 0 0 0 3px #ffd54a; }
.cs-build.can { border-color: #4caf50; border-style: solid; }
.cs-hand { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin: 8px 0; padding-top: .45em; }
.cs-acts { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin: 8px 0; }
.cs-acts .big { flex: 1 1 40%; min-width: 8em; margin: 0; }
.cs-hint { text-align: center; margin: 4px 0; }
.cs-seats { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; margin: 8px 0; }
.cs-seat { border: 1px solid var(--line); border-radius: 12px; padding: 6px 8px; text-align: center; font-size: .9em; }
.cs-seat.now { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); }
.cs-score td, .cs-score th { padding: 3px 6px; text-align: center; } .cs-score td:first-child, .cs-score th:first-child { text-align: left; }
.cs-score { width: 100%; border-collapse: collapse; } .cs-score tr + tr td { border-top: 1px solid var(--line); }
body.tv .cs-felt { font-size: 1.35em; } body.tv .cs-seats { grid-template-columns: repeat(auto-fill, minmax(18vw, 1fr)); }`;
  document.head.append(st);
}

// ---------------- helpers ----------------
const itemVal = (it) => (it.b ? it.val : R(it.c));
const itemKey = (it) => (it.b ? 'b' + it.b : 'c' + it.c);
const itemCards = (it) => (it.b ? it.cards : [it.c]);

// can these values be split into groups that each add up to exactly t?
function partition(vals, t) {
  if (!vals.length) return true;
  const [first, ...rest] = vals;
  if (first > t) return false;
  if (first === t) return partition(rest, t);
  // find a subset of rest that adds up with first to t
  const n = rest.length;
  const tryFrom = (i, sum, used) => {
    if (sum === t) return partition(rest.filter((_, k) => !used.includes(k)), t);
    for (let k = i; k < n; k++) if (sum + rest[k] <= t && tryFrom(k + 1, sum + rest[k], [...used, k])) return true;
    return false;
  };
  return tryFrom(0, first, []);
}

// is capturing these table items with hand card h legal?
function captureOK(table, h, keys) {
  if (!keys.length) return false;
  const items = keys.map((k) => table.find((it) => itemKey(it) === k));
  if (items.some((it) => !it)) return false;
  const r = R(h);
  if (r > 10) return items.length === 1 && !items[0].b && R(items[0].c) === r; // face cards: one of the same rank
  if (items.some((it) => !it.b && R(it.c) > 10)) return false;
  return partition(items.map(itemVal).sort((a, b) => b - a), r);
}
// the biggest legal capture for hand card h (what the app pre-selects for you)
function bestCapture(table, h) {
  const r = R(h);
  if (r > 10) { const m = table.find((it) => !it.b && R(it.c) === r); return m ? [itemKey(m)] : []; }
  const cand = table.filter((it) => itemVal(it) <= r && !(!it.b && R(it.c) > 10));
  let best = [];
  const n = cand.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    const pick = cand.filter((_, i) => mask & (1 << i));
    const cards = pick.reduce((a, it) => a + itemCards(it).length, 0);
    const bestCards = best.reduce((a, k) => a + itemCards(table.find((it) => itemKey(it) === k)).length, 0);
    if (cards <= bestCards) continue;
    if (partition(pick.map(itemVal).sort((a, b) => b - a), r)) best = pick.map(itemKey);
  }
  return best;
}
// build totals the player could make with hand card h + these table items
function buildOptions(table, hand, h, keys, me) {
  const r = R(h);
  if (r > 10 || !keys.length) return [];
  const items = keys.map((k) => table.find((it) => itemKey(it) === k));
  if (items.some((it) => !it || (!it.b && R(it.c) > 10))) return [];
  const vals = [r, ...items.map(itemVal)];
  const total = vals.reduce((a, b) => a + b, 0);
  const out = [];
  for (let X = 1; X <= 10; X++) {
    if (total % X) continue;
    if (!hand.some((id) => id !== h && R(id) === X)) continue; // you must hold a card to capture it with
    if (items.some((it) => it.b && it.multi && it.val !== X)) continue; // a doubled-up build can't be raised
    if (!partition([...vals].sort((a, b) => b - a), X)) continue;
    out.push({ X, multi: total > X });
  }
  return out;
}

// ---------------- game rules (run by the host) ----------------
function norm(s) {
  s.order = s.order || []; s.hands = s.hands || {}; s.deck = s.deck || []; s.table = s.table || []; s.caps = s.caps || {};
  s.sweeps = s.sweeps || {}; s.totals = s.totals || {}; s.log = s.log || [];
  for (const pid of s.order) { s.hands[pid] = s.hands[pid] || []; s.caps[pid] = s.caps[pid] || []; s.sweeps[pid] = s.sweeps[pid] || 0; }
  for (const it of s.table) if (it.b) it.cards = it.cards || [];
  return s;
}
const say = (s, t) => { s.log.push(t); if (s.log.length > 6) s.log.shift(); };
const nameOf = (ctx, pid) => (ctx.allPlayers || ctx.players || []).find((p) => p.id === pid)?.name || 'Someone';
const nextOf = (s, pid) => s.order[(s.order.indexOf(pid) + 1) % s.order.length];
// you own a build and still hold the card that captures it: you have to capture or build, not just put a card down
const ownsBuild = (s, pid) => s.table.some((it) => it.b && it.owner === pid && s.hands[pid].some((id) => R(id) === it.val));

function dealHands(s) {
  // starting with the player left of the dealer, 4 cards each (fewer if the deck is short)
  let p = nextOf(s, s.dealer);
  for (let k = 0; k < s.order.length; k++) { s.hands[p] = s.deck.splice(0, 4); p = nextOf(s, p); }
}
function newHand(ctx, s) {
  s.deck = shuffle([...Array(52).keys()]);
  s.table = s.deck.splice(0, 4).map((c) => ({ c }));
  for (const pid of s.order) { s.caps[pid] = []; s.sweeps[pid] = 0; s.hands[pid] = []; }
  s.dealer = s.hand === 0 ? s.order[s.order.length - 1] : nextOf(s, s.dealer);
  dealHands(s);
  s.turn = nextOf(s, s.dealer); s.lastCap = null; s.nextB = 1; s.hand++; s.phase = 'play'; s.result = null;
  say(s, `🃏 Hand ${s.hand}: ${nameOf(ctx, s.turn)} goes first.`);
}

function afterMove(ctx, s, pid) {
  // everyone out of cards? deal again, or end the hand
  if (s.order.every((p) => !s.hands[p].length)) {
    if (s.deck.length) { dealHands(s); say(s, `🂠 New deal (${s.deck.length} cards left in the deck).`); }
    else return endHand(ctx, s);
  }
  let p = nextOf(s, pid);
  for (let k = 0; k < s.order.length && !s.hands[p].length; k++) p = nextOf(s, p);
  s.turn = p;
}

function endHand(ctx, s) {
  if (s.table.length && s.lastCap) {
    const left = s.table.flatMap(itemCards);
    s.caps[s.lastCap].push(...left);
    say(s, `${nameOf(ctx, s.lastCap)} made the last capture and takes the ${left.length} card${left.length === 1 ? '' : 's'} left.`);
  }
  s.table = [];
  // score the hand
  const pts = {}, why = {};
  for (const p of s.order) { pts[p] = 0; why[p] = []; }
  const add = (p, n, t) => { pts[p] += n; why[p].push(t); };
  const most = (f) => { const v = s.order.map(f), m = Math.max(...v); const w = s.order.filter((p, i) => v[i] === m); return w.length === 1 ? w[0] : null; };
  const mc = most((p) => s.caps[p].length); if (mc) add(mc, 3, 'most cards +3');
  const ms = most((p) => s.caps[p].filter((id) => SU(id) === 0).length); if (ms) add(ms, 1, 'most ♠ +1');
  for (const p of s.order) {
    if (s.caps[p].includes(BIG)) add(p, 2, 'Big Casino 10♦ +2');
    if (s.caps[p].includes(LITTLE)) add(p, 1, 'Little Casino 2♠ +1');
    const aces = s.caps[p].filter((id) => R(id) === 1).length; if (aces) add(p, aces, `${aces} ace${aces > 1 ? 's' : ''} +${aces}`);
    if (s.sweepsOn && s.sweeps[p]) add(p, s.sweeps[p], `${s.sweeps[p]} sweep${s.sweeps[p] > 1 ? 's' : ''} +${s.sweeps[p]}`);
  }
  for (const p of s.order) s.totals[p] = (s.totals[p] || 0) + pts[p];
  s.result = { pts, why, cards: Object.fromEntries(s.order.map((p) => [p, s.caps[p].length])), spades: Object.fromEntries(s.order.map((p) => [p, s.caps[p].filter((id) => SU(id) === 0).length])) };
  const best = Math.max(...s.order.map((p) => s.totals[p]));
  const leaders = s.order.filter((p) => s.totals[p] === best);
  s.phase = s.target && (best < s.target || leaders.length > 1) ? 'handEnd' : 'over';
}
const ranking = (s) => [...s.order].sort((a, b) => (s.totals[b] || 0) - (s.totals[a] || 0));
const nightScores = (s) => Object.fromEntries(ranking(s).map((pid, i) => [pid, [50, 30, 20][i] ?? 10]));

function doCapture(ctx, s, pid, h, keys) {
  const taken = keys.map((k) => s.table.find((it) => itemKey(it) === k));
  s.table = s.table.filter((it) => !keys.includes(itemKey(it)));
  const cards = [h, ...taken.flatMap(itemCards)];
  s.hands[pid].splice(s.hands[pid].indexOf(h), 1);
  s.caps[pid].push(...cards);
  s.lastCap = pid;
  const lastPlay = !s.deck.length && s.order.every((p) => !s.hands[p].length);
  let msg = `${nameOf(ctx, pid)} took ${cards.length - 1} card${cards.length > 2 ? 's' : ''} with the ${word(h)}`;
  if (!s.table.length && !lastPlay) { s.sweeps[pid]++; msg += s.sweepsOn ? ' — 🧹 SWEEP!' : ' and cleared the table'; }
  say(s, msg + '.');
  afterMove(ctx, s, pid);
}
function doBuild(ctx, s, pid, h, keys, X) {
  const taken = keys.map((k) => s.table.find((it) => itemKey(it) === k));
  const total = R(h) + taken.reduce((a, it) => a + itemVal(it), 0);
  s.table = s.table.filter((it) => !keys.includes(itemKey(it)));
  s.hands[pid].splice(s.hands[pid].indexOf(h), 1);
  const b = { b: s.nextB++, cards: [...taken.flatMap(itemCards), h], val: X, owner: pid, multi: total > X || taken.some((it) => it.b && it.multi) };
  s.table.push(b);
  say(s, `${nameOf(ctx, pid)} is building ${X}${b.multi ? 's' : ''}.`);
  afterMove(ctx, s, pid);
}
function doTrail(ctx, s, pid, h) {
  s.hands[pid].splice(s.hands[pid].indexOf(h), 1);
  s.table.push({ c: h });
  say(s, `${nameOf(ctx, pid)} put down the ${word(h)}.`);
  afterMove(ctx, s, pid);
}

// a phone that dropped out, or "play their turn for them"
function autoTurn(ctx, s) {
  const pid = s.turn, hand = s.hands[pid];
  let best = null;
  for (const h of hand) {
    const keys = bestCapture(s.table, h);
    const n = keys.reduce((a, k) => a + itemCards(s.table.find((it) => itemKey(it) === k)).length, 0);
    if (keys.length && (!best || n > best.n)) best = { h, keys, n };
  }
  if (best) return doCapture(ctx, s, pid, best.h, best.keys);
  const keep = (id) => (id === BIG ? 9 : id === LITTLE ? 8 : R(id) === 1 ? 7 : SU(id) === 0 ? 2 : 0);
  const h = [...hand].sort((a, b) => keep(a) - keep(b) || R(b) - R(a))[0];
  doTrail(ctx, s, pid, h);
}

export default {
  id: 'casino',
  name: 'Casino',
  emoji: '🎰',
  blurb: 'The classic capture game: take table cards that match or add up to a card in your hand, build for later, and grab the Big Casino (10♦)!',
  minPlayers: 2,
  setup: [
    { key: 'target', label: 'How long?', default: '21', options: [['0', 'One hand'], ['11', 'First to 11 points'], ['21', 'First to 21 points']] },
    { key: 'sweeps', label: 'Count sweeps?', default: 'yes', options: [['yes', 'Yes, 1 point for clearing the table'], ['no', 'No sweeps']] },
  ],

  init(ctx, st) {
    const s = { order: shuffle(ctx.players.map((p) => p.id)).slice(0, 6), target: +st.target || 0, sweepsOn: st.sweeps !== 'no', hand: 0, totals: {}, log: [] };
    norm(s);
    newHand(ctx, s);
    return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (s.phase === 'handEnd') {
      if (a.type === 'next' && ctx.isControl(from)) { newHand(ctx, s); return { state: s }; }
      return null;
    }
    if (s.phase !== 'play') return null;
    const over = () => (s.phase === 'over' ? nightScores(s) : null);
    if (a.type === 'skip' && ctx.isControl(from) && from !== s.turn) { autoTurn(ctx, s); return { state: s, scores: over() }; }
    if (from !== s.turn) return null;
    const hand = s.hands[from], h = +a.h;
    if (!hand.includes(h)) return null;
    const keys = (a.keys || []).map(String);
    if (a.type === 'capture') {
      if (!captureOK(s.table, h, keys)) return null;
      doCapture(ctx, s, from, h, keys);
      return { state: s, scores: over() };
    }
    if (a.type === 'build') {
      const X = +a.X;
      if (!buildOptions(s.table, hand, h, keys, from).some((o) => o.X === X)) return null;
      doBuild(ctx, s, from, h, keys, X);
      return { state: s, scores: over() };
    }
    if (a.type === 'trail') {
      if (ownsBuild(s, from)) return null;
      doTrail(ctx, s, from, h);
      return { state: s, scores: over() };
    }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    if (s.phase === 'play' && s.turn && !ctx.isOnline(s.turn)) { autoTurn(ctx, s); return { state: s, scores: s.phase === 'over' ? nightScores(s) : null }; }
    return null;
  },

  local(d, g) {
    const s = g?.s ? norm(g.s) : null;
    if (d.g === 'hand') {
      const id = +d.id;
      if (L.h === id) { L.h = null; L.sel = []; return; }
      L.h = id;
      L.sel = s ? bestCapture(s.table, id) : [];
    } else if (d.g === 'item') {
      const k = d.k;
      L.sel = L.sel.includes(k) ? L.sel.filter((x) => x !== k) : [...L.sel, k];
    } else if (d.g === 'clear') L.sel = [];
  },

  view(v) {
    const { s, me, control, player, tv } = v;
    norm(s);
    const name = (pid) => esc(player(pid)?.name || 'Someone');
    const tagOf = (id) => (id === BIG ? 'BIG CASINO' : id === LITTLE ? 'LITTLE CASINO' : '');
    const card = (id, cls = '', attrs = 'tabindex="-1"') => `<button class="cs ${cls}" style="--csc:${SUITS[SU(id)].col}" ${attrs} aria-label="${esc(word(id))}"><span class="r">${rn(R(id))}</span><span class="s">${SUITS[SU(id)].sym}</span>${tagOf(id) ? `<span class="tag">${tagOf(id)}</span>` : ''}</button>`;
    const mine = me && s.hands[me] && !tv && s.phase === 'play' && s.turn === me;
    const hand = me && s.hands[me] ? [...s.hands[me]].sort(sortHand) : [];
    if (L.h !== null && !hand.includes(L.h)) { L.h = null; L.sel = []; }
    L.sel = L.sel.filter((k) => s.table.some((it) => itemKey(it) === k));
    const canTake = mine && L.h !== null ? new Set(s.table.filter((it) => captureOK(s.table, L.h, [itemKey(it)]) || bestCapture(s.table, L.h).includes(itemKey(it))).map(itemKey)) : new Set();

    const tableHtml = s.table.length ? s.table.map((it) => {
      const k = itemKey(it), sel = L.sel.includes(k), tap = mine && L.h !== null ? `data-g="item" data-k="${k}"` : 'tabindex="-1"';
      if (it.b) return `<button class="cs-build ${sel ? 'sel' : ''} ${canTake.has(k) && !sel ? 'can' : ''}" ${tap}><div class="cards">${it.cards.map((id) => card(id)).join('')}</div><small>${it.multi ? `${it.val}s` : `Build ${it.val}`} · ${name(it.owner)}</small></button>`;
      return card(it.c, sel ? 'sel' : canTake.has(k) ? 'can' : '', tap);
    }).join('') : '<p class="muted center" style="color:#fffc">The table is empty</p>';
    const felt = `<div class="cs-felt"><div class="lbl">Table · deck ${s.deck.length}</div><div class="cs-table">${tableHtml}</div></div>`;
    const seats = `<div class="cs-seats">${s.order.map((pid) => `<div class="cs-seat ${pid === s.turn && s.phase === 'play' ? 'now' : ''}">
      <div>${who(player(pid))}${pid === s.dealer ? ' <small class="muted">dealer</small>' : ''}</div>
      <div>✋ ${s.hands[pid].length} · 📥 ${s.caps[pid].length} cards · ♠ ${s.caps[pid].filter((id) => SU(id) === 0).length}${s.sweepsOn && s.sweeps[pid] ? ` · 🧹 ${s.sweeps[pid]}` : ''}</div>
      ${s.target ? `<div class="muted">${s.totals[pid] || 0} pts</div>` : ''}</div>`).join('')}</div>`;
    const log = s.log.length ? `<div class="card tp-log">${s.log.slice(-3).map((x) => `<div>${esc(x)}</div>`).join('')}</div>` : '';
    const rules = tv ? '' : `<details class="card th-rules"><summary><b>How to play</b> (first time? tap here)</summary><ol>
      <li>Tap a card in your hand. The app picks the most table cards it can capture (outlined in gold). Tap table cards to change the choice.</li>
      <li><b>Capture:</b> a card takes table cards of the same rank, and number cards also take groups that add up to them (a 9 takes 5 + 4). Aces count 1. A Jack, Queen or King only takes one card of the same rank.</li>
      <li><b>Build:</b> add your card to table cards to make a total you hold another card for, then capture it on a later turn (put a 3 on a 5 when you hold an 8). Anyone holding that number can steal it. While you have a build on the table you can't just put a card down.</li>
      <li><b>Put down (trail):</b> no capture? Put a card on the table.</li>
      <li>Clearing the table is a <b>sweep</b>${s.sweepsOn ? ' (1 point)' : ' (no points in this game)'}. The last player to capture takes whatever is left at the end.</li>
      <li>Scoring each hand: most cards 3, most spades 1, Big Casino 10♦ 2, Little Casino 2♠ 1, each Ace 1${s.sweepsOn ? ', each sweep 1' : ''}.${s.target ? ` First to ${s.target} wins.` : ''}</li></ol></details>`;

    if (s.phase === 'handEnd' || s.phase === 'over') {
      const r = s.result || { pts: {}, why: {}, cards: {}, spades: {} };
      const rows = ranking(s).map((pid) => `<tr><td>${who(player(pid))}</td><td>${r.cards[pid] ?? 0}</td><td>${r.spades[pid] ?? 0}</td><td><b>+${r.pts[pid] ?? 0}</b><br><small class="muted">${esc((r.why[pid] || []).join(', '))}</small></td>${s.target ? `<td><b>${s.totals[pid] || 0}</b></td>` : ''}</tr>`).join('');
      const table = `<div class="card"><h3>${s.phase === 'over' ? 'Final scores' : `Hand ${s.hand} scores`}${s.target ? ` <small class="muted">(first to ${s.target})</small>` : ''}</h3>
        <table class="cs-score"><tr><th></th><th>Cards</th><th>♠</th><th>This hand</th>${s.target ? '<th>Total</th>' : ''}</tr>${rows}</table></div>`;
      const top = ranking(s)[0];
      const head = s.phase === 'over' ? `<div class="result good">🏆 ${who(player(top))} wins with ${s.totals[top]} points!</div>` : `<h2 class="center">Hand ${s.hand} is over</h2>`;
      const btn = control ? (s.phase === 'over' ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : `<button class="big primary" ${act('next')}>Deal the next hand</button>`) : `<p class="muted center">Waiting for the captain…</p>`;
      return head + table + btn + log;
    }

    // TV, or someone watching
    if (!me || !s.hands[me] || tv) {
      return `<p class="center turnmsg">🎴 ${who(player(s.turn))}'s turn</p>` + felt + seats + log +
        (control && s.turn !== me ? `<button class="small ghost" ${act('skip')} data-confirm="Tap again to play ${name(s.turn)}'s turn for them">Play ${name(s.turn)}'s turn for them</button>` : '');
    }

    // ---- my phone
    let status, actions = '';
    if (!mine) status = `<p class="center turnmsg">Waiting for ${who(player(s.turn))}…</p>`;
    else if (L.h === null) status = `<p class="center turnmsg mine">👉 Your turn! Tap a card in your hand.</p>`;
    else {
      const capOK = captureOK(s.table, L.h, L.sel);
      const builds = buildOptions(s.table, s.hands[me], L.h, L.sel, me);
      const n = L.sel.reduce((a, k) => a + itemCards(s.table.find((it) => itemKey(it) === k)).length, 0);
      const btns = [];
      if (capOK) btns.push(`<button class="big primary" ${act('capture', { h: L.h, keys: L.sel })}>Capture ${n} card${n === 1 ? '' : 's'}</button>`);
      for (const o of builds) btns.push(`<button class="big" ${act('build', { h: L.h, keys: L.sel, X: o.X })}>Build ${o.X}${o.multi ? 's' : ''}</button>`);
      if (!ownsBuild(s, me)) btns.push(`<button class="big ${!capOK && !builds.length ? 'primary' : ''}" ${act('trail', { h: L.h })}>Put it down</button>`);
      const hint = L.sel.length
        ? capOK ? '' : builds.length ? '' : `<p class="cs-hint muted">Your ${rn(R(L.h))} can't take that group. Tap table cards to change it${L.sel.length ? ', or <button class="small ghost" data-g="clear">clear</button>' : ''}.</p>`
        : `<p class="cs-hint muted">${bestCapture(s.table, L.h).length ? '' : `Nothing on the table adds up to ${R(L.h) > 10 ? `a ${rn(R(L.h))}` : R(L.h)}. `}Tap table cards to build, or put it down.</p>`;
      status = `<p class="center turnmsg mine">Your ${esc(word(L.h))}${L.sel.length ? (capOK ? ' can take the gold cards' : '') : ''}</p>` + hint;
      if (ownsBuild(s, me)) status += `<p class="cs-hint muted">You have a build on the table, so you have to capture or build this turn.</p>`;
      actions = `<div class="cs-acts">${btns.join('')}</div>`;
    }
    const handHtml = `<div class="cs-hand">${hand.map((id) => card(id, L.h === id ? 'sel' : '', mine ? `data-g="hand" data-id="${id}"` : 'tabindex="-1"')).join('')}</div>`;
    return felt + status + actions + `<p class="muted small center">Your hand</p>` + handHtml + seats + log + rules;
  },
};

// this device only: the hand card and table cards you've picked
const L = { h: null, sel: [] };
export const _test = { partition, captureOK, bestCapture, buildOptions, R };
