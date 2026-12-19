import { duelInit, duelReduce, duelTick, OPPONENT, seatView, duelHeader, duelFooter, board, sideOf, finish, other } from './duel.js';

// Checkers (American / English draughts): 8x8, pieces on dark squares, Black moves first.
// Jumps are required, a jump that can continue must continue (multi-jump), kings move one square
// any diagonal direction. Reaching the far row crowns a piece and ends the turn.
// Board: 64-character string. 'b'/'B' = Black man/king (top, moving down), 'r'/'R' = Red (bottom, moving up).

const START = (() => {
  let s = '';
  for (let i = 0; i < 64; i++) {
    const r = i >> 3, c = i & 7, dark = (r + c) % 2 === 1;
    s += dark && r < 3 ? 'b' : dark && r > 4 ? 'r' : '.';
  }
  return s;
})();
const sideOfPiece = (p) => (p === '.' ? null : p.toLowerCase());
const king = (p) => p === 'B' || p === 'R';
const on = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

function dirsFor(p) {
  if (king(p)) return [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  return p === 'b' ? [[1, -1], [1, 1]] : [[-1, -1], [-1, 1]];
}
// Moves for one piece: {f, t, over?}
function pieceMoves(b, i, jumpsOnly) {
  const p = b[i], side = sideOfPiece(p), r = i >> 3, c = i & 7, out = [];
  for (const [dr, dc] of dirsFor(p)) {
    const y = r + dr, x = c + dc;
    if (!on(y, x)) continue;
    const j = y * 8 + x;
    if (b[j] === '.') { if (!jumpsOnly) out.push({ f: i, t: j }); continue; }
    if (sideOfPiece(b[j]) === side) continue;
    const y2 = y + dr, x2 = x + dc;
    if (on(y2, x2) && b[y2 * 8 + x2] === '.') out.push({ f: i, t: y2 * 8 + x2, over: j });
  }
  return out;
}
export function legal(st, side) {
  const b = st.board;
  if (st.chain >= 0) return pieceMoves(b, st.chain, true);
  let all = [];
  for (let i = 0; i < 64; i++) if (sideOfPiece(b[i]) === side) all = all.concat(pieceMoves(b, i, false));
  const jumps = all.filter((m) => m.over !== undefined);
  return jumps.length ? jumps : all;
}

const disc = (p) => `<span class="ck ck-${sideOfPiece(p)}">${king(p) ? '♛\uFE0E' : ''}</span>`;
let sel = null;

const G = {
  id: 'checkers',
  name: 'Checkers',
  emoji: '🔴',
  blurb: 'Classic checkers against another person or the computer: jumps are required, multi-jumps keep going, reach the far side to be crowned king.',
  minPlayers: 1,
  setup: [OPPONENT],
  sides: [['b', 'Black'], ['r', 'Red']],
  fresh: () => ({ board: START, chain: -1, quiet: 0, count: 0 }),
  howTo: () => `<div class="sh-how">
    <p><b>👆 To move:</b> tap one of your pieces (its moves light up), then tap where it goes.</p>
    <p><b>➡ Moving:</b> pieces move one square diagonally forward on the dark squares.</p>
    <p><b>💥 Jumping:</b> jump over an opponent's piece to capture it. If you can jump, you <b>must</b>. If you can keep jumping with the same piece, keep going.</p>
    <p><b>♛ Kings:</b> reach the far row and your piece is crowned. Kings move and jump backward too.</p>
    <p><b>🏆 Win:</b> capture all the other player's pieces, or leave them with no move.</p>
    <p class="muted small">Black moves first. After a game, "Rematch" swaps colors.</p></div>`,
  init(ctx, st) { return duelInit(ctx, G, st); },
  tick(ctx, s) { return duelTick(ctx, G, s); },
  botMove: (s, side, level) => botMove(s, side, level),
  reduce(ctx, s, from, a) {
    const r = duelReduce(ctx, G, s, from, a);
    if (r !== undefined) return r;
    if (a.type !== 'move' || s.phase !== 'play' || sideOf(s, from) !== s.turn) return null;
    const m = legal(s, s.turn).find((x) => x.f === +a.f && x.t === +a.t);
    if (!m) return null;
    const b = s.board.split('');
    let p = b[m.f];
    b[m.f] = '.';
    if (m.over !== undefined) b[m.over] = '.';
    const row = m.t >> 3, crowned = !king(p) && ((p === 'b' && row === 7) || (p === 'r' && row === 0));
    if (crowned) p = p.toUpperCase();
    b[m.t] = p;
    s.board = b.join('');
    s.last = [m.f, m.t];
    s.offer = null;
    s.note = null;
    s.at = ctx.now;
    s.quiet = m.over !== undefined || !king(p) ? 0 : (s.quiet || 0) + 1;
    const mover = s.turn;
    // Keep jumping with the same piece?
    if (m.over !== undefined && !crowned && pieceMoves(s.board, m.t, true).length) { s.chain = m.t; return { state: s }; }
    s.chain = -1;
    s.turn = other(G, mover);
    s.count = (s.count || 0) + 1;
    if (!legal(s, s.turn).length) {
      const gone = !s.board.toLowerCase().includes(s.turn);
      return { state: s, scores: finish(s, mover, gone ? 'All pieces captured!' : 'No moves left!') };
    }
    if (s.quiet >= 80) return { state: s, scores: finish(s, null, 'Draw: 40 moves each with only kings moving and no captures') };
    return { state: s };
  },
  local(d, { send, s, me }) {
    if (d.g !== 'sq' || s.phase !== 'play' || sideOf(s, me) !== s.turn) return;
    const i = +d.i, moves = legal(s, s.turn);
    if (s.chain >= 0) sel = s.chain;
    if (sel !== null && moves.some((m) => m.f === sel && m.t === i)) { send({ type: 'move', f: sel, t: i }); sel = null; return; }
    if (s.chain >= 0) return;
    sel = sel !== i && moves.some((m) => m.f === i) ? i : null;
  },
  view(v) {
    const { s, me } = v;
    if (s.phase === 'seat') return seatView(v, G);
    const mine = sideOf(s, me), myTurn = s.phase === 'play' && mine === s.turn;
    const moves = myTurn ? legal(s, s.turn) : [];
    if (!myTurn) sel = null;
    if (myTurn && s.chain >= 0) sel = s.chain;
    if (sel !== null && !moves.some((m) => m.f === sel)) sel = null;
    const targets = new Set(moves.filter((m) => m.f === sel).map((m) => m.t));
    const movable = new Set(sel === null ? moves.map((m) => m.f) : []);
    const mustJump = moves.length && moves[0].over !== undefined;
    const count = (x) => [...s.board].filter((p) => sideOfPiece(p) === x).length;
    const grid = board((i) => ({
      cls: [i === sel && 'sel', targets.has(i) && 'dot', movable.has(i) && 'can', s.last?.includes(i) && 'last'].filter(Boolean).join(' '),
      html: s.board[i] !== '.' ? disc(s.board[i]) : '',
    }), { flip: mine === 'b', tap: myTurn });
    const extra = myTurn && s.chain >= 0 ? ' · <b>keep jumping!</b>' : myTurn && mustJump ? ' · <b>you must jump</b>' : '';
    return duelHeader(v, G, extra) + `<div class="duel-board ${mine ? '' : 'watch'}">${grid}</div>` +
      `<p class="center muted small">Pieces left: ⚫ ${count('b')} · 🔴 ${count('r')}</p>` + duelFooter(v, G) +
      (mine && s.phase === 'play' ? `<details class="rules"><summary>📖 How to play</summary>${G.howTo()}</details>` : '');
  },
};
export default G;
export const _checkers = { START, legal };

// ---------- computer opponent ----------
// Plays a move (one jump at a time, so a multi-jump is several steps) on a copy of the state.
function step(st, m) {
  const b = st.board.split('');
  let p = b[m.f];
  b[m.f] = '.';
  if (m.over !== undefined) b[m.over] = '.';
  const row = m.t >> 3, crowned = !king(p) && ((p === 'b' && row === 7) || (p === 'r' && row === 0));
  if (crowned) p = p.toUpperCase();
  b[m.t] = p;
  const board = b.join('');
  const more = m.over !== undefined && !crowned && pieceMoves(board, m.t, true).length;
  return { st: { board, chain: more ? m.t : -1 }, same: !!more };
}
function evalFor(b, side) {
  let sc = 0;
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (p === '.') continue;
    const r = i >> 3, c = i & 7;
    let v = king(p) ? 160 : 100;
    if (!king(p)) v += 3 * (p === 'b' ? r : 7 - r); // men like to advance
    if (c === 0 || c === 7) v += 4; // edges are safe
    if ((p === 'b' && r === 0) || (p === 'r' && r === 7)) v += 6; // guarding the back row
    sc += sideOfPiece(p) === side ? v : -v;
  }
  return sc;
}
const foe = (side) => (side === 'b' ? 'r' : 'b');
let cnodes = 0;
function csearch(st, side, depth, alpha, beta) {
  cnodes++;
  const ms = legal(st, side);
  if (!ms.length) return -10000 - depth;
  if (depth <= 0 && st.chain < 0 && !(ms[0].over !== undefined) || cnodes > 150000) return evalFor(st.board, side);
  let best = -Infinity;
  for (const m of ms) {
    const { st: n, same } = step(st, m);
    const v = same ? csearch(n, side, depth, alpha, beta) : -csearch(n, foe(side), depth - 1, -beta, -alpha);
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
}
let cmemo = { k: '', m: null };
export function botMove(st, side, level) {
  const k = st.board + side + st.chain + level + (st.count || 0);
  if (cmemo.k === k) return cmemo.m;
  const depth = level === 'hard' ? 7 : level === 'medium' ? 4 : 1;
  const noise = level === 'easy' ? 120 : level === 'medium' ? 15 : 2;
  cnodes = 0;
  let best = -Infinity, m = null;
  for (const x of legal(st, side)) {
    const { st: n, same } = step(st, x);
    const v = (same ? csearch(n, side, depth - 1, -Infinity, Infinity) : -csearch(n, foe(side), depth - 1, -Infinity, Infinity)) + Math.random() * noise;
    if (v > best) { best = v; m = x; }
  }
  cmemo = { k, m };
  return m;
}
