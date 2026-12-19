import { esc, act } from '../util.js';
import { duelInit, duelReduce, duelTick, OPPONENT, seatView, duelHeader, duelFooter, board, sideOf, finish, other } from './duel.js';

// Chess with full rules: castling, en passant, promotion (you pick the piece), check, checkmate,
// stalemate, 50-move rule and "not enough pieces to win" draws. Draws can also be agreed.
// The board is a 64-character string, index = row*8 + col, row 0 = Black's back rank (rank 8).
// Uppercase = White, lowercase = Black, '.' = empty.

const START = 'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR';
const isW = (p) => p >= 'A' && p <= 'Z';
const sideOfPiece = (p) => (p === '.' ? null : isW(p) ? 'w' : 'b');
const rc = (i) => [i >> 3, i & 7];
const on = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const KG = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]], ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const FILES = 'abcdefgh';
const sqName = (i) => FILES[i & 7] + (8 - (i >> 3));

// Is square i attacked by side `by`?
function attacked(b, i, by) {
  const [r, c] = rc(i);
  const mine = (p, t) => p !== '.' && sideOfPiece(p) === by && p.toLowerCase() === t;
  const pr = by === 'w' ? r + 1 : r - 1; // a white pawn attacks upward (toward row 0)
  for (const dc of [-1, 1]) if (on(pr, c + dc) && mine(b[pr * 8 + c + dc], 'p')) return true;
  for (const [dr, dc] of KN) if (on(r + dr, c + dc) && mine(b[(r + dr) * 8 + c + dc], 'n')) return true;
  for (const [dr, dc] of KG) if (on(r + dr, c + dc) && mine(b[(r + dr) * 8 + c + dc], 'k')) return true;
  for (const [dirs, kinds] of [[DIAG, 'bq'], [ORTH, 'rq']]) {
    for (const [dr, dc] of dirs) {
      let y = r + dr, x = c + dc;
      while (on(y, x)) {
        const p = b[y * 8 + x];
        if (p !== '.') { if (sideOfPiece(p) === by && kinds.includes(p.toLowerCase())) return true; break; }
        y += dr; x += dc;
      }
    }
  }
  return false;
}
const kingAt = (b, side) => b.indexOf(side === 'w' ? 'K' : 'k');
export const inCheck = (st, side) => attacked(st.board, kingAt(st.board, side), side === 'w' ? 'b' : 'w');

function pseudo(st, side) {
  const b = st.board, out = [], foe = side === 'w' ? 'b' : 'w';
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (p === '.' || sideOfPiece(p) !== side) continue;
    const [r, c] = rc(i), t = p.toLowerCase();
    const add = (j, extra) => out.push({ f: i, t: j, ...extra });
    if (t === 'p') {
      const d = side === 'w' ? -1 : 1, home = side === 'w' ? 6 : 1, last = side === 'w' ? 0 : 7;
      const pro = (j, x = {}) => (rc(j)[0] === last ? ['q', 'r', 'b', 'n'].forEach((q) => add(j, { ...x, promo: q })) : add(j, x));
      if (on(r + d, c) && b[(r + d) * 8 + c] === '.') {
        pro((r + d) * 8 + c);
        if (r === home && b[(r + 2 * d) * 8 + c] === '.') add((r + 2 * d) * 8 + c, { dbl: 1 });
      }
      for (const dc of [-1, 1]) {
        if (!on(r + d, c + dc)) continue;
        const j = (r + d) * 8 + c + dc;
        if (b[j] !== '.' && sideOfPiece(b[j]) === foe) pro(j);
        else if (j === st.ep) add(j, { ep: 1 });
      }
    } else if (t === 'n' || t === 'k') {
      for (const [dr, dc] of t === 'n' ? KN : KG) {
        if (!on(r + dr, c + dc)) continue;
        const j = (r + dr) * 8 + c + dc;
        if (b[j] === '.' || sideOfPiece(b[j]) === foe) add(j);
      }
      if (t === 'k') {
        const row = side === 'w' ? 7 : 0, K = side === 'w' ? 'K' : 'k', Q = side === 'w' ? 'Q' : 'q';
        if (i === row * 8 + 4 && !attacked(b, i, foe)) {
          if (st.castle.includes(K) && b[row * 8 + 5] === '.' && b[row * 8 + 6] === '.' && !attacked(b, row * 8 + 5, foe)) add(row * 8 + 6, { castle: 'k' });
          if (st.castle.includes(Q) && b[row * 8 + 3] === '.' && b[row * 8 + 2] === '.' && b[row * 8 + 1] === '.' && !attacked(b, row * 8 + 3, foe)) add(row * 8 + 2, { castle: 'q' });
        }
      }
    } else {
      const dirs = t === 'b' ? DIAG : t === 'r' ? ORTH : [...DIAG, ...ORTH];
      for (const [dr, dc] of dirs) {
        let y = r + dr, x = c + dc;
        while (on(y, x)) {
          const j = y * 8 + x;
          if (b[j] === '.') add(j);
          else { if (sideOfPiece(b[j]) === foe) add(j); break; }
          y += dr; x += dc;
        }
      }
    }
  }
  return out;
}

