import { esc, act, who, shuffle } from '../util.js';

// Crazy Eights: match the top card's suit or rank. Eights are wild: play one any time and pick the next suit.
// First to play their last card wins the round and scores the cards left in everyone else's hands
// (8s = 50, K Q J = 10, Ace = 1, others face value).
// Optional "party" action cards: 2 = next player draws 2, Jack = skip, Ace = reverse, Queen of Spades = next player draws 5.
// Everything happens the moment someone acts, so nothing waits on the host's timer.

const SUITS = [
  { sym: '♠', name: 'Spades', col: '#1c2233' },
  { sym: '♥', name: 'Hearts', col: '#d32f2f' },
  { sym: '♦', name: 'Diamonds', col: '#d32f2f' },
  { sym: '♣', name: 'Clubs', col: '#1c2233' },
];
const RN = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
const R = (id) => 1 + ((id % 52) % 13); // 1 = Ace … 13 = King
const SU = (id) => Math.floor((id % 52) / 13);
const rn = (r) => RN[r] || String(r);
const word = (id) => `${{ 1: 'Ace', 11: 'Jack', 12: 'Queen', 13: 'King' }[R(id)] || R(id)} of ${SUITS[SU(id)].name}`;
const points = (id) => (R(id) === 8 ? 50 : R(id) >= 11 ? 10 : R(id));
const isQS = (id) => R(id) === 12 && SU(id) === 0;
const sortHand = (a, b) => SU(a) - SU(b) || R(a) - R(b);

if (typeof document !== 'undefined' && !document.getElementById('crazy8-css')) {
  const st = document.createElement('style');
  st.id = 'crazy8-css';
  st.textContent = `
.c8 { position: relative; width: 3.2em; height: 4.6em; min-height: 0; padding: 0; margin: 0; border-radius: .45em; background: #fff; color: var(--c8c, #111);
  border: 1px solid #0006; box-shadow: 0 3px 6px rgba(0,0,0,.35); display: inline-flex; flex-direction: column; align-items: center; justify-content: center;
  font-weight: 900; line-height: 1; flex: none; transition: transform .12s; }
.c8 .r { font-size: 1.45em; } .c8 .s { font-size: 1.35em; margin-top: .08em; }
.c8 .wild { position: absolute; bottom: .2em; left: 50%; transform: translateX(-50%); font-size: .45em; background: #f2b705; color: #222; padding: .1em .35em; border-radius: .3em; letter-spacing: .5px; }
.c8 .fx { position: absolute; top: .15em; right: .25em; font-size: .55em; }
.c8.eight { background: linear-gradient(160deg, #fff 60%, #fff3c4); }
.c8.back { background: repeating-linear-gradient(45deg, #7b1f2a 0 .3em, #9b2c37 .3em .6em); border: .2em solid #fff; color: #fff; }
.c8.back b { background: rgba(0,0,0,.45); padding: .15em .4em; border-radius: .3em; font-size: .85em; }
.c8.ok { box-shadow: 0 0 0 .2em #4caf50, 0 3px 6px rgba(0,0,0,.35); }
.c8.no { opacity: .45; }
.c8.ok:hover, .c8.ok:focus-visible { transform: translateY(-.4em); }
.c8.huge { font-size: 1.6em; }
.c8-mid { display: flex; justify-content: center; align-items: center; gap: 22px; margin: 6px 0; }
.c8-pile { display: flex; flex-direction: column; align-items: center; gap: 4px; }
.c8-now { text-align: center; font-weight: 800; margin: 2px 0 6px; font-size: 1.1em; }
.c8-now .suit { font-size: 1.3em; vertical-align: -.1em; }
.c8-hand { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; margin: 8px 0; padding-top: .4em; }
.c8-suits { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 8px 0; }
.c8-suits button { min-height: 3.2em; background: #fff; font-weight: 900; font-size: 1.2em; border: 3px solid #ccc; }
.c8-seats { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; margin: 8px 0; }
.c8-seat { border: 1px solid var(--line); border-radius: 12px; padding: 6px 8px; text-align: center; }
.c8-seat.now { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); }
.c8-seat .n { font-size: 1.4em; font-weight: 900; }
.c8-one { color: #ff5252; font-weight: 900; }
body.tv .c8-mid { font-size: 1.3em; } body.tv .c8-pile small { font-size: .6em; } body.tv .c8-seats { grid-template-columns: repeat(auto-fill, minmax(18vw, 1fr)); }`;
  document.head.append(st);
}

