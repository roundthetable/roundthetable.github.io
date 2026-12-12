import { esc, act, who, shuffle } from '../util.js';

// Last Card (plays like UNO): match the top card by color or by number/symbol, or play a Wild.
// First to empty their hand wins the round and scores the cards left in everyone else's hands.
//  Deck (108): each color has one 0, two each of 1-9, two Skip, two Reverse, two Draw Two; plus 4 Wild and 4 Wild Draw Four.
//  Down to one card? Tap "Last card!" before anyone catches you, or you draw 2.
//  House rules (setup): stacking +2/+4, draw until you can play, and how long the game runs.
// Everything happens the moment someone acts, so nothing waits on the host's timer.

const COLORS = [
  { name: 'Red', col: '#d32f2f' },
  { name: 'Yellow', col: '#f2b705' },
  { name: 'Green', col: '#2e8b3a' },
  { name: 'Blue', col: '#1565c0' },
];
// card table: id -> { c: color 0-3 (4 = wild), v: '0'..'9' | 'S' | 'R' | 'D2' | 'W' | 'W4' }
const CARDS = [];
for (let c = 0; c < 4; c++) {
  CARDS.push({ c, v: '0' });
  for (const v of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'S', 'R', 'D2']) { CARDS.push({ c, v }); CARDS.push({ c, v }); }
}
for (let i = 0; i < 4; i++) CARDS.push({ c: 4, v: 'W' });
for (let i = 0; i < 4; i++) CARDS.push({ c: 4, v: 'W4' });
const C = (id) => CARDS[id];
const isWild = (id) => C(id).c === 4;
const points = (id) => { const v = C(id).v; return v === 'W' || v === 'W4' ? 50 : v === 'S' || v === 'R' || v === 'D2' ? 20 : +v; };
const SYM = { S: '⊘', R: '⇄', D2: '+2', W: '★', W4: '+4' };
const label = (id) => SYM[C(id).v] || C(id).v;
const word = (id) => { const k = C(id); const n = { S: 'Skip', R: 'Reverse', D2: 'Draw Two', W: 'Wild', W4: 'Wild Draw Four' }[k.v] || k.v; return k.c === 4 ? n : `${COLORS[k.c].name} ${n}`; };
const order = (a, b) => C(a).c - C(b).c || ('0123456789SRD2WW4'.indexOf(C(a).v) - '0123456789SRD2WW4'.indexOf(C(b).v));

if (typeof document !== 'undefined' && !document.getElementById('lastcard-css')) {
  const st = document.createElement('style');
  st.id = 'lastcard-css';
  st.textContent = `
.lc { position: relative; width: 3.3em; height: 5em; min-height: 0; padding: 0; margin: 0; border-radius: .55em; border: .22em solid #fff;
  background: var(--lcc, #222); color: #fff; box-shadow: 0 3px 6px rgba(0,0,0,.4); display: inline-flex; align-items: center; justify-content: center; flex: none;
  font-weight: 900; transition: transform .12s; overflow: hidden; }
.lc::before { content: ''; position: absolute; inset: 14% 8%; background: #fff; border-radius: 50%; transform: rotate(-28deg); }
.lc b { position: relative; color: var(--lcc, #222); font-size: 1.45em; line-height: 1; text-shadow: 0 1px 0 rgba(0,0,0,.15); }
.lc i { position: absolute; top: .18em; left: .28em; font-style: normal; font-size: .62em; color: #fff; }
.lc.wild { background: conic-gradient(#d32f2f 0 25%, #f2b705 0 50%, #2e8b3a 0 75%, #1565c0 0); }
.lc.wild b { color: #222; }
.lc.back { background: #1b1b1b; } .lc.back::before { background: #d32f2f; } .lc.back b { color: #f2b705; font-size: .9em; }
.lc.ok { box-shadow: 0 0 0 .2em #4caf50, 0 3px 6px rgba(0,0,0,.4); }
.lc.no { opacity: .45; }
.lc.ok:hover, .lc.ok:focus-visible { transform: translateY(-.4em); }
.lc.big { font-size: 1.6em; }
.lc-mid { display: flex; justify-content: center; align-items: center; gap: 22px; margin: 6px 0; }
.lc-pile { display: flex; flex-direction: column; align-items: center; gap: 4px; }
.lc-now { text-align: center; font-weight: 800; margin: 2px 0 6px; }
.lc-dot { display: inline-block; width: .9em; height: .9em; border-radius: 50%; vertical-align: -.1em; border: 2px solid #fff; }
.lc-hand { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; margin: 8px 0; padding-top: .4em; }
.lc-colors { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 8px 0; }
.lc-colors button { min-height: 3.2em; color: #fff; font-weight: 900; font-size: 1.15em; border: 3px solid #fff; }
.lc-uno { background: #d32f2f !important; color: #fff !important; font-weight: 900; font-size: 1.25em; animation: lcpulse 1s infinite; }
@keyframes lcpulse { 50% { transform: scale(1.04); } }
.lc-seats { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; margin: 8px 0; }
.lc-seat { border: 1px solid var(--line); border-radius: 12px; padding: 6px 8px; text-align: center; }
.lc-seat.now { border-color: var(--accent); box-shadow: 0 0 0 2px var(--accent); }
.lc-seat .n { font-size: 1.4em; font-weight: 900; }
.lc-one { color: #ff5252; font-weight: 900; }
body.tv .lc-mid { font-size: 1.3em; } body.tv .lc-pile small { font-size: .6em; } body.tv .lc-seats { grid-template-columns: repeat(auto-fill, minmax(18vw, 1fr)); }`;
  document.head.append(st);
}

