import { esc, act, who, shuffle } from '../util.js';

// Mahjong (Hong Kong style, 4 players). Computer players fill any empty seats.
//  - 136 tiles: dots, bamboo and characters 1-9 (4 of each), 4 winds and 3 dragons (4 of each). Optional flowers and seasons (8 more).
//  - Everyone has 13 tiles. On your turn draw 1, then throw 1 away. A winning hand is 14 tiles: 4 sets + 1 pair.
//    A set is a pung (3 the same), a kong (4 the same, you draw an extra tile) or a chow (3 in a row in one suit).
//  - When a tile is thrown away anyone can take it to finish a pung, kong or winning hand; only the next player can take it for a chow.
//    Mahjong (a win) beats a pung or kong, which beats a chow.
//  - Fan (bonus points) for special hands. A hand is worth 1 point plus 1 per fan. Self-drawn: everyone pays it.
//    Won off a thrown tile: the thrower pays (setup option: for everyone, or double while the others pay once).
//  - Players whose phones drop out for a minute get played by the computer until they come back.

const K = (i) => 's' + i;
const T = (id) => (id >= 136 ? 34 + (id - 136) : Math.floor(id / 4)); // tile type: 0-26 suits, 27-30 winds, 31-33 dragons, 34-41 flowers
const SUIT = ['dots', 'bam', 'crak'];
const SUIT_LONG = ['Dots', 'Bamboo', 'Characters'];
const SUIT_COL = ['#1f5fbf', '#1d8a3a', '#c62828'];
const WIND = ['East', 'South', 'West', 'North'];
const WIND_CH = '東南西北';
const DRAGON = ['Red', 'Green', 'White'];
const DRAGON_CH = ['中', '發', '白'];
const DRAGON_COL = ['#c62828', '#1d8a3a', '#1f5fbf'];
const BOT_MS = 1100;    // computer players wait this long so people can follow along
const CLAIM_MS = 15000; // time to decide whether to grab a thrown tile
const NEXT_MS = 45000;  // the next hand starts on its own after this long
const LIMIT = 13;
const BOTS = [{ name: 'Robo Ruth', avatar: '🤖' }, { name: 'Dragon Dan', avatar: '🐲' }, { name: 'Panda Pat', avatar: '🐼' }];

function typeName(t) {
  if (t < 27) return `${(t % 9) + 1} ${SUIT_LONG[Math.floor(t / 9)]}`;
  if (t < 31) return `${WIND[t - 27]} Wind`;
  if (t < 34) return `${DRAGON[t - 31]} Dragon`;
  return t < 38 ? `Flower ${t - 33}` : `Season ${t - 37}`;
}
const tileName = (id) => typeName(T(id));

function counts(ids) {
  const c = new Array(34).fill(0);
  for (const id of ids) { const t = T(id); if (t < 34) c[t]++; }
  return c;
}
const sortTiles = (ids) => [...ids].sort((a, b) => T(a) - T(b) || a - b);
function removeType(h, t, n) {
  const out = [];
  for (let i = h.length - 1; i >= 0 && out.length < n; i--) if (T(h[i]) === t) out.push(h.splice(i, 1)[0]);
  return out;
}

// ---------------- hand maths ----------------
// Every way to split the concealed tiles into `need` sets + 1 pair
function decomps(c, need) {
  const out = [];
  const sets = [];
  (function rec(i, pair) {
    while (i < 34 && !c[i]) i++;
    if (i >= 34) { if (sets.length === need && pair !== null) out.push({ sets: [...sets], pair }); return; }
    if (out.length > 40) return;
    if (pair === null && c[i] >= 2) { c[i] -= 2; rec(i, i); c[i] += 2; }
    if (c[i] >= 3) { c[i] -= 3; sets.push(['pung', i]); rec(i, pair); sets.pop(); c[i] += 3; }
    if (i < 27 && i % 9 <= 6 && c[i + 1] && c[i + 2]) {
      c[i]--; c[i + 1]--; c[i + 2]--; sets.push(['chow', i]); rec(i, pair); sets.pop(); c[i]++; c[i + 1]++; c[i + 2]++;
    }
  })(0, null);
  return out;
}
const ORPHANS = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
const isOrphans = (c, nm) => nm === 0 && ORPHANS.every((t) => c[t] >= 1) && c.reduce((a, b) => a + b, 0) === 14 && c.every((x, t) => !x || ORPHANS.includes(t));
const isSevenPairs = (c, nm) => nm === 0 && c.filter((x) => x === 2).length === 7;
const isComplete = (c, nm) => isOrphans(c, nm) || isSevenPairs(c, nm) || decomps([...c], 4 - nm).length > 0;

// How many tiles away from ready (0 = ready, -1 = complete). Used by the computer players and the hint button.
function stdShanten(c, nm) {
  let best = 8;
  (function rec(i, sets, parts, pair) {
    while (i < 34 && !c[i]) i++;
    if (i >= 34) {
      const s = sets + nm, p = Math.min(parts, 4 - s);
      const v = 8 - 2 * s - p - (pair ? 1 : 0);
      if (v < best) best = v;
      return;
    }
    if (c[i] >= 3) { c[i] -= 3; rec(i, sets + 1, parts, pair); c[i] += 3; }
    if (i < 27 && i % 9 <= 6 && c[i + 1] && c[i + 2]) { c[i]--; c[i + 1]--; c[i + 2]--; rec(i, sets + 1, parts, pair); c[i]++; c[i + 1]++; c[i + 2]++; }
    if (!pair && c[i] >= 2) { c[i] -= 2; rec(i, sets, parts, true); c[i] += 2; }
    if (sets + nm + parts < 4) {
      if (c[i] >= 2) { c[i] -= 2; rec(i, sets, parts + 1, pair); c[i] += 2; }
      if (i < 27 && i % 9 <= 7 && c[i + 1]) { c[i]--; c[i + 1]--; rec(i, sets, parts + 1, pair); c[i]++; c[i + 1]++; }
      if (i < 27 && i % 9 <= 6 && c[i + 2]) { c[i]--; c[i + 2]--; rec(i, sets, parts + 1, pair); c[i]++; c[i + 2]++; }
    }
    const x = c[i]; c[i] = 0; rec(i + 1, sets, parts, pair); c[i] = x;
  })(0, 0, 0, false);
  return best;
}
function shanten(c, nm) {
  let s = stdShanten(c, nm);
  if (nm === 0) {
    const pairs = c.filter((x) => x >= 2).length, kinds = c.filter((x) => x >= 1).length;
    s = Math.min(s, 6 - pairs + Math.max(0, 7 - kinds));
  }
  return s;
}

