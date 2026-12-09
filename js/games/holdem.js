import { esc, act, who, shuffle } from '../util.js';
import { bestPoker } from './tripoli.js';

// Texas Hold 'Em (no limit) with chips.
//  - Everyone gets 2 secret cards. 5 shared cards come out in the middle: 3 (the flop), then 1 (the turn), then 1 (the river).
//  - Before each new card and after the last one there's a round of betting: fold, check, call, raise, or go all in.
//  - The two players left of the dealer button put in the small and big blinds so there's something to play for.
//  - Best 5-card hand from your 2 cards + the 5 shared cards wins the pot. Side pots are worked out for all-ins.
//  - The game ends after the chosen number of hands, or when one player has all the chips. Most chips wins.
//  - Buy-back (a setup option): a player who runs out of chips gets back in once with the starting chips.
//    Those chips are paid back at the end, so the final standings count chips minus any buy-back.

const SUITS = [
  { sym: '♠', col: '#1c2233' },
  { sym: '♥', col: '#d32f2f' },
  { sym: '♦', col: '#d32f2f' },
  { sym: '♣', col: '#1c2233' },
];
const S = (id) => Math.floor(id / 13);
const R = (id) => 2 + (id % 13); // 2..14 (14 = Ace)
const RN = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const rn = (r) => RN[r] || String(r);
const ONE = { 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten', 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace' };
const MANY = { 2: 'Twos', 3: 'Threes', 4: 'Fours', 5: 'Fives', 6: 'Sixes', 7: 'Sevens', 8: 'Eights', 9: 'Nines', 10: 'Tens', 11: 'Jacks', 12: 'Queens', 13: 'Kings', 14: 'Aces' };
const STREETS = ['Before the flop', 'The flop', 'The turn', 'The river'];
const RUNOUT_MS = 1800; // pause between cards when everyone is all in
const SHOW_MS = 25000; // the next hand starts on its own after this long

// A friendly name for a poker hand value from bestPoker()
function handName(v) {
  switch (v[0]) {
    case 0: return `${ONE[v[1]]} high`;
    case 1: return `Pair of ${MANY[v[1]]}`;
    case 2: return `Two pair, ${MANY[v[1]]} and ${MANY[v[2]]}`;
    case 3: return `Three ${MANY[v[1]]}`;
    case 4: return `Straight, ${ONE[v[1]]} high`;
    case 5: return `Flush, ${ONE[v[1]]} high`;
    case 6: return `Full house, ${MANY[v[1]]} over ${MANY[v[2]]}`;
    case 7: return `Four ${MANY[v[1]]}`;
    case 8: return v[1] === 14 ? 'Royal flush!' : `Straight flush, ${ONE[v[1]]} high`;
    default: return '';
  }
}
const cmp = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; } return 0; };
const best = (cards) => { const b = bestPoker(cards); return { v: b.v, cards: b.cards, name: handName(b.v) }; };

// What a player has right now, in plain words (for the hint under their cards)
function myHint(hole, board) {
  if (!hole || hole.length < 2) return '';
  if (board.length >= 3) return best([...hole, ...board]).name;
  const [a, b] = hole.map(R).sort((x, y) => y - x);
  if (a === b) return `Pocket pair of ${MANY[a]}`;
  return `${ONE[a]}-${ONE[b]}${S(hole[0]) === S(hole[1]) ? ', same suit' : ''}`;
}