export function apply(st, m) {
  const b = st.board.split('');
  const p = b[m.f], side = sideOfPiece(p), cap = b[m.t] !== '.' || m.ep;
  b[m.t] = m.promo ? (side === 'w' ? m.promo.toUpperCase() : m.promo) : p;
  b[m.f] = '.';
  if (m.ep) b[m.t + (side === 'w' ? 8 : -8)] = '.';
  if (m.castle) {
    const row = side === 'w' ? 7 : 0;
    if (m.castle === 'k') { b[row * 8 + 5] = b[row * 8 + 7]; b[row * 8 + 7] = '.'; }
    else { b[row * 8 + 3] = b[row * 8]; b[row * 8] = '.'; }
  }
  let castle = st.castle;
  const drop = (chars) => { for (const ch of chars) castle = castle.replace(ch, ''); };
  if (p === 'K') drop('KQ'); if (p === 'k') drop('kq');
  for (const sq of [m.f, m.t]) { if (sq === 63) drop('K'); if (sq === 56) drop('Q'); if (sq === 7) drop('k'); if (sq === 0) drop('q'); }
  return {
    board: b.join(''), castle: castle || '-',
    ep: m.dbl ? (m.f + m.t) / 2 : -1,
    half: p.toLowerCase() === 'p' || cap ? 0 : (st.half || 0) + 1,
  };
}

export function legal(st, side) {
  return pseudo(st, side).filter((m) => !inCheck({ ...st, ...apply(st, m) }, side));
}

function notEnough(b) {
  const pcs = b.replace(/[.kK]/g, '');
  return pcs === '' || (pcs.length === 1 && /[nNbB]/.test(pcs));
}

const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const piece = (p) => `<span class="cz ${isW(p) ? 'cw' : 'cb'}">${GLYPH[p.toLowerCase()]}\uFE0E</span>`;

let sel = null, promo = null; // this device's tap state