// Fan for a complete hand. o = { self, seatW, roundW, concealed, kongDraw, lastTile, flowers }
function scoreHand(c, melds, o) {
  const nm = melds.length;
  const extras = (lines) => {
    if (o.self) lines.push(['Self-drawn (from the wall)', 1]);
    if (o.concealed && !o.self) lines.push(['Concealed hand (no grabbed tiles)', 1]);
    if (o.kongDraw) lines.push(['Won on the extra tile after a kong', 1]);
    if (o.lastTile) lines.push(['Won on the very last tile', 1]);
    if (o.flowers) lines.push([`Flowers and seasons (${o.flowers})`, o.flowers]);
  };
  const total = (lines) => Math.min(LIMIT, lines.reduce((a, l) => a + l[1], 0));
  const suitsOf = (types) => {
    const su = new Set(types.filter((t) => t < 27).map((t) => Math.floor(t / 9)));
    const honors = types.some((t) => t >= 27);
    return { su, honors };
  };
  const flushLines = (types, lines) => {
    const { su, honors } = suitsOf(types);
    if (su.size === 0) lines.push(['All honors (winds and dragons)', 10]);
    else if (su.size === 1 && !honors) lines.push(['Full flush (one suit only)', 7]);
    else if (su.size === 1) lines.push(['Half flush (one suit + honors)', 3]);
  };
  let best = null;
  const consider = (lines) => { const f = total(lines); if (!best || f > best.fan) best = { fan: f, lines }; };

  if (isOrphans(c, nm)) consider([['Thirteen orphans', 13]]);
  if (isSevenPairs(c, nm)) {
    const lines = [['Seven pairs', 4]];
    flushLines(c.map((x, t) => (x ? t : -1)).filter((t) => t >= 0), lines);
    extras(lines);
    consider(lines);
  }
  const open = melds.map((m) => [m.k === 'chow' ? 'chow' : 'pung', T(m.t[0])]);
  for (const d of decomps([...c], 4 - nm)) {
    const sets = [...open, ...d.sets];
    const lines = [];
    const pungs = sets.filter((x) => x[0] === 'pung').map((x) => x[1]);
    if (sets.every((x) => x[0] === 'chow')) lines.push(['All chows (runs)', 1]);
    if (pungs.length === 4) lines.push(['All pungs', 3]);
    flushLines([...sets.map((x) => x[1]), d.pair], lines);
    const dp = pungs.filter((t) => t >= 31);
    if (dp.length === 3) lines.push(['Big three dragons', 8]);
    else if (dp.length === 2 && d.pair >= 31) lines.push(['Little three dragons', 5]);
    else for (const t of dp) lines.push([`Pung of ${DRAGON[t - 31]} Dragons`, 1]);
    const wp = pungs.filter((t) => t >= 27 && t <= 30);
    if (wp.length === 4) lines.push(['Big four winds', 13]);
    else if (wp.length === 3 && d.pair >= 27 && d.pair <= 30) lines.push(['Little four winds', 6]);
    else {
      if (wp.includes(27 + o.seatW)) lines.push([`Pung of your seat wind (${WIND[o.seatW]})`, 1]);
      if (wp.includes(27 + o.roundW)) lines.push([`Pung of the round wind (${WIND[o.roundW]})`, 1]);
    }
    extras(lines);
    consider(lines);
  }
  if (best && !best.lines.length) best.lines = [['Chicken hand (no bonuses)', 0]];
  return best;
}

// ---------------- state helpers ----------------
function norm(s) {
  for (const key of ['h', 'm', 'r', 'f', 'pts', 'elig', 'claims', 'bots']) s[key] = s[key] || {};
  for (let i = 0; i < 4; i++) {
    const k = K(i);
    s.h[k] = s.h[k] || []; s.m[k] = s.m[k] || []; s.r[k] = s.r[k] || []; s.f[k] = s.f[k] || []; s.pts[k] = s.pts[k] || 0;
    for (const m of s.m[k]) m.t = m.t || [];
  }
  s.seats = s.seats || []; s.wall = s.wall || []; s.log = s.log || [];
  if (s.drawn === undefined || s.drawn === null) s.drawn = -1;
  return s;
}
const say = (s, t) => { s.log.push(t); if (s.log.length > 10) s.log.shift(); };
const isBot = (s, i) => !!s.bots[s.seats[i]];
const autoSeat = (ctx, s, i) => isBot(s, i) || !ctx.isOnline(s.seats[i]); // played by the computer right now
function seatName(ctx, s, i) {
  const pid = s.seats[i];
  if (s.bots[pid]) return s.bots[pid].name;
  return (ctx.allPlayers || ctx.players || []).find((p) => p.id === pid)?.name || 'Someone';
}
const seatWind = (s, i) => (i - s.dealer + 4) % 4;

function evalWin(s, i, tiles, self) {
  const melds = s.m[K(i)];
  return scoreHand(counts(tiles), melds, {
    self, seatW: seatWind(s, i), roundW: s.round, concealed: melds.every((m) => m.hid),
    kongDraw: self && !!s.kongDraw, lastTile: s.wall.length === 0, flowers: s.f[K(i)].length,
  });
}

// ---------------- computer player brains ----------------
function bestDiscard(h, nm) {
  const c = counts(h);
  const types = [...new Set(h.map(T).filter((t) => t < 34))];
  if (!types.length) return h[0];
  let low = 99, cands = [];
  for (const t of types) {
    c[t]--; const sh = shanten(c, nm); c[t]++;
    if (sh < low) { low = sh; cands = [t]; } else if (sh === low) cands.push(t);
  }
  let pickT = cands[0];
  if (cands.length > 1) {
    let bestScore = -1;
    for (const t of cands) {
      c[t]--;
      let u = 0;
      for (let x = 0; x < 34; x++) {
        if (c[x] >= 4) continue;
        c[x]++; if (shanten(c, nm) < low) u += 4 - c[x] + 1; c[x]--;
      }
      c[t]++;
      // throw lonely honors first, then edge tiles (1s and 9s), when the choice is otherwise even
      const score = u * 10 + (t >= 27 ? (c[t] === 1 ? 3 : 0) : (t % 9 === 0 || t % 9 === 8) ? 1 : 0);
      if (score > bestScore) { bestScore = score; pickT = t; }
    }
  }
  return h.find((id) => T(id) === pickT);
}

