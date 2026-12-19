import { esc, act, who, shuffle } from '../util.js';

// Shared bits for 2-player board games (Chess, Checkers): picking who plays, turns,
// resign / draw offers, rematch with colors swapped. Everyone else in the room watches.
// A game module supplies: sides [[key, label], [key, label]] (first side moves first) and fresh() for a new board.

// Opponent choice shown on the setup screen of each 2-player game.
export const OPPONENT = { key: 'opp', label: 'Opponent', default: 'human', options: [['human', 'Another player'], ['easy', '🤖 Computer: Easy'], ['medium', '🤖 Computer: Medium'], ['hard', '🤖 Computer: Hard']] };
const LEVELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const BOT_MS = 900; // the computer waits a moment so its move is easy to follow

// Name and avatar for a seat, including the computer.
export function seatPlayer(v, pid) {
  if (pid === 'cpu') return { id: 'cpu', name: `Computer (${LEVELS[v.s.bot?.level] || 'Easy'})`, avatar: '🤖' };
  return v.player(pid);
}
function botSeats(g) {
  const k = g.sides[Math.floor(Math.random() * 2)][0];
  return { [k]: 'cpu' };
}

export function duelInit(ctx, g, st = {}) {
  const s = { phase: 'seat', seats: {}, wins: {}, games: 0 };
  if (LEVELS[st.opp]) {
    s.bot = { level: st.opp };
    s.seats = botSeats(g);
    if (ctx.players.length === 1) {
      s.seats[other(g, Object.keys(s.seats)[0])] = ctx.players[0].id;
      return begin(s, g, ctx.now);
    }
    return s;
  }
  if (ctx.players.length === 2) {
    const [a, b] = shuffle(ctx.players.map((p) => p.id));
    s.seats = { [g.sides[0][0]]: a, [g.sides[1][0]]: b };
    return begin(s, g, ctx.now);
  }
  return s;
}

function begin(s, g, now) {
  return { ...s, ...g.fresh(), phase: 'play', turn: g.sides[0][0], result: null, offer: null, last: null, note: null, at: now || 0 };
}

// Runs on the host every half second: lets the computer move and answer draw offers.
export function duelTick(ctx, g, s) {
  if (!s.bot || s.phase !== 'play') return null;
  if (s.offer && s.seats[s.offer] !== 'cpu') { s.offer = null; s.note = '🤖 The computer says "no thanks" to a draw.'; return { state: s }; }
  if (s.seats[s.turn] !== 'cpu' || ctx.now - (s.at || 0) < BOT_MS) return null;
  const m = g.botMove(s, s.turn, s.bot.level);
  if (!m) return null;
  return g.reduce(ctx, s, 'cpu', { type: 'move', f: m.f, t: m.t, promo: m.promo });
}

export const sideOf = (s, pid) => Object.keys(s.seats || {}).find((k) => s.seats[k] === pid) || null;
export const other = (g, side) => (side === g.sides[0][0] ? g.sides[1][0] : g.sides[0][0]);
export const label = (g, side) => g.sides.find((x) => x[0] === side)?.[1] || side;

// Finish the game. winner = side key or null for a draw. Returns scores for the room.
export function finish(s, winner, why) {
  s.phase = 'over';
  s.result = { winner: winner || null, why };
  s.offer = null;
  s.games = (s.games || 0) + 1;
  s.wins = s.wins || {};
  if (winner) {
    const pid = s.seats[winner];
    s.wins[pid] = (s.wins[pid] || 0) + 1;
    return pid === 'cpu' ? {} : { [pid]: 3 };
  }
  const sc = {};
  for (const pid of Object.values(s.seats)) { if (pid !== 'cpu') sc[pid] = 1; s.wins[pid] = (s.wins[pid] || 0) + 0.5; }
  return sc;
}

// Handles everything that isn't a board move. Returns a reduce() result, or undefined if not handled.
export function duelReduce(ctx, g, s, from, a) {
  s.seats = s.seats || {};
  const me = sideOf(s, from);
  if (s.phase === 'seat') {
    if (a.type === 'sit' && g.sides.some((x) => x[0] === a.side) && !s.seats[a.side]) {
      for (const k of Object.keys(s.seats)) if (s.seats[k] === from) delete s.seats[k];
      s.seats[a.side] = from;
      return { state: s };
    }
    if (a.type === 'stand' && me) { delete s.seats[me]; return { state: s }; }
    if (a.type === 'pickrandom' && ctx.isControl(from)) {
      const free = shuffle(ctx.players.map((p) => p.id).filter((id) => !Object.values(s.seats).includes(id)));
      for (const [k] of g.sides) if (!s.seats[k] && free.length) s.seats[k] = free.pop();
      return { state: s };
    }
    if (a.type === 'go' && ctx.isControl(from) && g.sides.every((x) => s.seats[x[0]])) return { state: begin(s, g, ctx.now) };
    return null;
  }
  if (s.phase === 'play') {
    if (a.type === 'resign' && me) return { state: s, scores: finish(s, other(g, me), `${label(g, me)} resigned`) };
    if (a.type === 'offer' && me && !s.offer) { s.offer = me; return { state: s }; }
    if (a.type === 'accept' && me && s.offer && s.offer !== me) return { state: s, scores: finish(s, null, 'Draw agreed') };
    if (a.type === 'decline' && me && s.offer && s.offer !== me) { s.offer = null; return { state: s }; }
    if (a.type === 'stop' && ctx.isControl(from)) return { state: s, scores: finish(s, null, 'Game stopped') };
  }
  if (s.phase === 'over') {
    if (a.type === 'rematch' && (me || ctx.isControl(from))) {
      const [x, y] = g.sides.map((q) => q[0]);
      s.seats = { [x]: s.seats[y], [y]: s.seats[x] }; // swap colors
      return { state: begin(s, g, ctx.now) };
    }
    if (a.type === 'reseat' && ctx.isControl(from)) return { state: { phase: 'seat', seats: s.bot ? botSeats(g) : {}, bot: s.bot, wins: s.wins, games: s.games } };
  }
  if (['sit', 'stand', 'pickrandom', 'go', 'resign', 'offer', 'accept', 'decline', 'stop', 'rematch', 'reseat'].includes(a.type)) return null;
  return undefined;
}