const G = {
  id: 'chess',
  name: 'Chess',
  emoji: '♟️',
  blurb: 'The classic. Play another person or the computer (easy, medium or hard) while everyone else watches on the TV.',
  minPlayers: 1,
  setup: [OPPONENT],
  sides: [['w', 'White'], ['b', 'Black']],
  fresh: () => ({ board: START, castle: 'KQkq', ep: -1, half: 0, moves: [] }),
  howTo: () => `<div class="sh-how">
    <p><b>👆 To move:</b> tap one of your pieces (its moves light up), then tap where it goes. Tap it again to cancel.</p>
    <p><b>🎯 Goal:</b> checkmate: trap the other king so it can't escape being captured.</p>
    <p><b>♚ Special moves</b> all work: castling (move the king two squares), en passant, and promotion (you choose the new piece).</p>
    <p><b>🤝 Draws:</b> stalemate, the 50-move rule, not enough pieces left to checkmate, or just agree to one.</p>
    <p class="muted small">White moves first. After a game, "Rematch" swaps colors.</p></div>`,
  init(ctx, st) { return duelInit(ctx, G, st); },
  tick(ctx, s) { return duelTick(ctx, G, s); },
  botMove: (s, side, level) => botMove(s, side, level),
  reduce(ctx, s, from, a) {
    const r = duelReduce(ctx, G, s, from, a);
    if (r !== undefined) return r;
    if (a.type !== 'move' || s.phase !== 'play' || sideOf(s, from) !== s.turn) return null;
    const m = legal(s, s.turn).find((x) => x.f === +a.f && x.t === +a.t && (!x.promo || x.promo === a.promo));
    if (!m) return null;
    const mover = s.turn, cap = s.board[m.t] !== '.' || m.ep;
    Object.assign(s, apply(s, m));
    s.turn = other(G, mover);
    s.last = [m.f, m.t];
    const check = inCheck(s, s.turn);
    const name = m.castle ? (m.castle === 'k' ? 'O-O' : 'O-O-O') : `${sqName(m.f)}${cap ? '×' : '–'}${sqName(m.t)}${m.promo ? '=' + m.promo.toUpperCase() : ''}`;
    s.moves = [...(s.moves || []), name + (check ? '+' : '')].slice(-200);
    s.offer = null;
    s.note = null;
    s.at = ctx.now;
    if (!legal(s, s.turn).length) return { state: s, scores: check ? finish(s, mover, 'Checkmate!') : finish(s, null, 'Stalemate: no legal moves, so it\'s a draw') };
    if (s.half >= 100) return { state: s, scores: finish(s, null, 'Draw by the 50-move rule') };
    if (notEnough(s.board)) return { state: s, scores: finish(s, null, 'Draw: not enough pieces left to checkmate') };
    return { state: s };
  },
  local(d, { send, s, me }) {
    if (d.g === 'promo' && promo) { send({ type: 'move', f: promo.f, t: promo.t, promo: d.p }); promo = sel = null; return; }
    if (d.g === 'unpromo') { promo = null; return; }
    if (d.g !== 'sq' || s.phase !== 'play' || sideOf(s, me) !== s.turn) return;
    const i = +d.i, moves = legal(s, s.turn);
    if (sel !== null) {
      const hits = moves.filter((m) => m.f === sel && m.t === i);
      if (hits.length) {
        if (hits[0].promo) promo = { f: sel, t: i };
        else { send({ type: 'move', f: sel, t: i }); sel = null; }
        return;
      }
    }
    sel = sel !== i && moves.some((m) => m.f === i) ? i : null;
  },
  view(v) {
    const { s, me } = v;
    if (s.phase === 'seat') return seatView(v, G);
    const mine = sideOf(s, me), myTurn = s.phase === 'play' && mine === s.turn;
    const moves = myTurn ? legal(s, s.turn) : [];
    if (!myTurn) { sel = null; promo = null; }
    if (sel !== null && !moves.some((m) => m.f === sel)) sel = null;
    const targets = new Set(moves.filter((m) => m.f === sel).map((m) => m.t));
    const chk = s.phase === 'play' && inCheck(s, s.turn) ? kingAt(s.board, s.turn) : -1;
    const grid = board((i) => ({
      cls: [i === sel && 'sel', targets.has(i) && (s.board[i] !== '.' ? 'cap' : 'dot'), s.last?.includes(i) && 'last', i === chk && 'check'].filter(Boolean).join(' '),
      html: s.board[i] !== '.' ? piece(s.board[i]) : '',
    }), { flip: mine === 'b', tap: myTurn });
    const picker = promo ? `<div class="card center"><p>Promote your pawn to:</p><div class="row">${['q', 'r', 'b', 'n'].map((q) => `<button class="big" data-g="promo" data-p="${q}">${piece(mine === 'w' ? q.toUpperCase() : q)}</button>`).join('')}</div><button class="small ghost" data-g="unpromo">Cancel</button></div>` : '';
    const last = (s.moves || []).slice(-6);
    const log = last.length ? `<p class="center muted small">Moves: ${last.map(esc).join(' · ')}</p>` : '';
    return duelHeader(v, G, chk >= 0 && s.phase === 'play' ? ' · <b class="bad">Check!</b>' : '') + picker + `<div class="duel-board ${mine ? '' : 'watch'}">${grid}</div>` + log + duelFooter(v, G) +
      (mine && s.phase === 'play' ? `<details class="rules"><summary>📖 How to play</summary>${G.howTo()}</details>` : '');
  },
};
export default G;
export const _chess = { START, legal, apply, inCheck, attacked };