// ---------------- game rules (run by the host) ----------------
function norm(s) {
  s.order = s.order || []; s.hands = s.hands || {}; s.deck = s.deck || []; s.pile = s.pile || []; s.totals = s.totals || {}; s.log = s.log || [];
  for (const pid of s.order) s.hands[pid] = s.hands[pid] || [];
  return s;
}
const say = (s, t) => { s.log.push(t); if (s.log.length > 6) s.log.shift(); };
const nameOf = (ctx, pid) => (ctx.allPlayers || ctx.players || []).find((p) => p.id === pid)?.name || 'Someone';
const top = (s) => s.pile[s.pile.length - 1];
const nextOf = (s, pid, steps = 1) => { const n = s.order.length, i = s.order.indexOf(pid); return s.order[(((i + s.dir * steps) % n) + n) % n]; };
const isAction = (s, id) => s.party && (R(id) === 2 || R(id) === 11 || R(id) === 1 || isQS(id));

function canPlay(s, id) {
  if (R(id) === 8) return true;
  return SU(id) === s.suit || R(id) === R(top(s));
}
function drawOne(s) {
  if (!s.deck.length) {
    const t = s.pile.pop();
    s.deck = shuffle(s.pile); s.pile = [t];
    if (s.deck.length) say(s, '🔀 The discard pile was shuffled back in.');
  }
  return s.deck.length ? s.deck.pop() : null;
}

function dealRound(ctx, s) {
  const deck = shuffle([...Array(s.decks * 52).keys()]);
  const n = s.order.length <= 3 ? 7 : 5;
  s.hands = {};
  for (const pid of s.order) s.hands[pid] = deck.splice(0, n);
  const i = deck.findIndex((id) => R(id) !== 8 && !isAction(s, id)); // start on a plain card
  s.pile = deck.splice(i, 1); s.deck = deck;
  s.suit = SU(s.pile[0]); s.dir = 1; s.drawn = null; s.winner = null; s.passes = 0;
  s.turn = s.order[s.round % s.order.length];
  s.phase = 'play'; s.round++;
  say(s, `🃏 Round ${s.round}: ${nameOf(ctx, s.turn)} goes first.`);
}
function endTurn(s, pid, skipNext) { s.drawn = null; s.turn = nextOf(s, pid, skipNext ? 2 : 1); }

function take(ctx, s, pid, n) {
  let got = 0;
  for (let i = 0; i < n; i++) { const d = drawOne(s); if (d !== null) { s.hands[pid].push(d); got++; } }
  say(s, `😩 ${nameOf(ctx, pid)} draws ${got}.`);
}

function play(ctx, s, pid, id, suit) {
  const hand = s.hands[pid];
  hand.splice(hand.indexOf(id), 1);
  s.pile.push(id); s.passes = 0;
  s.suit = R(id) === 8 ? (suit >= 0 && suit <= 3 ? suit : SU(id)) : SU(id);
  say(s, `${nameOf(ctx, pid)} played the ${word(id)}${R(id) === 8 ? ` → ${SUITS[s.suit].sym} ${SUITS[s.suit].name}` : ''}.`);
  if (!hand.length) return winRound(ctx, s, pid);
  if (s.party) {
    const r = R(id);
    if (r === 11) { say(s, `⊘ ${nameOf(ctx, nextOf(s, pid))} is skipped.`); return endTurn(s, pid, true); }
    if (r === 1) {
      s.dir = -s.dir;
      if (s.order.length === 2) { say(s, '⇄ Reverse (with 2 players it works like a skip).'); return endTurn(s, pid, true); }
      say(s, '⇄ Direction reversed.'); return endTurn(s, pid, false);
    }
    if (r === 2 || isQS(id)) { take(ctx, s, nextOf(s, pid), r === 2 ? 2 : 5); return endTurn(s, pid, true); }
  }
  endTurn(s, pid, false);
}