if (typeof document !== 'undefined' && !document.getElementById('holdem-css')) {
  const st = document.createElement('style');
  st.id = 'holdem-css';
  st.textContent = `.th-felt { background: radial-gradient(ellipse at center, #2a8a4c 0%, #1f6b3a 70%, #17542d 100%); border: 6px solid #6b4423; border-radius: 90px; padding: 14px 10px; margin: 10px 0; text-align: center; color: #fff; }
.th-board { display: flex; justify-content: center; gap: 6px; flex-wrap: nowrap; }
.th-board .wc { font-size: min(1.1em, 4.6vw); }
.th-board .wc.empty { border-color: rgba(255,255,255,.35); }
.th-pot { margin-top: 8px; font-weight: 800; font-size: 1.15em; } .th-pot small { font-weight: 400; opacity: .85; }
.th-street { font-size: .85em; opacity: .9; margin-bottom: 6px; letter-spacing: .5px; text-transform: uppercase; }
.th-seats .fk-row { grid-template-columns: minmax(120px, 44%) 1fr auto; }
.th-seats .fk-row.now { font-weight: 800; } .th-seats .fk-row.now .who::before { content: '👉 '; }
.th-seats .fk-row.out { opacity: .45; }
.th-tag { display: inline-block; font-size: .7em; font-weight: 800; padding: 1px 6px; border-radius: 8px; margin-left: 4px; background: #ffcf4a; color: #222; vertical-align: middle; }
.th-tag.b { background: #e3ecff; color: #22408a; }
.th-tag.d { background: #fff; color: #222; border: 1px solid #999; }
.th-bet { font-size: .9em; }
.th-mine { display: flex; justify-content: center; gap: 10px; margin: 8px 0 2px; }
.th-mine .wc { font-size: 1.5em; }
.th-hint { text-align: center; font-weight: 700; margin-bottom: 8px; }
.th-acts { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin: 8px 0; }
.th-acts .big { flex: 1 1 40%; min-width: 8em; margin: 0; }
.th-raise { border: 2px solid var(--line); border-radius: 14px; padding: 10px; margin: 8px 0; text-align: center; }
.th-amt { display: flex; align-items: center; justify-content: center; gap: 10px; font-size: 1.4em; font-weight: 800; margin: 4px 0 8px; }
.th-amt button { width: 2.2em; height: 2.2em; border-radius: 50%; font-size: .9em; padding: 0; margin: 0; }
.th-quick { display: flex; gap: 6px; justify-content: center; flex-wrap: wrap; margin-bottom: 8px; } .th-quick button { margin: 0; }
.th-show .wc-hand .wc { font-size: 1em; }
.th-show .card.win { box-shadow: 0 0 0 3px #4caf50; }
.wc.th-used { border-color: #4caf50; background: #f1fff1; }
.th-rules ol, .th-rules ul { text-align: left; padding-left: 1.3em; } .th-rules li { margin: 3px 0; }
body.tv .th-board .wc { font-size: 2.4em; }
body.tv .th-felt { padding: 2.5vh 2vw; } body.tv .th-pot { font-size: 1.6em; }`;
  document.head.append(st);
}

// ---------------- game rules (run by the host) ----------------
function norm(s) {
  s.order = s.order || []; s.chips = s.chips || {}; s.p = s.p || {}; s.hole = s.hole || {};
  s.board = s.board || []; s.deck = s.deck || []; s.log = s.log || []; s.bought = s.bought || {};
  for (const pid of Object.keys(s.p)) { const q = s.p[pid]; q.bet = q.bet || 0; q.put = q.put || 0; q.folded = !!q.folded; q.allIn = !!q.allIn; q.acted = !!q.acted; }
  return s;
}
const say = (s, t) => { s.log.push(t); if (s.log.length > 8) s.log.shift(); };
const nameOf = (ctx, pid) => (ctx.allPlayers || ctx.players || []).find((p) => p.id === pid)?.name || 'Someone';
const plural = (n) => `${n} chip${n === 1 ? '' : 's'}`;

const dealtIn = (s) => s.order.filter((pid) => s.p[pid]);
const live = (s) => dealtIn(s).filter((pid) => !s.p[pid].folded);
const actors = (s) => live(s).filter((pid) => !s.p[pid].allIn);
const potTotal = (s) => dealtIn(s).reduce((t, pid) => t + s.p[pid].put, 0);