// ---------- computer opponent ----------
const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
// small positional nudges: knights/bishops like the center, pawns like to advance
const CENTER = [0, 1, 2, 3, 3, 2, 1, 0];
function evalWhite(b) {
  let sc = 0;
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (p === '.') continue;
    const t = p.toLowerCase(), w = isW(p), r = i >> 3, c = i & 7;
    let v = VAL[t];
    if (t === 'n' || t === 'b') v += 4 * (CENTER[r] + CENTER[c]);
    else if (t === 'p') v += 6 * (w ? 6 - r : r - 1) + (c >= 2 && c <= 5 ? 4 * CENTER[r] : 0);
    else if (t === 'q') v += CENTER[r] + CENTER[c];
    else if (t === 'k') v += (w ? r === 7 : r === 0) && (c <= 2 || c >= 6) ? 20 : 0;
    sc += w ? v : -v;
  }
  return sc;
}
const order = (b, ms) => ms.map((m) => ({ m, k: (b[m.t] !== '.' ? 10 * VAL[b[m.t].toLowerCase()] - VAL[b[m.f].toLowerCase()] + 1000 : 0) + (m.promo === 'q' ? 900 : 0) }))
  .sort((x, y) => y.k - x.k).map((x) => x.m);
let nodes = 0;
function search(st, side, depth, alpha, beta, ply) {
  nodes++;
  const ms = legal(st, side);
  if (!ms.length) return inCheck(st, side) ? -100000 + ply : 0;
  const stand = (side === 'w' ? 1 : -1) * evalWhite(st.board);
  if (depth <= 0) {
    // look at captures a little further so the computer doesn't blunder into obvious trades
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    if (depth < -3 || nodes > 60000) return stand;
    for (const m of order(st.board, ms.filter((x) => st.board[x.t] !== '.' || x.promo === 'q'))) {
      const v = -search({ ...st, ...apply(st, m) }, side === 'w' ? 'b' : 'w', depth - 1, -beta, -alpha, ply + 1);
      if (v >= beta) return v;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }
  let best = -Infinity;
  for (const m of order(st.board, ms)) {
    const v = -search({ ...st, ...apply(st, m) }, side === 'w' ? 'b' : 'w', depth - 1, -beta, -alpha, ply + 1);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}
let memo = { k: '', m: null };
// Picks the computer's move. Deeper levels think further ahead, inside a time budget so the host
// device never freezes for long.
export function botMove(st, side, level) {
  const k = st.board + side + st.castle + st.ep + level + (st.moves || []).length;
  if (memo.k === k) return memo.m;
  const noise = level === 'easy' ? 250 : level === 'medium' ? 25 : 4;
  const maxDepth = level === 'hard' ? 3 : level === 'medium' ? 2 : 1;
  const deadline = Date.now() + (level === 'hard' ? 700 : 400);
  let ms = order(st.board, legal(st, side)), m = ms[0];
  const jitter = new Map(ms.map((x) => [x, Math.random() * noise]));
  for (let d = 1; d <= maxDepth; d++) {
    nodes = 0;
    let best = -Infinity, bm = null, done = true;
    const scored = [];
    for (const x of ms) {
      if (d > 1 && Date.now() > deadline) { done = false; break; }
      const v = -search({ ...st, ...apply(st, x) }, side === 'w' ? 'b' : 'w', d - 1, -Infinity, -best + noise, 1) + jitter.get(x);
      scored.push([x, v]);
      if (v > best) { best = v; bm = x; }
    }
    if (bm && (done || best > -50000)) m = bm;
    if (!done) break;
    ms = scored.sort((a, b) => b[1] - a[1]).map((z) => z[0]); // best moves first next time
  }
  memo = { k, m };
  return m;
}
