import { esc, act, who, shuffle } from '../util.js';


// Wild Crowns: a rummy game that plays like Five Crowns.
// 116 cards: two decks of 5 suits x ranks 3-K, plus 6 jokers. Round 1 deals 3 cards (3s wild) …
// round 11 deals 13 cards (Kings wild). Jokers are always wild.
// The app arranges every hand into its best books/runs automatically, so nobody has to sort cards.

const SUITS = [
  { sym: '★', name: 'stars', col: '#e0a800' },
  { sym: '♥', name: 'hearts', col: '#d32f2f' },
  { sym: '♣', name: 'clubs', col: '#2e7d32' },
  { sym: '♠', name: 'spades', col: '#1c2233' },
  { sym: '♦', name: 'diamonds', col: '#1565c0' },
];
const RANK_NAME = { 11: 'J', 12: 'Q', 13: 'K' };
const isJoker = (id) => id >= 110;
const S = (id) => Math.floor((id % 55) / 11);
const R = (id) => 3 + ((id % 55) % 11);
const rn = (r) => RANK_NAME[r] || String(r);
const isWild = (id, w) => isJoker(id) || R(id) === w;
const cost = (id, w) => (isJoker(id) ? 50 : R(id) === w ? 20 : R(id));
const wildOf = (round) => round + 3; // round 0 -> 3s wild … round 10 -> Kings wild

// ---------- the solver: best way to group a hand (lowest leftover points) ----------
export function solve(hand, w) {
  const nat = hand.filter((id) => !isWild(id, w)).sort((a, b) => S(a) - S(b) || R(a) - R(b));
  const wilds = hand.filter((id) => isWild(id, w)).sort((a, b) => cost(a, w) - cost(b, w)); // cheapest first
  const wildCost = [0];
  wilds.forEach((id, i) => wildCost.push(wildCost[i] + cost(id, w)));
  const memo = new Map();

  // returns { c: points left, g: [[natural ids…, 'W'…]], l: [leftover natural ids], lw: leftover wild count }
  function rec(list, wl, grouped) {
    if (!list.length) {
      if (!wl || grouped || wl >= 3) return { c: 0, g: wl && !grouped ? [Array(wl).fill('W')] : [], l: [], lw: 0, absorb: grouped ? wl : 0 };
      return { c: wildCost[wl], g: [], l: [], lw: wl, absorb: 0 };
    }
    const key = list.map((id) => S(id) * 20 + R(id)).join(',') + '|' + wl + '|' + (grouped ? 1 : 0);
    if (memo.has(key)) return memo.get(key);
    const [first, ...rest] = list;
    // option 1: leave it unmelded
    let best = (() => { const r = rec(rest, wl, grouped); return { c: r.c + cost(first, w), g: r.g, l: [first, ...r.l], lw: r.lw, absorb: r.absorb }; })();
    const consider = (group, remaining, wildsLeft) => {
      const r = rec(remaining, wildsLeft, true);
      if (r.c < best.c || (r.c === best.c && r.l.length < best.l.length)) best = { c: r.c, g: [group, ...r.g], l: r.l, lw: r.lw, absorb: r.absorb };
    };
    // option 2: a book (same rank, any suits)
    const same = rest.map((id, i) => [id, i]).filter(([id]) => R(id) === R(first));
    for (let mask = 0; mask < 1 << same.length; mask++) {
      const pick = same.filter((_, b) => mask & (1 << b));
      const need = Math.max(0, 3 - (1 + pick.length));
      if (need > wl) continue;
      const used = new Set(pick.map(([, i]) => i));
      consider([first, ...pick.map(([id]) => id), ...Array(need).fill('W')], rest.filter((_, i) => !used.has(i)), wl - need);
    }
    // option 3: a run in this suit starting at this card
    const runFrom = (t, used, group, wildsUsed) => {
      // group currently covers ranks R(first)..t-1
      const len = t - R(first);
      if (len >= 1) {
        const need = Math.max(0, 3 - len);
        if (wildsUsed + need <= wl && len + need <= 11) consider([...group, ...Array(need).fill('W')], rest.filter((_, i) => !used.has(i)), wl - wildsUsed - need);
      }
      if (t > 13) return;
      const idx = rest.findIndex((id, i) => !used.has(i) && S(id) === S(first) && R(id) === t);
      if (idx >= 0) runFrom(t + 1, new Set([...used, idx]), [...group, rest[idx]], wildsUsed);
      if (wildsUsed < wl && t > R(first)) runFrom(t + 1, used, [...group, 'W'], wildsUsed + 1);
    };
    runFrom(R(first) + 1, new Set(), [first], 0);
    memo.set(key, best);
    return best;
  }

  const res = rec(nat, wilds.length, false);
  // the memo may name the other deck's copy of a card, so map back to the real cards in this hand
  const natPool = {};
  for (const id of nat) (natPool[S(id) * 20 + R(id)] = natPool[S(id) * 20 + R(id)] || []).push(id);
  const real = (id) => natPool[S(id) * 20 + R(id)].pop();
  // hand out the real wild cards: groups get the expensive ones, leftovers are the cheapest
  const pool = [...wilds].reverse();
  const groups = res.g.map((grp) => grp.map((x) => (x === 'W' ? pool.shift() : real(x))));
  if (res.absorb && groups.length) groups[0].push(...pool.splice(0, res.absorb));
  const left = [...res.l.map(real), ...pool];
  return { cost: res.c, groups, left };
}