function botClaim(s, j, opts, id) {
  if (opts.win) return { k: 'win' };
  const h = s.h[K(j)], nm = s.m[K(j)].length, c = counts(h), tt = T(id);
  const now = shanten(c, nm);
  const after = (remove) => {
    const c2 = [...c]; for (const r of remove) c2[r]--;
    let b = 99;
    for (let x = 0; x < 34; x++) if (c2[x] > 0) { c2[x]--; b = Math.min(b, shanten(c2, nm + 1)); c2[x]++; }
    return b;
  };
  if (opts.kong) { const c2 = [...c]; c2[tt] -= 3; if (stdShanten(c2, nm + 1) <= now) return { k: 'kong' }; }
  if (opts.pung) {
    const a = after([tt, tt]);
    const valuable = tt >= 31 || tt === 27 + seatWind(s, j) || tt === 27 + s.round;
    if (a < now || (valuable && a <= now)) return { k: 'pung' };
  }
  if (opts.chow) {
    let bestA = now, low = null;
    for (const lo of opts.chow) {
      const rem = [lo, lo + 1, lo + 2]; rem.splice(rem.indexOf(tt), 1);
      const a = after(rem);
      if (a < bestA) { bestA = a; low = lo; }
    }
    if (low !== null) return { k: 'chow', a: low };
  }
  return { k: 'pass' };
}

function botTurn(ctx, s, i) {
  const h = s.h[K(i)], ms = s.m[K(i)];
  const w = s.drawn >= 0 && evalWin(s, i, h, true);
  if (w && w.fan >= s.minFan) return winHand(ctx, s, i, true);
  if (s.wall.length) {
    for (const m of ms) if (m.k === 'pung' && h.some((id) => T(id) === T(m.t[0]))) return doKong(ctx, s, i, T(m.t[0]));
    const c = counts(h);
    for (let t = 0; t < 34; t++) {
      if (c[t] !== 4) continue;
      const d = bestDiscard(h, ms.length); c[T(d)]--; const sNow = shanten(c, ms.length); c[T(d)]++;
      const c2 = [...c]; c2[t] = 0;
      if (stdShanten(c2, ms.length + 1) <= sNow) return doKong(ctx, s, i, t);
    }
  }
  doDiscard(ctx, s, i, bestDiscard(h, ms.length));
}

// ---------------- game flow (run by the host) ----------------
function drawTile(ctx, s, i, fromBack) {
  for (;;) {
    if (!s.wall.length) { exhausted(ctx, s); return false; }
    const id = fromBack ? s.wall.shift() : s.wall.pop();
    if (id >= 136) { s.f[K(i)].push(id); say(s, `🌸 ${seatName(ctx, s, i)} drew ${tileName(id)} and took a spare tile.`); fromBack = true; continue; }
    s.h[K(i)].push(id); s.drawn = id;
    return true;
  }
}

function startHand(ctx, s) {
  if (s.hand >= s.hands) { s.phase = 'over'; return; }
  s.hand++;
  s.dealer = (s.hand - 1) % 4;
  s.round = Math.floor((s.hand - 1) / 4) % 4;
  const n = s.flowers ? 144 : 136;
  s.wall = shuffle([...Array(n).keys()]);
  s.h = {}; s.m = {}; s.r = {}; s.f = {}; s.elig = {}; s.claims = {};
  norm(s);
  for (let k = 0; k < 13; k++) for (let j = 0; j < 4; j++) s.h[K((s.dealer + j) % 4)].push(s.wall.pop());
  for (let j = 0; j < 4; j++) {
    const h = s.h[K(j)];
    for (let x = h.length - 1; x >= 0; x--) if (h[x] >= 136) { s.f[K(j)].push(h.splice(x, 1)[0]); drawTile(ctx, s, j, true); }
  }
  s.last = null; s.result = null; s.kongDraw = false; s.lastHand = false;
  s.log = [];
  say(s, `Hand ${s.hand}: ${seatName(ctx, s, s.dealer)} is the dealer (East) and goes first.`);
  s.turn = s.dealer; s.phase = 'discard'; s.stepAt = ctx.now; s.step = (s.step || 0) + 1;
  drawTile(ctx, s, s.dealer, false);
}

function nextTurn(ctx, s, j) {
  s.turn = j; s.phase = 'discard'; s.stepAt = ctx.now; s.elig = {}; s.claims = {}; s.step++;
  drawTile(ctx, s, j, false);
}

function claimOptions(s, j, id, d) {
  const h = s.h[K(j)], tt = T(id), c = counts(h), o = {};
  const w = evalWin(s, j, [...h, id], false);
  if (w && w.fan >= s.minFan) o.win = true;
  if (c[tt] >= 2) o.pung = true;
  if (c[tt] >= 3 && s.wall.length) o.kong = true;
  if (j === (d + 1) % 4 && tt < 27) {
    const ch = [];
    for (const lo of [tt - 2, tt - 1, tt]) {
      if (lo < 0 || Math.floor(lo / 9) !== Math.floor(tt / 9) || lo % 9 > 6) continue;
      if ([lo, lo + 1, lo + 2].every((x) => x === tt || c[x] >= 1)) ch.push(lo);
    }
    if (ch.length) o.chow = ch;
  }
  return Object.keys(o).length ? o : null;
}

function doDiscard(ctx, s, i, id) {
  const h = s.h[K(i)], at = h.indexOf(id);
  if (at < 0) return false;
  h.splice(at, 1);
  s.r[K(i)].push(id);
  s.last = { t: id, seat: i };
  s.drawn = -1; s.kongDraw = false; s.step++;
  say(s, `${seatName(ctx, s, i)} threw away the ${tileName(id)}.`);
  s.elig = {}; s.claims = {};
  for (let x = 1; x < 4; x++) {
    const j = (i + x) % 4, o = claimOptions(s, j, id, i);
    if (o) s.elig[K(j)] = o;
  }
  if (!Object.keys(s.elig).length) { nextTurn(ctx, s, (i + 1) % 4); return true; }
  s.phase = 'claim'; s.stepAt = ctx.now;
  for (const k of Object.keys(s.elig)) { const j = +k.slice(1); if (autoSeat(ctx, s, j)) s.claims[k] = botClaim(s, j, s.elig[k], id); }
  return true;
}