// the next seat after `from` (going round the table) that passes the test
function nextSeat(s, from, test) {
  const n = s.order.length, i = s.order.indexOf(from);
  for (let k = 1; k <= n; k++) { const pid = s.order[(i + k + n) % n]; if (test(pid)) return pid; }
  return null;
}

function post(s, pid, amt) {
  const q = s.p[pid];
  const a = Math.max(0, Math.min(amt, s.chips[pid] || 0));
  s.chips[pid] -= a; q.bet += a; q.put += a;
  if (s.chips[pid] === 0) q.allIn = true;
  return a;
}

const canBuy = (s, pid) => s.buyback && !s.bought[pid] && !(s.chips[pid] > 0);
const stillIn = (s) => s.order.filter((pid) => (s.chips[pid] || 0) > 0 || canBuy(s, pid));
const net = (s, pid) => (s.chips[pid] || 0) - (s.bought[pid] ? s.start : 0);
const byNet = (s) => [...s.order].sort((a, b) => net(s, b) - net(s, a));

function startHand(ctx, s) {
  const over = () => { s.phase = 'over'; s.p = {}; s.toAct = null; };
  if ((s.hands && s.hand >= s.hands) || stillIn(s).length < 2) return over();
  for (const pid of s.order) if (canBuy(s, pid) && ctx.isOnline(pid)) {
    s.chips[pid] = s.start; s.bought[pid] = 1;
    say(s, `💸 ${nameOf(ctx, pid)} bought back in with ${s.start} chips.`);
  }
  const inGame = s.order.filter((pid) => (s.chips[pid] || 0) > 0);
  if (inGame.length < 2) return over();
  s.hand++;
  if (s.rise && s.hand > 1 && (s.hand - 1) % s.rise === 0) { s.sb *= 2; s.bb *= 2; say(s, `⬆ The blinds went up to ${s.sb}/${s.bb}.`); }
  const has = (pid) => (s.chips[pid] || 0) > 0;
  s.button = s.button && s.order.includes(s.button) ? nextSeat(s, s.button, has) : inGame[0];
  s.p = {}; s.hole = {};
  for (const pid of inGame) s.p[pid] = { bet: 0, put: 0, folded: false, allIn: false, acted: false };
  const deck = shuffle([...Array(52).keys()]);
  // deal one card at a time, starting left of the button
  const seats = []; let at = s.button;
  for (let k = 0; k < inGame.length; k++) { at = nextSeat(s, at, has); seats.push(at); }
  for (let round = 0; round < 2; round++) for (const pid of seats) (s.hole[pid] = s.hole[pid] || []).push(deck.pop());
  s.deck = deck; s.board = []; s.street = 0; s.result = null; s.stepAt = ctx.now;
  const heads = inGame.length === 2;
  s.sbP = heads ? s.button : nextSeat(s, s.button, has);
  s.bbP = nextSeat(s, s.sbP, has);
  post(s, s.sbP, s.sb); post(s, s.bbP, s.bb);
  s.curBet = Math.max(s.p[s.sbP].bet, s.p[s.bbP].bet);
  s.minRaise = s.bb;
  s.log = s.log.filter((x) => x.startsWith('💸') || x.startsWith('⬆'));
  say(s, `Hand ${s.hand}: ${nameOf(ctx, s.sbP)} put in the small blind (${s.sb}), ${nameOf(ctx, s.bbP)} the big blind (${s.bb}).`);
  s.phase = 'bet';
  s.toAct = nextActor(s, s.bbP);
  if (!s.toAct) { s.toAct = s.bbP; advance(ctx, s); }
}

// who still needs to act this betting round (after `from`)
const needs = (s, pid) => { const q = s.p[pid]; return q && !q.folded && !q.allIn && (!q.acted || q.bet < s.curBet); };
const nextActor = (s, from) => nextSeat(s, from, (pid) => needs(s, pid));