// ---------------- game rules (run by the host) ----------------
function norm(s) {
  s.order = s.order || []; s.hands = s.hands || {}; s.deck = s.deck || []; s.pile = s.pile || []; s.totals = s.totals || {};
  s.called = s.called || {}; s.log = s.log || [];
  for (const pid of s.order) s.hands[pid] = s.hands[pid] || [];
  return s;
}
const say = (s, t) => { s.log.push(t); if (s.log.length > 6) s.log.shift(); };
const nameOf = (ctx, pid) => (ctx.allPlayers || ctx.players || []).find((p) => p.id === pid)?.name || 'Someone';
const top = (s) => s.pile[s.pile.length - 1];
const nextOf = (s, pid, steps = 1) => { const n = s.order.length, i = s.order.indexOf(pid); return s.order[(((i + s.dir * steps) % n) + n) % n]; };

function canPlay(s, id) {
  const k = C(id), t = C(top(s));
  if (s.pend) { // a +2 / +4 is waiting: only stacking is allowed
    if (!s.stack) return false;
    return k.v === 'W4' || (k.v === 'D2' && t.v === 'D2');
  }
  if (k.c === 4) return true;
  return k.c === s.color || k.v === t.v;
}
function drawOne(s) {
  if (!s.deck.length) {
    const t = s.pile.pop();
    s.deck = shuffle(s.pile); s.pile = [t];
    say(s, '🔀 The discard pile was shuffled back in.');
  }
  return s.deck.length ? s.deck.pop() : null; // every card is in someone's hand
}

function dealRound(ctx, s) {
  const deck = shuffle([...CARDS.keys()]);
  s.hands = {};
  for (const pid of s.order) s.hands[pid] = deck.splice(0, 7);
  // start on a plain number card
  let i = deck.findIndex((id) => /^\d$/.test(C(id).v));
  s.pile = deck.splice(i, 1); s.deck = deck;
  s.color = C(s.pile[0]).c; s.dir = 1; s.pend = 0; s.drawn = null; s.called = {}; s.caught = null; s.winner = null;
  s.turn = s.order[s.round % s.order.length];
  s.phase = 'play'; s.round++;
  say(s, `🃏 Round ${s.round}: ${nameOf(ctx, s.turn)} goes first.`);
}

function endTurn(ctx, s, pid, skipNext) {
  s.drawn = null;
  s.turn = nextOf(s, pid, skipNext ? 2 : 1);
}