// ---------- game rules (run by the host) ----------
function norm(s) { s.hands = s.hands || {}; s.discard = s.discard || []; s.deck = s.deck || []; s.totals = s.totals || {}; s.finalDone = s.finalDone || {}; s.last = s.last || {}; s.drew = s.drew || {}; return s; }
function dealRound(ctx, s) {
  const deck = shuffle([...Array(116).keys()]);
  const n = s.round + 3;
  s.hands = {};
  for (const pid of s.order) s.hands[pid] = deck.splice(0, n);
  s.discard = [deck.shift()];
  s.deck = deck;
  s.turn = s.order[s.round % s.order.length];
  s.step = 'draw';
  s.outBy = null; s.finalDone = {}; s.last = {}; s.drew = {};
  s.phase = 'turn';
}
function drawCard(s) {
  if (!s.deck.length) {
    const top = s.discard.pop();
    s.deck = shuffle(s.discard);
    s.discard = [top];
  }
  return s.deck.shift();
}
// draw from the pile into a hand, and remember which card it was so that player can be shown it
function drawFromPile(s, pid) {
  const id = drawCard(s);
  s.hands[pid].push(id);
  s.drew[pid] = id;
  s.step = 'discard';
}
function nextPlayer(ctx, s) {
  const i = s.order.indexOf(s.turn);
  for (let k = 1; k <= s.order.length; k++) {
    const pid = s.order[(i + k) % s.order.length];
    if (s.outBy && (pid === s.outBy || s.finalDone[pid])) continue;
    s.turn = pid; s.step = 'draw';
    return;
  }
  endRound(ctx, s);
}
function endRound(ctx, s) {
  const w = wildOf(s.round);
  s.last = {};
  for (const pid of s.order) {
    const pts = pid === s.outBy ? 0 : solve(s.hands[pid] || [], w).cost;
    s.last[pid] = pts;
    s.totals[pid] = (s.totals[pid] || 0) + pts;
  }
  s.phase = s.round + 1 >= s.rounds ? 'over' : 'roundEnd';
}
function doDiscard(ctx, s, pid, id) {
  const hand = s.hands[pid];
  const i = hand.indexOf(id);
  if (i < 0) return null;
  hand.splice(i, 1);
  s.discard.push(id);
  s.lastMove = { pid, id };
  if (!s.outBy && solve(hand, wildOf(s.round)).cost === 0) s.outBy = pid;
  else if (s.outBy) s.finalDone[pid] = 1;
  nextPlayer(ctx, s);
}
function autoTurn(ctx, s) {
  // a player who left: draw from the pile and throw away their most expensive loose card
  const pid = s.turn, w = wildOf(s.round);
  if (s.step === 'draw') drawFromPile(s, pid);
  const sol = solve(s.hands[pid], w);
  const pick = (sol.left.length ? sol.left : s.hands[pid]).slice().sort((a, b) => cost(b, w) - cost(a, w))[0];
  doDiscard(ctx, s, pid, pick);
}