function advance(ctx, s) {
  const L = live(s);
  if (L.length === 1) return foldWin(ctx, s, L[0]);
  const A = actors(s);
  const done = A.length === 0 || A.every((pid) => s.p[pid].bet >= s.curBet && (s.p[pid].acted || A.length === 1));
  if (!done) { const n = nextActor(s, s.toAct); if (n) { s.toAct = n; return; } }
  // betting round over
  for (const pid of dealtIn(s)) { s.p[pid].bet = 0; s.p[pid].acted = false; }
  s.curBet = 0; s.minRaise = s.bb; s.toAct = null;
  if (s.street >= 3) return showdown(ctx, s);
  if (A.length <= 1) { s.phase = 'runout'; s.stepAt = ctx.now; say(s, '🃏 Everyone is all in. Here come the rest of the cards…'); return; }
  nextStreet(ctx, s);
  s.toAct = nextActor(s, s.button);
}

function nextStreet(ctx, s) {
  s.street++;
  s.deck.pop(); // burn a card
  const n = s.street === 1 ? 3 : 1;
  for (let k = 0; k < n; k++) s.board.push(s.deck.pop());
  s.stepAt = ctx.now;
}

function foldWin(ctx, s, pid) {
  const amt = potTotal(s);
  s.chips[pid] += amt;
  s.result = { fold: true, pots: [{ amt, winners: [pid], name: '' }], shown: {} };
  say(s, `🏆 Everyone else folded. ${nameOf(ctx, pid)} wins ${plural(amt)}.`);
  endHand(ctx, s);
}

function showdown(ctx, s) {
  const L = live(s), all = dealtIn(s);
  const hands = Object.fromEntries(L.map((pid) => [pid, best([...s.hole[pid], ...s.board])]));
  // main pot and side pots, from how much each player put in
  const levels = [...new Set(L.map((pid) => s.p[pid].put))].sort((a, b) => a - b);
  const pots = []; let prev = 0;
  for (const lv of levels) {
    const amt = all.reduce((t, pid) => t + Math.min(s.p[pid].put, lv) - Math.min(s.p[pid].put, prev), 0);
    if (amt > 0) pots.push({ amt, elig: L.filter((pid) => s.p[pid].put >= lv) });
    prev = lv;
  }
  const extra = all.reduce((t, pid) => t + Math.max(0, s.p[pid].put - prev), 0); // folded chips above the top level
  if (extra && pots.length) pots[pots.length - 1].amt += extra;
  s.result = { fold: false, pots: [], shown: {} };
  pots.forEach((pot, i) => {
    let top = null;
    for (const pid of pot.elig) if (!top || cmp(hands[pid].v, top) > 0) top = hands[pid].v;
    // odd chips go to the winner closest to the left of the button
    const winners = []; let at = s.button;
    for (let k = 0; k < s.order.length; k++) { at = nextSeat(s, at, () => true); if (pot.elig.includes(at) && cmp(hands[at].v, top) === 0) winners.push(at); }
    const share = Math.floor(pot.amt / winners.length);
    winners.forEach((pid, j) => (s.chips[pid] += share + (j < pot.amt - share * winners.length ? 1 : 0)));
    const label = pots.length === 1 ? 'the pot' : i === 0 ? 'the main pot' : `side pot ${i}`;
    const alone = pot.elig.length === 1;
    s.result.pots.push({ amt: pot.amt, winners, name: alone ? '' : hands[winners[0]].name, label, back: alone });
    say(s, alone ? `↩ ${nameOf(ctx, winners[0])} got back ${plural(pot.amt)} nobody could match.`
      : `🏆 ${winners.map((p) => nameOf(ctx, p)).join(' & ')} won ${label} (${plural(pot.amt)}) with ${hands[winners[0]].name.toLowerCase()}.`);
  });
  for (const pid of L) s.result.shown[pid] = { cards: hands[pid].cards, name: hands[pid].name };
  endHand(ctx, s);
}