function winRound(ctx, s, pid) {
  let pts = 0;
  for (const p of s.order) if (p !== pid) for (const id of s.hands[p]) pts += points(id);
  s.totals[pid] = (s.totals[pid] || 0) + pts;
  s.winner = pid; s.won = pts;
  say(s, `🎉 ${nameOf(ctx, pid)} went out and scores ${pts}!`);
  const best = Math.max(...s.order.map((p) => s.totals[p] || 0));
  s.phase = s.target && best < s.target ? 'roundEnd' : 'over';
}
// nobody can move and the deck is empty: lowest hand wins the round
function blocked(ctx, s) {
  const left = (p) => s.hands[p].reduce((a, id) => a + points(id), 0);
  const w = [...s.order].sort((a, b) => left(a) - left(b))[0];
  say(s, '🧱 Nobody can play and the deck is empty.');
  winRound(ctx, s, w);
}
const left = (s, pid) => s.hands[pid].reduce((a, id) => a + points(id), 0);
const standings = (s) => (s.target
  ? [...s.order].sort((a, b) => (s.totals[b] || 0) - (s.totals[a] || 0))
  : [...s.order].sort((a, b) => (a === s.winner ? -1 : b === s.winner ? 1 : left(s, a) - left(s, b))));
const nightScores = (s) => Object.fromEntries(standings(s).map((pid, i) => [pid, [50, 30, 20][i] ?? 10]));

// draw for the current player; returns true if the turn moved on
function doDraw(ctx, s, pid) {
  const hand = s.hands[pid];
  let d = drawOne(s), n = 0;
  if (d === null) {
    s.passes = (s.passes || 0) + 1;
    say(s, `${nameOf(ctx, pid)} can't play and passes.`);
    if (s.passes >= s.order.length) { blocked(ctx, s); return true; }
    endTurn(s, pid, false); return true;
  }
  hand.push(d); n = 1;
  while (s.until && !canPlay(s, d)) { const e = drawOne(s); if (e === null) break; d = e; hand.push(d); n++; }
  say(s, `${nameOf(ctx, pid)} drew ${n === 1 ? 'a card' : n + ' cards'}.`);
  if (canPlay(s, d)) { s.drawn = d; return false; }
  s.passes = s.until ? (s.passes || 0) + 1 : 0;
  if (s.until && s.passes >= s.order.length) { blocked(ctx, s); return true; }
  endTurn(s, pid, false); return true;
}

function bestSuit(s, pid) {
  const n = [0, 0, 0, 0];
  for (const id of s.hands[pid]) if (R(id) !== 8) n[SU(id)]++;
  return n.indexOf(Math.max(...n));
}
function autoTurn(ctx, s) {
  const pid = s.turn, hand = s.hands[pid];
  if (s.drawn !== null && s.drawn !== undefined) return play(ctx, s, pid, s.drawn, bestSuit(s, pid));
  const ok = hand.filter((id) => canPlay(s, id)).sort((a, b) => (R(a) === 8) - (R(b) === 8) || points(b) - points(a));
  if (ok.length) return play(ctx, s, pid, ok[0], bestSuit(s, pid));
  if (!doDraw(ctx, s, pid) && s.drawn !== null) play(ctx, s, pid, s.drawn, bestSuit(s, pid));
}