function doKong(ctx, s, i, t) {
  const h = s.h[K(i)], ms = s.m[K(i)];
  if (!s.wall.length) return false;
  const pm = ms.find((m) => m.k === 'pung' && T(m.t[0]) === t);
  if (pm && h.some((id) => T(id) === t)) {
    pm.k = 'kong'; pm.t.push(removeType(h, t, 1)[0]);
    say(s, `${seatName(ctx, s, i)} added a 4th ${typeName(t)} to make a kong.`);
  } else if (h.filter((id) => T(id) === t).length === 4) {
    ms.push({ k: 'kong', t: removeType(h, t, 4), hid: true });
    say(s, `${seatName(ctx, s, i)} declared a hidden kong of ${typeName(t)}.`);
  } else return false;
  s.step++; s.stepAt = ctx.now;
  if (drawTile(ctx, s, i, true)) s.kongDraw = true;
  return true;
}

function resolveClaims(ctx, s) {
  const d = s.last.seat, id = s.last.t, tt = T(id);
  const order = [1, 2, 3].map((x) => (d + x) % 4);
  const c = (j) => s.claims[K(j)] || { k: 'pass' };
  const w = order.find((j) => c(j).k === 'win');
  if (w !== undefined) return winHand(ctx, s, w, false, d);
  const takeFromRiver = () => { const r = s.r[K(d)]; const at = r.lastIndexOf(id); if (at >= 0) r.splice(at, 1); };
  const p = order.find((j) => c(j).k === 'pung' || c(j).k === 'kong');
  if (p !== undefined) {
    const kong = c(p).k === 'kong';
    takeFromRiver();
    const tiles = removeType(s.h[K(p)], tt, kong ? 3 : 2);
    s.m[K(p)].push({ k: kong ? 'kong' : 'pung', t: [...tiles, id], from: d });
    say(s, `${seatName(ctx, s, p)} grabbed it for a ${kong ? 'kong' : 'pung'}!`);
    s.turn = p; s.phase = 'discard'; s.stepAt = ctx.now; s.elig = {}; s.claims = {}; s.drawn = -1; s.step++;
    if (kong && drawTile(ctx, s, p, true)) s.kongDraw = true;
    return;
  }
  const ch = order.find((j) => c(j).k === 'chow');
  if (ch !== undefined) {
    const lo = c(ch).a;
    takeFromRiver();
    const tiles = [id];
    for (const x of [lo, lo + 1, lo + 2]) if (x !== tt) tiles.push(...removeType(s.h[K(ch)], x, 1));
    s.m[K(ch)].push({ k: 'chow', t: sortTiles(tiles), from: d });
    say(s, `${seatName(ctx, s, ch)} grabbed it for a chow (${lo % 9 + 1}-${lo % 9 + 2}-${lo % 9 + 3}).`);
    s.turn = ch; s.phase = 'discard'; s.stepAt = ctx.now; s.elig = {}; s.claims = {}; s.drawn = -1; s.step++;
    return;
  }
  nextTurn(ctx, s, (d + 1) % 4);
}