export default {
  id: 'crowns',
  name: 'Wild Crowns',
  emoji: '👑',
  blurb: 'Rummy that plays like Five Crowns: 11 rounds, the wild card changes every round. The app arranges your hand for you!',
  minPlayers: 2,
  setup: [
    { key: 'rounds', label: 'How long?', default: '11', options: [['11', 'Full game (11 rounds, 3s to Kings)'], ['7', 'Medium (7 rounds, 3s to 9s)'], ['4', 'Quick (4 rounds, 3s to 6s)']] },
  ],

  init(ctx, st) {
    const s = { round: 0, rounds: +st.rounds || 11, order: shuffle(ctx.players.map((p) => p.id)), totals: {} };
    dealRound(ctx, s);
    return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (a.type === 'next' && s.phase === 'roundEnd' && ctx.isControl(from)) { s.round++; dealRound(ctx, s); return { state: s }; }
    if (a.type === 'skip' && s.phase === 'turn' && ctx.isControl(from) && from !== s.turn) {
      const sc = runEnd(() => autoTurn(ctx, s), s);
      return { state: s, scores: sc };
    }
    if (s.phase !== 'turn' || from !== s.turn) return null;
    const hand = s.hands[from];
    if (a.type === 'drawPile' && s.step === 'draw') { drawFromPile(s, from); s.drewFrom = 'pile'; return { state: s }; }
    if (a.type === 'drawDiscard' && s.step === 'draw' && s.discard.length) { hand.push(s.discard.pop()); delete s.drew[from]; s.step = 'discard'; s.drewFrom = 'discard'; return { state: s }; }
    if (a.type === 'discard' && s.step === 'discard') {
      const sc = runEnd(() => doDiscard(ctx, s, from, +a.id), s);
      return { state: s, scores: sc };
    }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    if (s.phase === 'turn' && s.turn && !ctx.isOnline(s.turn)) { const sc = runEnd(() => autoTurn(ctx, s), s); return { state: s, scores: sc }; }
    return null;
  },

  view(v) {
    const { s, me, control, player } = v;
    norm(s);
    const w = wildOf(s.round);
    const card = (id, extra = '', attrs = '') => {
      if (id === undefined || id === null) return '';
      if (isJoker(id)) return `<button class="wc joker ${extra}" ${attrs}><span class="wr">🃏</span><span class="ws jk">JOKER</span></button>`;
      const su = SUITS[S(id)];
      return `<button class="wc ${isWild(id, w) ? 'wild' : ''} ${extra}" style="--sc:${su.col}" ${attrs}><span class="wr">${rn(R(id))}</span><span class="ws">${su.sym}</span>${isWild(id, w) ? '<i class="wtag">WILD</i>' : ''}</button>`;
    };
    const wildLabel = `${rn(w)}s`;
    const head = `<div class="roundinfo">Round ${s.round + 1} of ${s.rounds} · <b>${s.round + 3} cards</b> · <b class="wildname">${wildLabel} are wild</b> (and jokers)</div>`;

    const board = (showLast) => `<div class="card wc-scores"><h3>Scores <small class="muted">(lowest wins)</small></h3>${[...s.order]
      .sort((a, b) => (s.totals[a] || 0) - (s.totals[b] || 0))
      .map((pid) => `<div class="fk-row ${pid === s.turn && s.phase === 'turn' ? 'now' : ''}"><span>${who(player(pid))}${pid === s.outBy ? ' 👑' : ''}</span>
        <span class="muted">${showLast && s.last[pid] !== undefined ? `+${s.last[pid]}` : ''}</span><b>${s.totals[pid] || 0}</b></div>`).join('')}</div>`;

    const arranged = (hand, opts = {}) => {
      const sol = solve(hand, w);
      const tapAttr = (id) => (opts.tap ? `data-g="card" data-id="${id}"` : 'tabindex="-1"');
      const grp = sol.groups.map((g) => `<div class="wc-group">${g.map((id) => card(id, opts.sel === id ? 'sel' : '', tapAttr(id))).join('')}</div>`).join('');
      const left = sol.left.length ? `<div class="wc-group loose">${sol.left.map((id) => card(id, opts.sel === id ? 'sel' : '', tapAttr(id))).join('')}</div>` : '';
      return { html: `<div class="wc-hand">${grp}${left}</div>`, sol };
    };

    if (s.phase === 'roundEnd' || s.phase === 'over') {
      const hands = s.order.map((pid) => {
        const { html, sol } = arranged(s.hands[pid] || []);
        return `<div class="card"><div class="wc-who">${who(player(pid))} ${pid === s.outBy ? '<b class="good">went out! 👑 0 points</b>' : `<b class="bad">+${sol.cost} points</b>`}</div>${html}</div>`;
      }).join('');
      const winner = [...s.order].sort((a, b) => (s.totals[a] || 0) - (s.totals[b] || 0))[0];
      return head + (s.phase === 'over' ? `<div class="result good">👑 ${who(player(winner))} wins with ${s.totals[winner] || 0} points!</div>` : `<h2 class="center">Round ${s.round + 1} is over</h2>`) +
        board(true) + `<div class="wc-hands">${hands}</div>` +
        (control ? (s.phase === 'over' ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : `<button class="big primary" ${act('next')}>Deal round ${s.round + 2} (${rn(wildOf(s.round + 1))}s wild)</button>`) : `<p class="muted center">Waiting for the next deal…</p>`);
    }

    const turnP = player(s.turn);
    const mine = me && me === s.turn;
    const outBanner = s.outBy ? `<div class="warn center">👑 ${who(player(s.outBy))} went out! Everyone gets one last turn.</div>` : '';
    const lastMove = s.lastMove && player(s.lastMove.pid) ? `<span class="muted">${esc(player(s.lastMove.pid).name)} discarded</span>` : '';
    // the card this player last drew from the pile, while they still hold it (only on their own screen: deck draws are secret)
    const drew = me && s.hands[me] && s.hands[me].includes(s.drew[me]) ? s.drew[me] : null;
    const drewPile = drew === null ? '' : `<div class="wc-pile wc-drew">${card(drew, '', 'tabindex="-1"')}<small>${mine && s.step === 'discard' ? 'You drew' : 'Your last draw'}</small></div>`;
    const piles = `<div class="wc-piles">
      <div class="wc-pile"><button class="wc back" ${mine && s.step === 'draw' ? act('drawPile') : 'tabindex="-1"'}><span class="cnt">${s.deck.length}</span></button><small>Draw pile</small></div>
      <div class="wc-pile">${s.discard.length ? card(s.discard[s.discard.length - 1], mine && s.step === 'draw' ? 'pickable' : '', mine && s.step === 'draw' ? act('drawDiscard') : 'tabindex="-1"') : '<div class="wc empty"></div>'}<small>Discard ${lastMove}</small></div>
      ${drewPile}
    </div>`;

    if (!me || !s.hands[me]) {
      return head + outBanner + `<p class="center turnmsg">🎴 ${who(turnP)}'s turn${s.step === 'discard' ? ' (choosing a card to discard)' : ''}</p>` + piles + board(false) +
        (control ? `<button class="small ghost" ${act('skip')}>Play ${esc(turnP?.name || '')}'s turn for them</button>` : '');
    }

    const sel = L.sel !== null && s.hands[me].includes(L.sel) ? L.sel : null;
    const { html, sol } = arranged(s.hands[me], { tap: mine && s.step === 'discard', sel });
    let status, buttons = '';
    if (!mine) status = `<p class="center turnmsg">${s.outBy && (s.finalDone[me] || s.outBy === me) ? (s.outBy === me ? '👑 You went out! Waiting for the others to finish.' : '✅ Your last turn is done.') : `Waiting for ${who(turnP)}…`}</p>`;
    else if (s.step === 'draw') status = `<p class="center turnmsg mine">👉 Your turn! Tap the <b>draw pile</b> or the <b>discard</b> to take a card.</p>`;
    else {
      const after = sel !== null ? solve(s.hands[me].filter((x) => x !== sel), w) : null;
      status = `<p class="center turnmsg mine">${sel === null ? '👉 Tap a card to discard' : after.cost === 0 ? (s.outBy ? '🎉 Discard this and you score <b>0</b>!' : '🎉 Discard this and you <b>go out!</b>') : `Discard this card → ${after.cost} points left`}</p>`;
      buttons = `<button class="big primary" ${sel === null ? 'disabled' : act('discard', { id: sel })}>⬇ Discard${sel !== null ? '' : ' (pick a card)'}</button>`;
    }
    const tally = `<p class="center muted">${sol.cost === 0 ? '✨ Every card is in a set!' : `Cards not in a set: <b>${sol.cost} points</b>`} · sets are boxed</p>`;
    return head + outBanner + piles + status + html + tally + buttons + board(false) +
      (control && !mine ? `<button class="small ghost" ${act('skip')}>Play ${esc(turnP?.name || '')}'s turn for them</button>` : '');
  },

  local(d) { if (d.g === 'card') { const id = +d.id; L.sel = L.sel === id ? null : id; } },
};

// Which card this device has selected to discard (not shared)
const L = { sel: null };

// When a turn ends the whole game, award night points: 50 / 30 / 20 / 10 by final standing.
function runEnd(fn, s) {
  const before = s.phase;
  fn();
  if (before === 'turn' && s.phase === 'over') {
    const ranked = [...s.order].sort((a, b) => (s.totals[a] || 0) - (s.totals[b] || 0));
    const award = [50, 30, 20];
    const scores = {};
    ranked.forEach((pid, i) => (scores[pid] = award[i] ?? 10));
    return scores;
  }
  return null;
}