export default {
  id: 'crazy8',
  name: 'Crazy Eights',
  emoji: '🎱',
  blurb: 'Match the suit or the number. Eights are wild: play one any time and pick the next suit. First to get rid of every card wins!',
  minPlayers: 2,
  setup: [
    { key: 'target', label: 'How long?', default: '0', options: [['0', 'One round (first to go out wins)'], ['100', 'First to 100 points'], ['250', 'First to 250 points']] },
    { key: 'draw', label: "When you can't play", default: 'until', options: [['until', 'Keep drawing until you can (classic)'], ['one', 'Draw one card, then pass']] },
    { key: 'party', label: 'Action cards?', default: 'no', options: [['no', 'No, just wild 8s (classic)'], ['yes', 'Yes: 2 = draw 2, J = skip, A = reverse, Q♠ = draw 5']] },
  ],

  init(ctx, st) {
    const order = shuffle(ctx.players.map((p) => p.id));
    const s = { order, decks: order.length > 5 ? 2 : 1, target: +st.target || 0, until: st.draw !== 'one', party: st.party === 'yes', round: 0, totals: {}, log: [] };
    norm(s);
    dealRound(ctx, s);
    return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (s.phase === 'roundEnd') {
      if (a.type === 'next' && ctx.isControl(from)) { dealRound(ctx, s); return { state: s }; }
      return null;
    }
    if (s.phase !== 'play') return null;
    const over = () => (s.phase === 'over' ? nightScores(s) : null);
    if (a.type === 'skip' && ctx.isControl(from) && from !== s.turn) { autoTurn(ctx, s); return { state: s, scores: over() }; }
    if (from !== s.turn) return null;
    if (a.type === 'play') {
      const id = +a.id;
      if (!s.hands[from].includes(id) || !canPlay(s, id)) return null;
      if (s.drawn !== null && s.drawn !== undefined && id !== s.drawn) return null;
      play(ctx, s, from, id, +a.suit);
      return { state: s, scores: over() };
    }
    if (a.type === 'draw' && (s.drawn === null || s.drawn === undefined)) { doDraw(ctx, s, from); return { state: s, scores: over() }; }
    if (a.type === 'keep' && s.drawn !== null && s.drawn !== undefined) { endTurn(s, from, false); return { state: s }; }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    if (s.phase === 'play' && s.turn && !ctx.isOnline(s.turn)) { autoTurn(ctx, s); return { state: s, scores: s.phase === 'over' ? nightScores(s) : null }; }
    return null;
  },

  local(d) {
    if (d.g === 'eight') L.eight = +d.id;
    else if (d.g === 'cancel') L.eight = null;
  },

  view(v) {
    const { s, me, control, player, tv } = v;
    norm(s);
    const name = (pid) => esc(player(pid)?.name || 'Someone');
    const fx = (id) => (!s.party ? '' : R(id) === 2 ? '+2' : R(id) === 11 ? '⊘' : R(id) === 1 ? '⇄' : isQS(id) ? '+5' : '');
    const card = (id, cls = '', attrs = 'tabindex="-1"') => `<button class="c8 ${R(id) === 8 ? 'eight' : ''} ${cls}" style="--c8c:${SUITS[SU(id)].col}" ${attrs} aria-label="${esc(word(id))}">
      <span class="r">${rn(R(id))}</span><span class="s">${SUITS[SU(id)].sym}</span>${R(id) === 8 ? '<span class="wild">WILD</span>' : ''}${fx(id) ? `<span class="fx">${fx(id)}</span>` : ''}</button>`;
    const t = top(s);
    const su = SUITS[s.suit ?? 0];
    const dir = s.party && s.order.length > 2 ? ` ${s.dir === 1 ? '↻' : '↺'}` : '';
    const mid = `<div class="c8-mid"><div class="c8-pile"><div class="c8 back"><b>${s.deck.length}</b></div><small>Deck</small></div>
      <div class="c8-pile">${t !== undefined ? card(t, 'huge') : ''}<small>Discard</small></div></div>
      <div class="c8-now">Play a <span class="suit" style="color:${su.col === '#1c2233' ? 'inherit' : su.col}">${su.sym}</span> ${su.name.slice(0, -1)}${t !== undefined && R(t) !== 8 ? `, ${R(t) === 1 ? 'an Ace' : `a ${rn(R(t))}`}` : ''} or an 8${dir}</div>`;
    const seats = `<div class="c8-seats">${s.order.map((pid) => `<div class="c8-seat ${pid === s.turn && s.phase === 'play' ? 'now' : ''}">
      <div>${who(player(pid))}</div><div class="n">🂠 ${s.hands[pid].length}${s.hands[pid].length === 1 ? ' <span class="c8-one">1 LEFT</span>' : ''}</div>
      ${s.target ? `<div class="muted">${s.totals[pid] || 0} pts</div>` : ''}</div>`).join('')}</div>`;
    const log = s.log.length ? `<div class="card tp-log">${s.log.slice(-3).map((x) => `<div>${esc(x)}</div>`).join('')}</div>` : '';
    const rules = tv ? '' : `<details class="card th-rules"><summary><b>How to play</b> (first time? tap here)</summary><ol>
      <li>On your turn, play a card with the same <b>suit</b> (♠ ♥ ♦ ♣) or the same <b>number</b> as the top card.</li>
      <li><b>Eights are wild.</b> Play one any time, then pick the suit the next player has to match.</li>
      <li>Can't play? Tap <b>Draw</b>. ${s.until ? 'You keep drawing until you get a card you can play.' : 'You draw one card; if it fits you can play it, otherwise your turn ends.'}</li>
      ${s.party ? '<li>Action cards: <b>2</b> = next player draws 2 and misses a turn, <b>Jack</b> = skip the next player, <b>Ace</b> = reverse direction, <b>Queen of Spades</b> = next player draws 5 and misses a turn.</li>' : ''}
      <li>First to play their last card wins the round${s.target ? ` and scores the cards left in everyone's hands (8s = 50, K Q J = 10, Ace = 1, others face value). First to ${s.target} points wins` : ''}.</li></ol></details>`;

    if (s.phase === 'over' || s.phase === 'roundEnd') {
      const ranked = standings(s);
      const board = `<div class="card wc-scores"><h3>${s.phase === 'over' ? 'Final scores' : 'Scores'}${s.target ? ` <small class="muted">(first to ${s.target})</small>` : ''}</h3>
        ${ranked.map((pid) => `<div class="fk-row"><span>${who(player(pid))}</span><span class="muted">${pid === s.winner ? `went out${s.target ? ` · +${s.won}` : ''}` : `${s.hands[pid].length} cards left (${left(s, pid)} pts)`}</span><b>${s.target ? s.totals[pid] || 0 : ''}</b></div>`).join('')}</div>`;
      const head = s.phase === 'over' ? `<div class="result good">🏆 ${who(player(s.target ? ranked[0] : s.winner))} wins!</div>` : `<div class="result good">🎉 ${who(player(s.winner))} went out and scores ${s.won}!</div>`;
      const btn = control ? (s.phase === 'over' ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : `<button class="big primary" ${act('next')}>Deal the next round</button>`) : `<p class="muted center">Waiting for the captain…</p>`;
      return head + board + btn + log;
    }

    // TV, or someone watching
    if (!me || !s.hands[me] || tv) {
      return `<p class="center turnmsg">🎴 ${who(player(s.turn))}'s turn</p>` + mid + seats + log +
        (control && s.turn !== me ? `<button class="small ghost" ${act('skip')} data-confirm="Tap again to play ${name(s.turn)}'s turn for them">Play ${name(s.turn)}'s turn for them</button>` : '');
    }

    // ---- my phone
    const hand = [...s.hands[me]].sort(sortHand);
    const mine = s.turn === me;
    const drawnOK = s.drawn !== null && s.drawn !== undefined;
    let status, controls = '';
    if (mine && L.eight !== null && L.eight !== undefined && hand.includes(L.eight)) {
      status = `<p class="center turnmsg mine">🎱 Crazy eight! Pick the next suit</p>`;
      controls = `<div class="c8-suits">${SUITS.map((x, i) => `<button style="color:${x.col}" ${act('play', { id: L.eight, suit: i })}>${x.sym} ${x.name}</button>`).join('')}</div>
        <div class="center"><button class="small ghost" data-g="cancel">Cancel</button></div>`;
    } else if (mine) {
      L.eight = null;
      const any = hand.some((id) => canPlay(s, id));
      if (drawnOK) status = `<p class="center turnmsg mine">You drew the ${esc(word(s.drawn))}. Play it or keep it?</p>`;
      else status = `<p class="center turnmsg mine">👉 Your turn! ${any ? 'Tap a green-outlined card to play it.' : 'Nothing fits, so tap Draw.'}</p>`;
      controls = drawnOK
        ? `<div class="bj-acts"><button class="big" ${act('keep')}>Keep it</button></div>`
        : `<div class="bj-acts"><button class="big ${any ? '' : 'primary'}" ${act('draw')}>${s.deck.length || s.pile.length > 1 ? (s.until ? 'Draw until I can play' : 'Draw a card') : 'Pass (no cards left)'}</button></div>`;
    } else status = `<p class="center turnmsg">Waiting for ${who(player(s.turn))}…</p>`;
    const handHtml = `<div class="c8-hand">${hand.map((id) => {
      const ok = mine && canPlay(s, id) && (!drawnOK || id === s.drawn) && (L.eight === null || L.eight === undefined);
      const attrs = ok ? (R(id) === 8 ? `data-g="eight" data-id="${id}"` : act('play', { id })) : 'tabindex="-1"';
      return card(id, mine ? (ok ? 'ok' : 'no') : '', attrs);
    }).join('')}</div>`;
    return mid + status + handHtml + controls + seats + log + rules;
  },
};

// this device only: an 8 waiting for its suit
const L = { eight: null };
export const _test = { canPlay, points, R, SU };