function winHand(ctx, s, i, self, from) {
  const h = s.h[K(i)];
  if (!self) { const r = s.r[K(from)]; const at = r.lastIndexOf(s.last.t); if (at >= 0) r.splice(at, 1); h.push(s.last.t); }
  const w = evalWin(s, i, h, self);
  const value = 1 + w.fan;
  const pay = { [K(0)]: 0, [K(1)]: 0, [K(2)]: 0, [K(3)]: 0 };
  if (self) for (let j = 0; j < 4; j++) { if (j !== i) { pay[K(j)] -= value; pay[K(i)] += value; } }
  else if (s.pay === 'double') for (let j = 0; j < 4; j++) { if (j !== i) { const x = j === from ? 2 * value : value; pay[K(j)] -= x; pay[K(i)] += x; } }
  else { pay[K(from)] -= 3 * value; pay[K(i)] += 3 * value; }
  for (let j = 0; j < 4; j++) s.pts[K(j)] += pay[K(j)];
  s.result = { win: i, self, from: self ? -1 : from, fan: w.fan, lines: w.lines, value, pay, tile: self ? s.drawn : s.last.t };
  say(s, `🀄 ${seatName(ctx, s, i)} won with ${w.fan} fan${self ? ', self-drawn' : ` off ${seatName(ctx, s, from)}'s tile`}!`);
  s.phase = 'done'; s.stepAt = ctx.now; s.elig = {}; s.claims = {}; s.step++;
  s.lastHand = s.hand >= s.hands;
}

function exhausted(ctx, s) {
  s.result = { draw: true };
  say(s, '🧱 The wall ran out. Nobody wins this hand.');
  s.phase = 'done'; s.stepAt = ctx.now; s.elig = {}; s.claims = {}; s.step++;
  s.lastHand = s.hand >= s.hands;
}

function endScores(s) {
  const ranked = [0, 1, 2, 3].sort((a, b) => s.pts[K(b)] - s.pts[K(a)]);
  const award = [50, 30, 20, 10], out = {};
  let place = 0;
  ranked.forEach((seat, n) => {
    if (n > 0 && s.pts[K(seat)] !== s.pts[K(ranked[n - 1])]) place = n;
    if (!isBot(s, seat)) out[s.seats[seat]] = award[place];
  });
  return out;
}

const allAnswered = (s) => Object.keys(s.elig).every((k) => s.claims[k]);

// ---------------- styles ----------------
if (typeof document !== 'undefined' && !document.getElementById('mahjong-css')) {
  const st = document.createElement('style');
  st.id = 'mahjong-css';
  st.textContent = `.mj { display: inline-flex; flex-direction: column; align-items: center; justify-content: center; width: 1.9em; height: 2.65em; min-height: 0; padding: 0; margin: 1px;
  background: #fbf7ea; color: var(--mc, #1c2233); border: 1px solid #cbbf9b; border-bottom: 4px solid #b5a77c; border-radius: 6px; font-size: inherit; line-height: 1; vertical-align: middle; transition: transform .1s; }
.mj b { font-size: 1.3em; font-weight: 800; } .mj i { font-style: normal; font-size: .52em; font-weight: 700; margin-top: 2px; letter-spacing: .2px; }
.mj.back { background: linear-gradient(135deg, #2f8a57, #1d6b40); border-color: #17542d; }
.mj.sel { transform: translateY(-9px); box-shadow: 0 0 0 3px var(--accent); }
.mj.hint { box-shadow: 0 0 0 3px #ffcf4a; }
.mj.new { margin-left: 9px; }
.mj.won { box-shadow: 0 0 0 3px var(--good); }
.mj-hand { display: flex; flex-wrap: wrap; justify-content: center; font-size: min(1.1em, 2.9vw); padding-top: 10px; margin: 4px 0 8px; }
.mj-sm { font-size: .62em; } .mj-xs { font-size: .5em; }
.mj-melds { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; align-items: center; }
.mj-seat .mj-melds { justify-content: flex-start; margin: 2px 0; }
.mj-meld { display: inline-flex; padding: 2px; border-radius: 6px; background: rgba(0,0,0,.18); }
.mj-big { font-size: 1.9em; }
.mj-last { text-align: center; margin: 8px 0; } .mj-last p { margin: 4px 0; }
.mj-acts { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin: 8px 0; } .mj-acts .big { flex: 1 1 40%; min-width: 8em; margin: 0; }
.mj-acts .mj { font-size: .55em; pointer-events: none; }
.mj-ready { text-align: center; font-weight: 700; margin: 4px 0 8px; } .mj-ready .mj { font-size: .6em; }
.mj-seats { display: grid; gap: 10px; }
.mj-seat { background: var(--card); border-radius: var(--r, 14px); padding: 8px 10px; border: 2px solid transparent; }
.mj-seat.now { border-color: var(--accent); }
.mj-seat h4 { margin: 0 0 4px; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; font-size: 1em; }
.mj-seat h4 .sp { flex: 1; }
.mj-wind { display: inline-block; font-weight: 800; padding: 0 6px; border-radius: 8px; background: #ffcf4a; color: #222; font-size: .8em; }
.mj-wind.d { background: #fff; border: 1px solid #999; }
.mj-river { margin-top: 4px; line-height: 0; } .mj-river .mj { font-size: .5em; } .mj-river .mj.lastd { box-shadow: 0 0 0 3px var(--accent); }
.mj-fan li { display: flex; justify-content: space-between; gap: 10px; padding: 3px 0; border-bottom: 1px solid var(--line); } .mj-fan ul { list-style: none; padding: 0; margin: 6px 0; }
.mj-rules ol, .mj-rules ul { text-align: left; padding-left: 1.3em; } .mj-rules li { margin: 3px 0; }
body.tv .mj-seats { grid-template-columns: 1fr 1fr; }
body.tv .mj-seat { font-size: 1.05em; } body.tv .mj-river .mj { font-size: .7em; } body.tv .mj-sm { font-size: .8em; }
body.tv .mj-big { font-size: 2.6em; }`;
  document.head.append(st);
}

// ---------------- drawing tiles ----------------
function tile(id, cls = '', attrs = '') {
  if (id === null || id === undefined || id < 0) return '';
  const t = T(id);
  let big, small, col;
  if (t < 27) { const su = Math.floor(t / 9); big = (t % 9) + 1; small = SUIT[su]; col = SUIT_COL[su]; }
  else if (t < 31) { big = WIND_CH[t - 27]; small = WIND[t - 27]; col = '#1c2233'; }
  else if (t < 34) { big = DRAGON_CH[t - 31]; small = DRAGON[t - 31]; col = DRAGON_COL[t - 31]; }
  else { big = t < 38 ? '🌸' : '🍂'; small = (t < 38 ? 'flwr ' : 'sesn ') + ((t - 34) % 4 + 1); col = '#8a4fbf'; }
  const tag = attrs ? 'button' : 'span';
  return `<${tag} class="mj ${cls}" style="--mc:${col}" ${attrs} title="${esc(typeName(t))}"><b>${big}</b><i>${esc(small)}</i></${tag}>`;
}
const tileT = (t, cls = '') => tile(t < 34 ? t * 4 : 136 + (t - 34), cls);
const backs = (n) => '<span class="mj back"></span>'.repeat(n);
function meldsHTML(ms, cls = 'mj-sm') {
  if (!ms.length) return '';
  return `<div class="mj-melds ${cls}">${ms.map((m) => `<span class="mj-meld">${m.hid ? backs(1) + tile(m.t[1]) + tile(m.t[2]) + backs(1) : sortTiles(m.t).map((id) => tile(id)).join('')}</span>`).join('')}</div>`;
}

function howToHtml(st = {}) {
  const minFan = +(st.minFan ?? 0);
  return `<div class="mj-rules"><ol>
    <li><b>The tiles:</b> three suits numbered 1 to 9 (<span style="color:${SUIT_COL[0]}">dots</span>, <span style="color:${SUIT_COL[1]}">bamboo</span> and <span style="color:${SUIT_COL[2]}">characters</span>), the 4 winds (East, South, West, North) and 3 dragons (Red, Green, White). There are 4 of each.</li>
    <li><b>The goal:</b> make a 14-tile hand of <b>4 sets + 1 pair</b>. A set is a <b>pung</b> (3 the same, like 7-7-7), a <b>chow</b> (3 in a row in one suit, like 3-4-5 bamboo) or a <b>kong</b> (4 the same).</li>
    <li><b>Your turn:</b> you draw a tile, then throw one away. Tap a tile to pick it, then tap it again (or the button) to throw it.</li>
    <li><b>Grabbing:</b> when someone throws a tile, you can grab it to finish a <b>pung</b> or <b>kong</b> (anyone can) or a <b>chow</b> (only the next player). Your phone asks you. Grabbed sets go face up, then you throw a tile.</li>
    <li><b>Mahjong!</b> When your hand is complete, tap <b>🀄 Mahjong!</b>, either after drawing it yourself or by grabbing someone's thrown tile. A win beats any other grab.</li>
    <li><b>Kongs:</b> with 4 the same, tap <b>Kong</b> on your turn to lay them down and draw an extra tile.</li>
    <li><b>Special hands:</b> seven pairs and thirteen orphans (one of every 1, 9, wind and dragon, plus a pair) also win.</li></ol>
    <p><b>Scoring:</b> bonuses are called <b>fan</b>${minFan ? ` (you need at least <b>${minFan}</b> fan to win)` : ''}. A hand is worth 1 point plus 1 per fan.</p>
    <ul><li>Self-drawn, concealed hand (no grabs), all chows, a pung of dragons, your seat wind or the round wind: <b>1</b> each</li>
    <li>All pungs, or one suit + honors (half flush): <b>3</b> · Seven pairs: <b>4</b> · Little three dragons: <b>5</b></li>
    <li>One suit only (full flush): <b>7</b> · Big three dragons: <b>8</b> · All honors: <b>10</b> · Thirteen orphans or big four winds: <b>13</b> (the top)</li></ul>
    <p>Win off your own draw and everyone pays you. Win off a thrown tile and the thrower pays. 💡 <b>Hint</b> suggests a tile to throw, and your phone tells you when you're one tile away (ready).</p></div>`;
}

// ---------------- the game ----------------
export default {
  id: 'mahjong',
  name: 'Mahjong',
  emoji: '🀄',
  blurb: 'Hong Kong-style Mahjong for 4. Draw, throw, grab tiles and race to make 4 sets and a pair. Computer players fill empty seats.',
  minPlayers: 1,
  setup: [
    { key: 'hands', label: 'How long?', default: '4', options: [['4', 'Quick: 4 hands (everyone deals once)'], ['8', 'Medium: 8 hands (East and South rounds)'], ['16', 'Full game: 16 hands']] },
    { key: 'minFan', label: 'Fan needed to win', default: '0', options: [['0', 'None: any complete hand wins (best for beginners)'], ['1', 'At least 1 fan'], ['3', 'At least 3 fan (Hong Kong standard)']] },
    { key: 'pay', label: 'Win off a thrown tile: who pays?', default: 'thrower', options: [['thrower', 'The thrower pays for everyone (Hong Kong style)'], ['double', 'The thrower pays double, everyone else pays once']] },
    { key: 'flowers', label: 'Flowers and seasons?', default: 'no', options: [['no', 'No (simpler)'], ['yes', 'Yes: 8 bonus tiles, 1 fan each']] },
  ],
  howTo: (st) => howToHtml(st),

  init(ctx, st) {
    const humans = shuffle(ctx.players.map((p) => p.id)).slice(0, 4);
    const bots = {};
    const seats = [...humans];
    BOTS.slice(0, 4 - humans.length).forEach((b, n) => { const id = 'bot' + (n + 1); bots[id] = b; seats.push(id); });
    const s = { seats: shuffle(seats), bots, hand: 0, hands: +st.hands || 4, minFan: +st.minFan || 0, pay: st.pay === 'double' ? 'double' : 'thrower', flowers: st.flowers === 'yes', step: 0 };
    norm(s);
    startHand(ctx, s);
    return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    const seat = s.seats.indexOf(from);
    const finish = () => ({ state: s, scores: s.phase === 'over' ? endScores(s) : null });
    if (a.type === 'next' && ctx.isControl(from) && s.phase === 'done') { startHand(ctx, s); return finish(); }
    if (a.type === 'auto' && ctx.isControl(from)) {
      if (s.phase === 'discard') { botTurn(ctx, s, s.turn); return { state: s }; }
      if (s.phase === 'claim') {
        for (const k of Object.keys(s.elig)) if (!s.claims[k]) s.claims[k] = botClaim(s, +k.slice(1), s.elig[k], s.last.t);
        resolveClaims(ctx, s); return { state: s };
      }
      return null;
    }
    if (seat < 0) return null;
    if (s.phase === 'discard' && seat === s.turn) {
      if (a.type === 'discard') return doDiscard(ctx, s, seat, +a.id) ? { state: s } : null;
      if (a.type === 'tsumo') {
        const w = s.drawn >= 0 && evalWin(s, seat, s.h[K(seat)], true);
        if (!w || w.fan < s.minFan) return null;
        winHand(ctx, s, seat, true); return { state: s };
      }
      if (a.type === 'kong') return doKong(ctx, s, seat, +a.t) ? { state: s } : null;
    }
    if (s.phase === 'claim' && a.type === 'claim') {
      const k = K(seat), o = s.elig[k];
      if (!o || s.claims[k]) return null;
      if (a.k === 'pass') s.claims[k] = { k: 'pass' };
      else if (a.k === 'chow') { if (!(o.chow || []).includes(+a.a)) return null; s.claims[k] = { k: 'chow', a: +a.a }; }
      else if (o[a.k]) s.claims[k] = { k: a.k };
      else return null;
      // nobody can beat a win, and the claim window closes as soon as everyone has answered
      if (allAnswered(s)) resolveClaims(ctx, s);
      return { state: s };
    }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    const since = ctx.now - (s.stepAt || 0), skew = ctx.now < (s.stepAt || 0) - 60000;
    if (s.phase === 'discard' && autoSeat(ctx, s, s.turn) && (since >= BOT_MS || skew)) { botTurn(ctx, s, s.turn); return { state: s }; }
    if (s.phase === 'claim') {
      let changed = false;
      for (const k of Object.keys(s.elig)) if (!s.claims[k] && autoSeat(ctx, s, +k.slice(1))) { s.claims[k] = botClaim(s, +k.slice(1), s.elig[k], s.last.t); changed = true; }
      if ((allAnswered(s) && since >= BOT_MS) || since >= CLAIM_MS || skew) {
        for (const k of Object.keys(s.elig)) if (!s.claims[k]) s.claims[k] = { k: 'pass' };
        resolveClaims(ctx, s); return { state: s };
      }
      if (changed) return { state: s };
    }
    if (s.phase === 'done' && !s.lastHand && (since >= NEXT_MS || skew)) { startHand(ctx, s); return { state: s }; }
    return null;
  },

  // tile picking and hints on this device only
  local(d, g) {
    const s = g.s || {};
    if (d.g === 'tap') {
      const id = +d.id;
      if (L.sel === id) { g.send({ type: 'discard', id }); L.sel = null; L.hint = null; }
      else L.sel = id;
    } else if (d.g === 'hint') {
      norm(s);
      const seat = (s.seats || []).indexOf(g.me);
      if (seat >= 0) { L.hint = bestDiscard(s.h[K(seat)], s.m[K(seat)].length); L.sel = L.hint; }
    } else if (d.g === 'rules') L.rules = !L.rules;
  },

  view(v) {
    const { s, me, control, player, tv } = v;
    norm(s);
    const P = (i) => { const pid = s.seats[i]; return s.bots[pid] || player(pid) || { name: 'Someone', avatar: '❔' }; };
    const nm = (i) => esc(P(i).name);
    const mySeat = me ? s.seats.indexOf(me) : -1;
    if (L.step !== s.step) { L.step = s.step; L.sel = null; L.hint = null; }

    const head = `<div class="roundinfo">Hand ${s.hand} of ${s.hands} · ${WIND[s.round || 0]} round · 🧱 ${s.wall.length} tiles left${s.minFan ? ` · ${s.minFan} fan to win` : ''}</div>`;

    const seatCard = (i) => {
      const k = K(i), w = seatWind(s, i);
      const now = (s.phase === 'discard' && s.turn === i) || (s.phase === 'claim' && s.last && s.last.seat === i);
      const river = s.r[k].map((id, n) => tile(id, s.last && s.last.seat === i && n === s.r[k].length - 1 && s.phase === 'claim' ? 'lastd' : '')).join('');
      return `<div class="mj-seat ${now ? 'now' : ''}"><h4>${who(P(i))}<span class="mj-wind ${w === 0 ? 'd' : ''}" title="${WIND[w]} seat">${WIND_CH[w]} ${WIND[w]}${w === 0 ? ' (dealer)' : ''}</span>${isBot(s, i) ? '<small class="muted">computer</small>' : ''}<span class="sp"></span>
        <small class="muted">${s.h[k].length} tiles</small> <b>${s.pts[k] > 0 ? '+' : ''}${s.pts[k]}</b></h4>
        ${meldsHTML(s.m[k])}${s.f[k].length ? `<div class="mj-sm">${s.f[k].map((id) => tile(id)).join('')}</div>` : ''}
        ${river ? `<div class="mj-river">${river}</div>` : ''}</div>`;
    };
    const order = mySeat >= 0 ? [0, 1, 2, 3].map((x) => (mySeat + x) % 4) : [0, 1, 2, 3];
    const table = `<div class="mj-seats">${order.map(seatCard).join('')}</div>`;
    const log = s.log.length ? `<div class="card tp-log">${s.log.slice(-5).map((t) => `<div>${esc(t)}</div>`).join('')}</div>` : '';
    const rules = tv ? '' : `<details class="card mj-rules"><summary><b>How to play</b> (first time? tap here)</summary>${howToHtml({ minFan: s.minFan })}</details>`;

    // ---- game over ----
    if (s.phase === 'over') {
      const ranked = [0, 1, 2, 3].sort((a, b) => s.pts[K(b)] - s.pts[K(a)]);
      return head + `<div class="result good">🀄 ${who(P(ranked[0]))} wins the game with ${s.pts[K(ranked[0])]} points!</div>
        <div class="card wc-scores"><h3>Final standings</h3>${ranked.map((i) => `<div class="fk-row"><span>${who(P(i))}</span><span class="muted">${isBot(s, i) ? 'computer' : ''}</span><b>${s.pts[K(i)]}</b></div>`).join('')}</div>` + log +
        (control ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : '<p class="muted center">Thanks for playing!</p>');
    }

    // ---- hand result ----
    if (s.phase === 'done' && s.result) {
      const r = s.result;
      let top;
      if (r.draw) top = `<div class="result bad">🧱 The wall ran out. Nobody wins this hand.</div>`;
      else {
        const i = r.win, k = K(i);
        const conceal = sortTiles(s.h[k]).map((id) => tile(id, id === r.tile ? 'won' : '')).join('');
        const lines = (r.lines || []).map((l) => `<li><span>${esc(l[0])}</span><b>${l[1]}</b></li>`).join('');
        const pays = [0, 1, 2, 3].map((j) => `<div class="fk-row"><span>${who(P(j))}</span><span></span><b>${r.pay[K(j)] > 0 ? '+' : ''}${r.pay[K(j)] || 0}</b></div>`).join('');
        top = `<div class="result good">🀄 ${who(P(i))} wins! ${r.self ? 'Self-drawn from the wall.' : `Off ${nm(r.from)}'s ${esc(tileName(r.tile))}.`}</div>
          <div class="card center"><div class="mj-hand" style="font-size:min(1em,2.9vw)">${conceal}</div>${meldsHTML(s.m[k])}${s.f[k].length ? `<div class="mj-sm">${s.f[k].map((id) => tile(id)).join('')}</div>` : ''}</div>
          <div class="card mj-fan"><h3>${r.fan} fan${r.fan >= LIMIT ? ' (the top score!)' : ''} · worth ${r.value} point${r.value === 1 ? '' : 's'}</h3><ul>${lines}</ul></div>
          <div class="card wc-scores"><h3>This hand</h3>${pays}</div>`;
      }
      const next = s.lastHand ? (control ? `<button class="big primary" ${act('next')}>See who won the game</button>` : '<p class="muted center">That was the last hand…</p>')
        : (control ? `<button class="big primary" ${act('next')}>Deal the next hand</button>` : '<p class="muted center">Next hand coming up in a moment…</p>');
      return head + top + next + table + log;
    }

    // ---- playing ----
    const last = s.last && s.phase === 'claim' ? `<div class="mj-last"><p>${who(P(s.last.seat))} threw away</p><div class="mj-big">${tile(s.last.t)}</div><p class="muted">${esc(tileName(s.last.t))}</p></div>` : '';
    const claimTimer = s.phase === 'claim' ? `<div class="timer" data-deadline="${(s.stepAt || 0) + CLAIM_MS}" data-total="${CLAIM_MS}"><span class="t">${Math.ceil(Math.max(0, (s.stepAt || 0) + CLAIM_MS - v.now) / 1000)}</span><div class="bar"><i style="width:${100 * Math.max(0, (s.stepAt || 0) + CLAIM_MS - v.now) / CLAIM_MS}%"></i></div></div>` : '';

    if (tv || mySeat < 0) {
      let status;
      if (s.phase === 'claim') status = `<p class="center turnmsg">Does anyone want it?</p>`;
      else status = `<p class="center turnmsg">${who(P(s.turn))}'s turn${autoSeat(v, s, s.turn) ? '…' : ': draw and throw a tile.'}</p>`;
      const note = !tv && me && mySeat < 0 ? `<p class="muted center">Mahjong seats 4. You're watching this game.</p>` : '';
      return head + note + last + status + table + log + (tv ? '' : rules);
    }

    // a seated player's phone
    const k = K(mySeat), h = s.h[k], myMelds = s.m[k];
    const c = counts(h);
    const myTurn = s.phase === 'discard' && s.turn === mySeat;
    let status = '', actions = '';
    if (myTurn) {
      const w = s.drawn >= 0 ? evalWin(s, mySeat, h, true) : null;
      const btns = [];
      if (w && w.fan >= s.minFan) btns.push(`<button class="big primary" ${act('tsumo')}>🀄 Mahjong! (I win)</button>`);
      if (s.wall.length) {
        for (let t = 0; t < 34; t++) if (c[t] === 4) btns.push(`<button class="big" ${act('kong', { t })}>Kong ${tileT(t)}</button>`);
        for (const m of myMelds) if (m.k === 'pung' && c[T(m.t[0])] >= 1) btns.push(`<button class="big" ${act('kong', { t: T(m.t[0]) })}>Add to kong ${tileT(T(m.t[0]))}</button>`);
      }
      const sel = L.sel !== null && h.includes(L.sel) ? L.sel : null;
      if (sel !== null) btns.push(`<button class="big ${w && w.fan >= s.minFan ? '' : 'primary'}" ${act('discard', { id: sel })}>Throw away ${tile(sel)}</button>`);
      btns.push(`<button class="big ghost" data-g="hint">💡 Hint</button>`);
      status = `<p class="center turnmsg mine">👉 Your turn! ${sel === null ? 'Tap a tile to throw away.' : 'Tap it again (or the button) to throw it.'}</p>` +
        (w && w.fan < s.minFan ? `<p class="center muted">Your hand is complete but only has ${w.fan} fan (${s.minFan} needed).</p>` : '');
      actions = `<div class="mj-acts">${btns.join('')}</div>`;
      if (sel !== null) {
        const c2 = [...c]; c2[T(sel)]--;
        const waits = []; for (let x = 0; x < 34; x++) { if (c2[x] >= 4) continue; c2[x]++; if (isComplete(c2, myMelds.length)) waits.push(x); c2[x]--; }
        if (waits.length) status += `<div class="mj-ready">Throwing that leaves you ready! You'd win with: ${waits.map((x) => tileT(x)).join('')}</div>`;
      }
    } else if (s.phase === 'claim') {
      const o = s.elig[k], mine = s.claims[k];
      if (o && !mine) {
        const id = s.last.t, tt = T(id);
        const btns = [];
        if (o.win) btns.push(`<button class="big primary" ${act('claim', { k: 'win' })}>🀄 Mahjong! (I win)</button>`);
        if (o.kong) btns.push(`<button class="big" ${act('claim', { k: 'kong' })}>Kong (4 the same)</button>`);
        if (o.pung) btns.push(`<button class="big" ${act('claim', { k: 'pung' })}>Pung (3 the same) ${tileT(tt)}${tileT(tt)}${tileT(tt)}</button>`);
        for (const lo of o.chow || []) btns.push(`<button class="big" ${act('claim', { k: 'chow', a: lo })}>Chow ${tileT(lo)}${tileT(lo + 1)}${tileT(lo + 2)}</button>`);
        btns.push(`<button class="big ghost" ${act('claim', { k: 'pass' })}>Pass</button>`);
        status = `<p class="center turnmsg mine">👉 Want the ${esc(tileName(id))}?</p>${claimTimer}`;
        actions = `<div class="mj-acts">${btns.join('')}</div>`;
      } else status = `<p class="center turnmsg">${mine ? 'Waiting for the others…' : 'Seeing if anyone wants it…'}</p>`;
    } else {
      status = `<p class="center turnmsg">${who(P(s.turn))}'s turn…</p>` +
        (control && !autoSeat(v, s, s.turn) ? `<button class="small ghost" ${act('auto')} data-confirm="Tap again to let the computer play for ${nm(s.turn)}">Computer plays for ${nm(s.turn)}</button>` : '');
    }

    // my tiles
    const shown = sortTiles(myTurn && s.drawn >= 0 ? h.filter((id) => id !== s.drawn) : h);
    const drawnTile = myTurn && s.drawn >= 0 && h.includes(s.drawn) ? s.drawn : null;
    const tileBtn = (id, extra = '') => myTurn ? tile(id, `${extra} ${L.sel === id ? 'sel' : ''} ${L.hint === id ? 'hint' : ''}`, `data-g="tap" data-id="${id}"`) : tile(id, extra);
    const hand = `<div class="mj-hand">${shown.map((id) => tileBtn(id)).join('')}${drawnTile !== null ? tileBtn(drawnTile, 'new') : ''}</div>`;
    let ready = '';
    if (!myTurn && h.length % 3 === 1) {
      const waits = []; for (let x = 0; x < 34; x++) { if (c[x] >= 4) continue; c[x]++; if (isComplete(c, myMelds.length)) waits.push(x); c[x]--; }
      if (waits.length) ready = `<div class="mj-ready">🀄 You're ready! You win with: ${waits.map((x) => tileT(x)).join('')}</div>`;
    }
    const mine = `<div class="card"><h3>Your tiles <small class="muted">· ${WIND[seatWind(s, mySeat)]} seat${seatWind(s, mySeat) === 0 ? ' (dealer)' : ''} · ${s.pts[k]} pts</small></h3>${hand}${meldsHTML(myMelds)}${s.f[k].length ? `<div class="mj-sm center">${s.f[k].map((id) => tile(id)).join('')}</div>` : ''}${ready}</div>`;
    return head + status + actions + mine + last + table + log + rules;
  },
};

const L = { step: -1, sel: null, hint: null, rules: false };