// Screen for picking who plays.
export function seatView(v, g) {
  const { s, me, control } = v;
  const player = (id) => seatPlayer(v, id);
  const mine = sideOf(s, me);
  const rows = g.sides.map(([k, name]) => {
    const pid = s.seats[k];
    return `<div class="duel-seat"><span class="duel-chip ${g.id}-${k}"></span><b>${esc(name)}</b>
      ${pid ? who(player(pid)) + (pid === me ? ` <button class="small ghost" ${act('stand')}>Get up</button>` : '') : me ? `<button class="small primary" ${act('sit', { side: k })}>Play ${esc(name)}</button>` : '<span class="muted">open seat</span>'}</div>`;
  }).join('');
  const full = g.sides.every((x) => s.seats[x[0]]);
  return `<h2 class="center">${g.emoji} ${esc(g.name)}</h2><p class="center muted">${s.bot ? 'One player against the computer. Everyone else gets to watch.' : '2 players. Everyone else gets to watch.'}</p>
    ${!s.bot && v.allPlayers.length < 2 ? '<p class="warn">Waiting for a second player. Or go back to the game menu and pick a 🤖 computer opponent.</p>' : ''}
    <div class="card">${rows}</div>
    ${!mine && me && full ? '<p class="center muted">Both seats are taken. You\'re watching this one.</p>' : ''}
    ${control ? `<div class="row">${full ? '' : `<button class="ghost" ${act('pickrandom')}>🎲 Pick players for me</button>`}<button class="primary" ${act('go')} ${full ? '' : 'disabled'}>Start the game</button></div>` : full ? '<p class="center muted">Waiting for the start…</p>' : ''}
    ${g.howTo ? `<details class="rules"><summary>📖 How to play</summary>${g.howTo()}</details>` : ''}`;
}

// Line above the board: who is playing whom and whose turn it is.
export function duelHeader(v, g, extra = '') {
  const { s, me } = v;
  const player = (id) => seatPlayer(v, id);
  const mine = sideOf(s, me);
  const tag = (k) => `<span class="duel-chip ${g.id}-${k}"></span>${who(player(s.seats[k]))}${s.wins?.[s.seats[k]] ? ` <small class="muted">(${s.wins[s.seats[k]]})</small>` : ''}`;
  let msg;
  if (s.phase === 'over') {
    const w = s.result?.winner;
    msg = w ? `<div class="result good">🏆 ${who(player(s.seats[w]))} wins! <small>${esc(s.result.why || '')}</small></div>` : `<div class="result">🤝 ${esc(s.result?.why || 'Draw')}</div>`;
  } else {
    const thinking = s.seats[s.turn] === 'cpu' ? ' 🤔' : '';
    msg = `<p class="center turnmsg ${s.turn === mine ? 'mine' : ''}">${s.turn === mine ? 'Your move' : `${who(player(s.seats[s.turn]))}'s move${thinking}`} (${esc(label(g, s.turn))})${extra}</p>` + (s.note ? `<p class="center muted small">${esc(s.note)}</p>` : '');
  }
  return `<div class="duel-vs">${tag(g.sides[0][0])}<span class="muted">vs</span>${tag(g.sides[1][0])}</div>${msg}`;
}

// Buttons under the board.
export function duelFooter(v, g) {
  const { s, me, control } = v;
  const mine = sideOf(s, me);
  if (s.phase === 'over') {
    return `<div class="row">${mine || control ? `<button class="primary" ${act('rematch')}>Rematch (swap colors)</button>` : ''}
      ${control ? `<button class="ghost" ${act('reseat')}>New players</button><button class="ghost" ${act('core:end')}>Game menu</button>` : ''}</div>`;
  }
  let out = '';
  if (s.offer && mine && s.offer !== mine) out += `<div class="card center"><p>${esc(label(g, s.offer))} offers a draw.</p><div class="row"><button class="primary" ${act('accept')}>Accept draw</button><button class="ghost" ${act('decline')}>No thanks</button></div></div>`;
  else if (s.offer) out += `<p class="center muted">${esc(label(g, s.offer))} offered a draw…</p>`;
  if (mine) out += `<div class="row">${s.offer ? '' : `<button class="small ghost" ${act('offer')}>🤝 Offer a draw</button>`}<button class="small ghost" data-confirm="Tap again to resign" ${act('resign')}>🏳 Resign</button></div>`;
  else if (control) out += `<button class="small ghost" ${act('stop')}>Stop this game</button>`;
  return out;
}

// Draw an 8x8 board. cell(i) -> {cls, html}. flip puts row 7 at the top.
export function board(cells, { flip, tap }) {
  let h = '';
  for (let rr = 0; rr < 8; rr++) for (let cc = 0; cc < 8; cc++) {
    const r = flip ? 7 - rr : rr, c = flip ? 7 - cc : cc, i = r * 8 + c;
    const x = cells(i, r, c);
    h += `<button class="sq ${(r + c) % 2 ? 'dk' : 'lt'} ${x.cls || ''}" ${tap ? `data-g="sq" data-i="${i}"` : 'tabindex="-1"'}>${x.html || ''}</button>`;
  }
  return `<div class="bd8">${h}</div>`;
}