function endHand(ctx, s) {
  s.phase = 'showdown'; s.toAct = null; s.stepAt = ctx.now;
  s.last = stillIn(s).length < 2 || (s.hands && s.hand >= s.hands);
}

function doAction(ctx, s, pid, a) {
  const q = s.p[pid];
  const toCall = s.curBet - q.bet;
  const say1 = (t) => say(s, `${nameOf(ctx, pid)} ${t}.`);
  if (a.type === 'fold') { q.folded = true; say1('folded'); }
  else if (a.type === 'check') { if (toCall > 0) return false; say1('checked'); }
  else if (a.type === 'call') { if (toCall <= 0) return false; const c = post(s, pid, toCall); say1(`called ${c}${q.allIn ? ' and is all in' : ''}`); }
  else if (a.type === 'raise' || a.type === 'allin') {
    const max = q.bet + s.chips[pid];
    let to = a.type === 'allin' ? max : Math.floor(+a.to || 0);
    if (to >= max) to = max;
    const min = s.curBet + s.minRaise;
    if (to <= s.curBet) { // an all in for less than the bet is just a call
      if (a.type !== 'allin' || toCall <= 0) return false;
      const c = post(s, pid, toCall); say1(`called ${c} and is all in`);
    } else {
      if (to < min && to < max) return false;
      const wasBet = s.curBet === 0;
      post(s, pid, to - q.bet);
      if (to - s.curBet >= s.minRaise) s.minRaise = to - s.curBet;
      s.curBet = to;
      for (const o of dealtIn(s)) if (o !== pid) s.p[o].acted = false;
      say1(`${q.allIn ? 'went all in for' : wasBet ? 'bet' : 'raised to'} ${to}`);
    }
  } else return false;
  q.acted = true;
  advance(ctx, s);
  return true;
}

// a stalled or missing player: check if it's free, otherwise fold
const autoAct = (ctx, s, pid) => doAction(ctx, s, pid, { type: s.p[pid].bet >= s.curBet ? 'check' : 'fold' });

function endScores(s) {
  const ranked = byNet(s);
  const award = [50, 30, 20];
  return Object.fromEntries(ranked.map((pid, i) => [pid, award[i] ?? 10]));
}