function play(ctx, s, pid, id, color) {
  const hand = s.hands[pid];
  hand.splice(hand.indexOf(id), 1);
  s.pile.push(id);
  const k = C(id);
  s.color = k.c === 4 ? (color >= 0 && color <= 3 ? color : 0) : k.c;
  // forgot to call? anyone can catch them until the next player moves
  if (hand.length === 1 && !s.called[pid]) s.caught = pid; else if (s.caught === pid) s.caught = null;
  if (hand.length !== 1) delete s.called[pid];
  say(s, `${nameOf(ctx, pid)} played ${word(id)}${k.c === 4 ? ` → ${COLORS[s.color].name}` : ''}.`);
  if (!hand.length) return winRound(ctx, s, pid);
  const n = s.order.length;
  if (k.v === 'S') { say(s, `⊘ ${nameOf(ctx, nextOf(s, pid))} is skipped.`); return endTurn(ctx, s, pid, true); }
  if (k.v === 'R') {
    s.dir = -s.dir;
    if (n === 2) { say(s, '⇄ Reverse (with 2 players it works like a Skip).'); return endTurn(ctx, s, pid, true); }
    say(s, '⇄ Direction reversed.');
    return endTurn(ctx, s, pid, false);
  }
  if (k.v === 'D2' || k.v === 'W4') {
    s.pend = (s.pend || 0) + (k.v === 'D2' ? 2 : 4);
    if (s.stack) return endTurn(ctx, s, pid, false); // next player may stack or take them
    const victim = nextOf(s, pid);
    take(ctx, s, victim, s.pend); s.pend = 0;
    return endTurn(ctx, s, pid, true);
  }
  endTurn(ctx, s, pid, false);
}
function take(ctx, s, pid, n) {
  for (let i = 0; i < n; i++) { const d = drawOne(s); if (d !== null) s.hands[pid].push(d); }
  delete s.called[pid]; if (s.caught === pid) s.caught = null;
  say(s, `😩 ${nameOf(ctx, pid)} draws ${n}.`);
}

function winRound(ctx, s, pid) {
  let pts = 0;
  for (const p of s.order) if (p !== pid) for (const id of s.hands[p]) pts += points(id);
  s.totals[pid] = (s.totals[pid] || 0) + pts;
  s.winner = pid; s.won = pts; s.caught = null;
  say(s, `🎉 ${nameOf(ctx, pid)} went out and scores ${pts}!`);
  const best = Math.max(...s.order.map((p) => s.totals[p] || 0));
  s.phase = s.target && best < s.target ? 'roundEnd' : 'over';
}
const left = (s, pid) => s.hands[pid].reduce((a, id) => a + points(id), 0);
const standings = (s) => (s.target
  ? [...s.order].sort((a, b) => (s.totals[b] || 0) - (s.totals[a] || 0))
  : [...s.order].sort((a, b) => (a === s.winner ? -1 : b === s.winner ? 1 : left(s, a) - left(s, b))));
const nightScores = (s) => {
  const ranked = standings(s);
  return Object.fromEntries(ranked.map((pid, i) => [pid, [50, 30, 20][i] ?? 10]));
};

// a phone that dropped out, or "play their turn for them"
function autoTurn(ctx, s) {
  const pid = s.turn, hand = s.hands[pid];
  if (s.pend) {
    const st = hand.find((id) => canPlay(s, id));
    if (st !== undefined) return play(ctx, s, pid, st, bestColor(s, pid));
    take(ctx, s, pid, s.pend); s.pend = 0; return endTurn(ctx, s, pid, false);
  }
  const ok = hand.filter((id) => canPlay(s, id)).sort((a, b) => isWild(a) - isWild(b) || points(b) - points(a));
  if (ok.length) { s.called[pid] = 1; return play(ctx, s, pid, ok[0], bestColor(s, pid)); }
  const d = drawOne(s);
  if (d === null) return endTurn(ctx, s, pid, false);
  hand.push(d);
  if (canPlay(s, d)) return play(ctx, s, pid, d, bestColor(s, pid));
  endTurn(ctx, s, pid, false);
}
function bestColor(s, pid) {
  const n = [0, 0, 0, 0];
  for (const id of s.hands[pid]) if (!isWild(id)) n[C(id).c]++;
  return n.indexOf(Math.max(...n));
}