export default {
  id: 'holdem',
  name: "Texas Hold 'Em",
  emoji: '♠️',
  blurb: 'No-limit poker with chips. Two secret cards each, five shared cards in the middle. Bet, bluff, and take the pot with the best hand.',
  minPlayers: 2,
  setup: [
    { key: 'hands', label: 'How long?', default: '20', options: [['10', 'Quick (10 hands)'], ['20', 'Medium (20 hands)'], ['40', 'Long (40 hands)'], ['0', 'Until one player has all the chips']] },
    { key: 'chips', label: 'Starting chips', default: '1000', options: [['500', '500 chips'], ['1000', '1,000 chips'], ['2000', '2,000 chips']] },
    { key: 'blinds', label: 'Blinds', default: '10', options: [['5', '5 / 10'], ['10', '10 / 20'], ['25', '25 / 50']] },
    { key: 'buyback', label: 'Allow buy-back?', default: 'yes', options: [['yes', 'Yes (once each, with the starting chips)'], ['no', 'No, out of chips means out']] },
    { key: 'rise', label: 'Blinds go up?', default: '10', options: [['0', 'No, keep them the same'], ['10', 'Double every 10 hands'], ['5', 'Double every 5 hands']] },
  ],

  init(ctx, st) {
    const order = shuffle(ctx.players.map((p) => p.id));
    const sb = +st.blinds || 10;
    const s = { hand: 0, hands: +(st.hands ?? 20), sb, bb: sb * 2, rise: +st.rise || 0, start: +st.chips || 1000, buyback: st.buyback !== 'no', order, chips: Object.fromEntries(order.map((p) => [p, +st.chips || 1000])) };
    norm(s);
    startHand(ctx, s);
    return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    const before = s.phase;
    if (s.phase === 'bet' && s.toAct) {
      if (from === s.toAct && doAction(ctx, s, from, a)) return { state: s, scores: before !== 'over' && s.phase === 'over' ? endScores(s) : null };
      if (a.type === 'force' && ctx.isControl(from) && a.pid === s.toAct) { autoAct(ctx, s, s.toAct); return { state: s }; }
    }
    if (s.phase === 'showdown' && a.type === 'next' && ctx.isControl(from)) {
      startHand(ctx, s);
      return { state: s, scores: s.phase === 'over' ? endScores(s) : null };
    }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    const now = ctx.now, since = now - (s.stepAt || 0), skew = now < (s.stepAt || 0) - 60000;
    if (s.phase === 'bet' && s.toAct && !ctx.isOnline(s.toAct)) { autoAct(ctx, s, s.toAct); return { state: s }; }
    if (s.phase === 'runout' && (since >= RUNOUT_MS || skew)) {
      if (s.street >= 3) showdown(ctx, s); else nextStreet(ctx, s);
      return { state: s };
    }
    if (s.phase === 'showdown' && !s.last && (since >= SHOW_MS || skew)) {
      startHand(ctx, s);
      return { state: s, scores: s.phase === 'over' ? endScores(s) : null };
    }
    return null;
  },

  // raise amount picker on this device only
  local(d) {
    if (d.g === 'amt') L.to = Math.max(+d.min, Math.min(+d.max, (L.to || +d.min) + +d.v));
    else if (d.g === 'set') L.to = Math.max(+d.min, Math.min(+d.max, +d.v));
    else if (d.g === 'raise') L.open = !L.open;
  },

  view(v) {
    const { s, me, control, player, tv } = v;
    norm(s);
    const name = (pid) => esc(player(pid)?.name || 'Someone');
    const card = (id, extra = '') => { const su = SUITS[S(id)]; return `<button class="wc ${extra}" style="--sc:${su.col}" tabindex="-1"><span class="wr">${rn(R(id))}</span><span class="ws">${su.sym}</span></button>`; };
    const pot = potTotal(s);
    const head = `<div class="roundinfo">Hand ${s.hand}${s.hands ? ` of ${s.hands}` : ''} · blinds ${s.sb}/${s.bb}</div>`;

    const felt = (label) => `<div class="th-felt"><div class="th-street">${esc(label)}</div><div class="th-board">${[0, 1, 2, 3, 4].map((i) => (s.board[i] !== undefined ? card(s.board[i]) : '<button class="wc empty" tabindex="-1"></button>')).join('')}</div>
      <div class="th-pot">🪙 ${pot} <small>in the pot</small></div></div>`;

    const seats = `<div class="card wc-scores th-seats"><h3>Table</h3>${s.order.map((pid) => {
      const q = s.p[pid];
      const tags = (pid === s.button ? '<span class="th-tag d">D</span>' : '') + (q && pid === s.sbP && s.street === 0 ? '<span class="th-tag">SB</span>' : '') + (q && pid === s.bbP && s.street === 0 ? '<span class="th-tag">BB</span>' : '');
      const tags2 = s.bought[pid] ? '<span class="th-tag b">bought back</span>' : '';
      const status = !q ? ((s.chips[pid] || 0) > 0 ? '' : canBuy(s, pid) ? 'buys back next hand' : 'out of chips') : q.folded ? 'folded' : q.allIn ? '<b>ALL IN</b>' : q.bet ? `bet ${q.bet}` : q.acted ? 'checked' : '';
      return `<div class="fk-row ${pid === s.toAct ? 'now' : ''} ${!q || q.folded ? 'out' : ''}"><span>${who(player(pid))}${tags}${tags2}</span><span class="th-bet muted">${status}</span><b>🪙 ${s.chips[pid] || 0}</b></div>`;
    }).join('')}</div>`;

    const log = s.log.length ? `<div class="card tp-log">${s.log.slice(-5).map((t) => `<div>${esc(t)}</div>`).join('')}</div>` : '';
    const rules = tv ? '' : `<details class="card th-rules"><summary><b>How to play</b> (first time? tap here)</summary>
      <ol><li>Everyone gets <b>2 secret cards</b>. Up to 5 <b>shared cards</b> go in the middle: 3 at once (the flop), then 1 (the turn), then 1 more (the river).</li>
      <li>Your hand is the <b>best 5 cards</b> out of your 2 plus the 5 shared ones. The app works it out for you.</li>
      <li>On your turn: <b>Fold</b> (give up this hand), <b>Check</b> (pass, if nobody has bet), <b>Call</b> (match the bet), or <b>Raise</b> (bet more). <b>All in</b> bets every chip you have.</li>
      <li>Two players put in forced bets (the <b>blinds</b>) each hand so there's always something to win. The D button moves one seat each hand.</li>
      <li>Win the pot by having the best hand at the end, or by betting so everyone else folds. Bluffing is allowed!</li></ol>
      <p><b>Best to worst:</b></p><ul><li>Royal flush: A K Q J 10, same suit</li><li>Straight flush: 5 in a row, same suit</li><li>Four of a kind</li><li>Full house: 3 of a kind + a pair</li>
      <li>Flush: 5 of the same suit</li><li>Straight: 5 in a row</li><li>Three of a kind</li><li>Two pair</li><li>Pair</li><li>High card</li></ul></details>`;

    const mineHole = me && s.hole[me] && s.p[me];
    const myCards = mineHole ? `<div class="th-mine">${s.hole[me].map((id) => card(id)).join('')}</div>
      <div class="th-hint">${s.p[me].folded ? '<span class="muted">You folded this hand.</span>' : esc(myHint(s.hole[me], s.board))}</div>` : '';

    if (s.phase === 'over') {
      const ranked = byNet(s), top = ranked[0], anyBuy = s.order.some((pid) => s.bought[pid]);
      const standings = anyBuy ? `<div class="card wc-scores"><h3>Final standings <small class="muted">(buy-backs paid back)</small></h3>${ranked.map((pid) =>
        `<div class="fk-row"><span>${who(player(pid))}</span><span class="muted">${s.chips[pid] || 0}${s.bought[pid] ? ` − ${s.start}` : ''}</span><b>${net(s, pid)}</b></div>`).join('')}</div>` : '';
      return head + `<div class="result good">♠️ ${who(player(top))} wins with ${net(s, top)} chips!</div>` + standings + (anyBuy ? '' : seats) + log +
        (control ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : '<p class="muted center">Thanks for playing!</p>');
    }

    if (s.phase === 'showdown' && s.result) {
      const r = s.result; r.pots = r.pots || []; r.shown = r.shown || {};
      const banner = r.pots.filter((p) => !p.back).map((p) => `<div class="result good">🏆 ${p.winners.map((x) => who(player(x))).join(' & ')} ${r.fold ? `wins ${p.amt} 🪙 (everyone else folded)` : `win${p.winners.length > 1 ? '' : 's'} ${esc(p.label)}: ${p.amt} 🪙<br><small>${esc(p.name)}</small>`}</div>`).join('');
      const winners = new Set(r.pots.flatMap((p) => p.winners));
      const shown = Object.keys(r.shown).length > 1 ? `<div class="th-show">${s.order.filter((pid) => r.shown[pid]).map((pid) => {
        const h = r.shown[pid];
        return `<div class="card ${winners.has(pid) ? 'win' : ''}"><div class="wc-who">${who(player(pid))} · ${esc(h.name)}</div>
          <div class="wc-hand">${s.hole[pid].map((id) => card(id, h.cards.includes(id) ? 'th-used' : '')).join('')}</div></div>`;
      }).join('')}</div>` : '';
      const next = s.last ? (control ? `<button class="big primary" ${act('next')}>See who won the game</button>` : '<p class="muted center">That was the last hand…</p>')
        : (control ? `<button class="big primary" ${act('next')}>Deal the next hand</button>` : '<p class="muted center">Next hand coming up in a moment…</p>');
      return head + banner + felt('Showdown') + shown + next + (me && !tv ? myCards : '') + seats + log;
    }

    // betting or running out the board
    let status = '';
    if (s.phase === 'runout') status = `<p class="center turnmsg">Everyone's all in. Dealing the rest of the cards…</p>`;
    else if (s.toAct && s.toAct === me) {
      const q = s.p[me], chips = s.chips[me] || 0, toCall = Math.max(0, s.curBet - q.bet);
      const max = q.bet + chips, min = Math.min(max, s.curBet + s.minRaise);
      const key = `${s.hand}-${s.street}-${s.curBet}`;
      if (L.key !== key) { L.key = key; L.to = min; L.open = false; }
      L.to = Math.max(min, Math.min(max, L.to || min));
      const btns = [];
      if (toCall > 0) btns.push(`<button class="big" ${act('fold')}>🏳 Fold</button>`);
      btns.push(toCall > 0 ? `<button class="big primary" ${act(chips <= toCall ? 'allin' : 'call')}>Call ${Math.min(toCall, chips)}${chips <= toCall ? ' (all in)' : ''}</button>`
        : `<button class="big primary" ${act('check')}>✋ Check</button>`);
      const canRaise = chips > toCall;
      if (canRaise) btns.push(`<button class="big" data-g="raise">${s.curBet ? '⬆ Raise' : '🪙 Bet'}…</button>`);
      let raise = '';
      if (canRaise && L.open) {
        const potAfterCall = pot + toCall;
        const rnd = (x) => Math.round(x / s.sb) * s.sb;
        const quick = [['½ pot', rnd(s.curBet + potAfterCall / 2)], ['Pot', rnd(s.curBet + potAfterCall)]]
          .filter(([, x]) => x > min && x < max).map(([l, x]) => `<button class="small" data-g="set" data-v="${x}" data-min="${min}" data-max="${max}">${l}</button>`).join('');
        const step = s.bb;
        raise = `<div class="th-raise"><div class="th-amt"><button data-g="amt" data-v="${-step}" data-min="${min}" data-max="${max}">−</button><span>🪙 ${L.to}</span><button data-g="amt" data-v="${step}" data-min="${min}" data-max="${max}">+</button></div>
          <div class="th-quick">${min < max ? `<button class="small" data-g="set" data-v="${min}" data-min="${min}" data-max="${max}">Min</button>` : ''}${quick}<button class="small" data-g="set" data-v="${max}" data-min="${min}" data-max="${max}">All in</button></div>
          <button class="big primary" ${L.to >= max ? act('allin') : act('raise', { to: L.to })}>${L.to >= max ? `All in (${max})` : `${s.curBet ? 'Raise to' : 'Bet'} ${L.to}`}</button></div>`;
      }
      status = `<p class="center turnmsg mine">👉 Your turn!${toCall > 0 ? ` It's ${toCall} to call.` : ''}</p><div class="th-acts">${btns.join('')}</div>${raise}`;
    } else if (s.toAct) {
      status = `<p class="center turnmsg">${who(player(s.toAct))} is deciding…</p>` +
        (control ? `<button class="small ghost" ${act('force', { pid: s.toAct })} data-confirm="Tap again to check or fold for ${name(s.toAct)}">Check or fold for ${name(s.toAct)}</button>` : '');
    }
    if (tv) return head + felt(STREETS[s.street] || '') + status + seats + log;
    return head + felt(STREETS[s.street] || '') + (mineHole ? myCards : me ? '<p class="center muted">You\'re sitting this hand out.</p>' : '') + status + seats + log + rules;
  },
};

const L = { key: '', to: 0, open: false };