export default {
  id: 'lastcard',
  name: 'Last Card',
  emoji: '🟥',
  blurb: 'Plays like UNO: match the color or number, play Skips, Reverses, Draw Twos and Wilds, and shout "Last card!" before you get caught.',
  minPlayers: 2,
  setup: [
    { key: 'target', label: 'How long?', default: '0', options: [['0', 'One round (first to go out wins)'], ['250', 'First to 250 points'], ['500', 'First to 500 points (classic)']] },
    { key: 'stack', label: 'Stack +2 and +4 cards?', default: 'no', options: [['no', 'No (official rules)'], ['yes', 'Yes (house rule: pass it on!)']] },
    { key: 'drawuntil', label: 'When you draw', default: 'one', options: [['one', 'Draw one card'], ['until', 'Keep drawing until you can play']] },
  ],

  init(ctx, st) {
    const s = { order: shuffle(ctx.players.map((p) => p.id)), target: +st.target || 0, stack: st.stack === 'yes', until: st.drawuntil === 'until', round: 0, totals: {}, log: [] };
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
    // calling "last card" (before or right after playing down to one)
    if (a.type === 'call' && s.hands[from]) {
      const n = s.hands[from].length;
      if (n === 1 || (n === 2 && s.turn === from)) { s.called[from] = 1; if (s.caught === from) s.caught = null; say(s, `📣 ${nameOf(ctx, from)}: "Last card!"`); return { state: s }; }
      return null;
    }
    if (a.type === 'catch' && s.caught && s.caught !== from && s.hands[s.caught]?.length === 1) {
      const pid = s.caught;
      say(s, `🚨 ${nameOf(ctx, from)} caught ${nameOf(ctx, pid)} not calling "Last card!"`);
      take(ctx, s, pid, 2);
      return { state: s };
    }
    if (a.type === 'skip' && ctx.isControl(from) && from !== s.turn) { s.caught = null; autoTurn(ctx, s); return { state: s, scores: over() }; }
    if (from !== s.turn) return null;
    const hand = s.hands[from];
    if (a.type === 'play') {
      const id = +a.id;
      if (!hand.includes(id) || !canPlay(s, id)) return null;
      if (s.drawn !== null && s.drawn !== undefined && id !== s.drawn) return null; // after drawing, only that card may be played
      if (s.caught && s.caught !== from) s.caught = null; // the chance to catch passes once the next player moves
      play(ctx, s, from, id, +a.color);
      return { state: s, scores: over() };
    }
    if (a.type === 'draw' && (s.drawn === null || s.drawn === undefined)) {
      if (s.caught && s.caught !== from) s.caught = null;
      if (s.pend) { take(ctx, s, from, s.pend); s.pend = 0; endTurn(ctx, s, from, false); return { state: s }; }
      let d = drawOne(s), n = 1;
      if (d === null) { say(s, `${nameOf(ctx, from)} passes (no cards left to draw).`); endTurn(ctx, s, from, false); return { state: s }; }
      hand.push(d);
      while (s.until && !canPlay(s, d) && n < 40) { const e = drawOne(s); if (e === null) break; d = e; hand.push(d); n++; }
      delete s.called[from];
      say(s, `${nameOf(ctx, from)} drew ${n === 1 ? 'a card' : n + ' cards'}.`);
      if (canPlay(s, d)) s.drawn = d; else endTurn(ctx, s, from, false);
      return { state: s };
    }
    if (a.type === 'keep' && s.drawn !== null && s.drawn !== undefined) { endTurn(ctx, s, from, false); return { state: s }; }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    if (s.phase === 'play' && s.turn && !ctx.isOnline(s.turn)) { autoTurn(ctx, s); return { state: s, scores: s.phase === 'over' ? nightScores(s) : null }; }
    return null;
  },

  local(d) {
    if (d.g === 'pick') L.wild = +d.id;
    else if (d.g === 'cancel') L.wild = null;
  },

  view(v) {
    const { s, me, control, player, tv } = v;
    norm(s);
    const name = (pid) => esc(player(pid)?.name || 'Someone');
    const card = (id, cls = '', attrs = 'tabindex="-1"') => {
      const k = C(id);
      return `<button class="lc ${k.c === 4 ? 'wild' : ''} ${cls}" style="--lcc:${k.c === 4 ? '#222' : COLORS[k.c].col}" ${attrs} aria-label="${esc(word(id))}"><i>${esc(label(id))}</i><b>${esc(label(id))}</b></button>`;
    };
    const backCard = (n) => `<div class="lc back"><b>${n}</b></div>`;
    const t = top(s);
    const colorDot = `<span class="lc-dot" style="background:${COLORS[s.color ?? 0].col}"></span>`;
    const dirTxt = s.dir === 1 ? '↻' : '↺';
    const mid = `<div class="lc-mid"><div class="lc-pile">${backCard(s.deck.length)}<small>Deck</small></div>
      <div class="lc-pile">${t !== undefined ? card(t, 'big') : ''}<small>Discard</small></div></div>
      <div class="lc-now">${colorDot} ${COLORS[s.color ?? 0].name} to play ${dirTxt}${s.pend ? ` · <span class="lc-one">+${s.pend} waiting!</span>` : ''}</div>`;
    const seats = `<div class="lc-seats">${s.order.map((pid) => `<div class="lc-seat ${pid === s.turn && s.phase === 'play' ? 'now' : ''}">
      <div>${who(player(pid))}</div><div class="n">🂠 ${s.hands[pid].length}${s.hands[pid].length === 1 ? ' <span class="lc-one">LAST CARD</span>' : ''}</div>
      ${s.target ? `<div class="muted">${s.totals[pid] || 0} pts</div>` : ''}</div>`).join('')}</div>`;
    const log = s.log.length ? `<div class="card tp-log">${s.log.slice(-3).map((x) => `<div>${esc(x)}</div>`).join('')}</div>` : '';
    const caughtBtn = s.caught && s.caught !== me && s.hands[s.caught]?.length === 1 && me && s.hands[me]
      ? `<button class="big lc-uno" ${act('catch')}>🚨 Catch ${name(s.caught)}! (didn't call "Last card")</button>` : '';
    const rules = tv ? '' : `<details class="card th-rules"><summary><b>How to play</b> (first time? tap here)</summary><ol>
      <li>On your turn, play a card that matches the top card's <b>color</b> or its <b>number/symbol</b>. A <b>Wild</b> can always be played, and you pick the next color.</li>
      <li>Can't (or don't want to) play? Tap <b>Draw</b>. If the card you draw fits, you can play it right away.</li>
      <li><b>⊘ Skip</b>: the next player misses a turn. <b>⇄ Reverse</b>: play changes direction. <b>+2</b>: the next player draws 2 and misses a turn. <b>+4</b>: pick a color, the next player draws 4 and misses a turn.</li>
      <li>When you're down to one card, tap <b>"Last card!"</b>. If someone catches you first, you draw 2.</li>
      <li>First to play their last card wins the round${s.target ? ` and scores the cards left in everyone's hands (numbers = face value, action cards 20, Wilds 50). First to ${s.target} points wins` : ''}.</li>
      ${s.stack ? '<li>House rule: you can answer a +2 with a +2 (or a +4), and a +4 with a +4. The pile keeps growing until someone has to take it all!</li>' : ''}</ol></details>`;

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
    const hand = [...s.hands[me]].sort(order);
    const mine = s.turn === me;
    let status, controls = '';
    if (mine && L.wild !== null && L.wild !== undefined && hand.includes(L.wild)) {
      status = `<p class="center turnmsg mine">🎨 Pick the next color</p>`;
      controls = `<div class="lc-colors">${COLORS.map((c, i) => `<button style="background:${c.col}" ${act('play', { id: L.wild, color: i })}>${c.name}</button>`).join('')}</div>
        <div class="center"><button class="small ghost" data-g="cancel">Cancel</button></div>`;
    } else if (mine) {
      L.wild = null;
      const drawnOK = s.drawn !== null && s.drawn !== undefined;
      if (s.pend) status = `<p class="center turnmsg mine">😬 +${s.pend} is coming your way! ${hand.some((id) => canPlay(s, id)) ? 'Stack a card on it, or take them.' : `Tap Draw to take ${s.pend}.`}</p>`;
      else if (drawnOK) status = `<p class="center turnmsg mine">You drew a ${esc(word(s.drawn))}. Play it or keep it?</p>`;
      else status = `<p class="center turnmsg mine">👉 Your turn! Tap a green-outlined card to play it${hand.some((id) => canPlay(s, id)) ? '' : ' (nothing fits, so tap Draw)'}.</p>`;
      controls = drawnOK
        ? `<div class="bj-acts"><button class="big" ${act('keep')}>Keep it</button></div>`
        : `<div class="bj-acts"><button class="big ${hand.some((id) => canPlay(s, id)) ? '' : 'primary'}" ${act('draw')}>${s.pend ? `Take ${s.pend} cards` : 'Draw a card'}</button></div>`;
    } else status = `<p class="center turnmsg">Waiting for ${who(player(s.turn))}…</p>`;
    const myCall = s.hands[me].length <= 2 && !s.called[me] && (s.hands[me].length === 1 || mine)
      ? `<button class="big lc-uno" ${act('call')}>📣 Last card!</button>` : '';
    const handHtml = `<div class="lc-hand">${hand.map((id) => {
      const ok = mine && canPlay(s, id) && (s.drawn === null || s.drawn === undefined || id === s.drawn) && L.wild === null;
      const attrs = ok ? (isWild(id) ? `data-g="pick" data-id="${id}"` : act('play', { id })) : 'tabindex="-1"';
      return card(id, mine ? (ok ? 'ok' : 'no') : '', attrs);
    }).join('')}</div>`;
    return mid + caughtBtn + status + myCall + handHtml + controls + seats + log + rules;
  },
};

// this device only: a Wild waiting for its color
const L = { wild: null };
export const _test = { CARDS, canPlay, points };
