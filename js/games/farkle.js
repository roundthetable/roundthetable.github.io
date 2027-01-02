import { esc, act, who } from '../util.js';

// Farkle: push-your-luck dice. The host rolls (so nobody can cheat); dice tumble on every screen.
// Captain's options:
//  - Spicy dice: each of the six dice has one red face (die 1's red face is a 1, die 2's is a 2 ... die 6's is a 6).
//    A scoring combination doubles once for every red die in it (a red 1 = 200; a straight with two red dice = 6,000).
//  - High stakes: if someone banks with dice left over, the next player may roll those leftover dice to steal
//    that turn's points. Score, and the points are theirs to build on; farkle, and they get nothing.

if (typeof document !== 'undefined' && !document.getElementById('farkle-spicy-css')) {
  const st = document.createElement('style');
  st.id = 'farkle-spicy-css';
  st.textContent = `.die.spicy i.on { background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Ccircle cx='10' cy='10' r='9' fill='%23e01b1b' stroke='%23fff' stroke-width='1.5'/%3E%3C/svg%3E"); }
.die.spicy { box-shadow: 0 3px 0 #e8a0a0, 0 4px 10px #0006; }
.die.spicy.sel { box-shadow: 0 0 0 4px #ffd54a88, 0 10px 14px #0007; }
.fk-spice { color: #ff7043; font-weight: 800; }
.fk-steal { background: #e64a19; color: #fff; font-weight: 800; }`;
  document.head.append(st);
}

const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
const roll1 = () => 1 + Math.floor(Math.random() * 6);

// Points for a set of dice, or 0 if any die in the set doesn't score.
function specialOf(vals, c) {
  const counts = c.slice(1).filter(Boolean).sort((a, b) => b - a);
  let special = 0;
  if (vals.length === 6) {
    if (counts.length === 6) special = 1500;                               // 1-2-3-4-5-6
    else if (counts.join() === '2,2,2') special = 1500;                     // three pairs
    else if (counts.join() === '4,2') special = 1500;                       // four of a kind + a pair
    else if (counts.join() === '3,3') special = 2500;                       // two triplets
  }
  return special;
}
const groupPts = (f, k) => (k === 3 ? (f === 1 ? 1000 : f * 100) : k === 4 ? 1000 : k === 5 ? 2000 : 3000);
export function score(vals) {
  const n = vals.length;
  if (!n) return 0;
  const c = [0, 0, 0, 0, 0, 0, 0];
  vals.forEach((v) => c[v]++);
  const special = specialOf(vals, c);
  let total = 0;
  for (let f = 1; f <= 6; f++) {
    let k = c[f];
    if (k >= 3) { total += groupPts(f, k); k = 0; }
    if (f === 1) total += k * 100;
    else if (f === 5) total += k * 50;
    else if (k) { total = -1; break; }
  }
  return Math.max(special, total, 0);
}
// Same, with red (spicy) dice: each combination doubles once per red die in it.
// sp[i] is true when die i shows its red face.
export function scoreSp(vals, sp) {
  if (!sp || !sp.some(Boolean)) return score(vals);
  const n = vals.length;
  const c = [0, 0, 0, 0, 0, 0, 0];
  vals.forEach((v) => c[v]++);
  let special = specialOf(vals, c);
  if (special) special *= 2 ** sp.filter(Boolean).length;
  let total = 0;
  for (let f = 1; f <= 6 && total >= 0; f++) {
    const idx = vals.map((v, i) => (v === f ? i : -1)).filter((i) => i >= 0);
    const k = idx.length;
    if (!k) continue;
    if (k >= 3) total += groupPts(f, k) * 2 ** idx.filter((i) => sp[i]).length;
    else if (f === 1 || f === 5) idx.forEach((i) => { total += (f === 1 ? 100 : 50) * (sp[i] ? 2 : 1); });
    else total = -1;
  }
  return n ? Math.max(special, total, 0) : 0;
}
// Can anything in this roll score?
const canScore = (vals) => vals.some((v) => v === 1 || v === 5) || [1, 2, 3, 4, 5, 6].some((f) => vals.filter((v) => v === f).length >= 3) || score(vals) > 0;

function norm(s) {
  s.totals = s.totals || {}; s.dice = s.dice || []; s.kept = s.kept || []; s.sel = s.sel || []; s.keptSp = s.keptSp || [];
  if (!s.ids || s.ids.length !== s.dice.length) s.ids = s.dice.map((_, i) => i);
  return s;
}
const ALL = [0, 1, 2, 3, 4, 5];
// is die i of this roll showing its red face?
const isSp = (s, i) => !!s.spicy && s.dice[i] === s.ids[i] + 1;
const selVals = (s) => s.sel.map((i) => s.dice[i]).filter(Boolean);
const selSp = (s) => s.sel.filter((i) => s.dice[i]).map((i) => isSp(s, i));
const selScore = (s) => scoreSp(selVals(s), selSp(s));

function nextTurn(ctx, s) {
  const ids = ctx.players.map((p) => p.id);
  if (!ids.length) return;
  // walk the whole table, so the final round still ends if the player who triggered it has dropped off
  const all = ctx.allPlayers.map((p) => p.id);
  const i = all.indexOf(s.turn);
  let over = false;
  for (let k = 1; k <= all.length; k++) {
    const pid = all[(i + k) % all.length];
    if (s.finalBy && pid === s.finalBy) { over = true; s.turn = pid; break; }
    if (ids.includes(pid)) { s.turn = pid; break; }
  }
  s.phase = 'start'; s.dice = []; s.ids = []; s.kept = []; s.keptSp = []; s.sel = []; s.turnPts = 0; s.hot = false; s.offer = null; s.stole = null;
  if (over) s.phase = 'over';
}
// Everyone in the game, best score first
const ranked = (s, all, isOnline) => all.filter((p) => s.totals[p.id] !== undefined || isOnline(p.id))
  .sort((a, b) => (s.totals[b.id] || 0) - (s.totals[a.id] || 0));
// Night points once the game is over: 50 / 30 / 20 / 10 by final standing. Ties share the better place.
function nightScores(ctx, s) {
  if (s.phase !== 'over') return null;
  const list = ranked(s, ctx.allPlayers, ctx.isOnline), pts = (p) => s.totals[p.id] || 0;
  return Object.fromEntries(list.map((p) => [p.id, [50, 30, 20][list.filter((o) => pts(o) > pts(p)).length] ?? 10]));
}
function doRoll(s, ids) {
  s.ids = ids;
  s.dice = ids.map(roll1);
  s.sel = [];
  s.rid = (s.rid || 0) + 1;
  s.hot = false;
  if (!canScore(s.dice)) { s.phase = 'farkle'; s.bustAt = Date.now(); s.lost = s.turnPts; s.turnPts = 0; }
  else s.phase = 'choose';
}

const die = (v, cls, attrs = '') => `<button class="die ${cls}" ${attrs}>${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => `<i class="${PIPS[v].includes(k) ? 'on' : ''}"></i>`).join('')}</button>`;

let animated = null; // last roll id this device animated

export default {
  id: 'farkle',
  name: 'Farkle',
  emoji: '🎲',
  blurb: 'Push-your-luck dice! Roll, keep the scoring dice, then bank your points or risk it all on another roll.',
  minPlayers: 1,
  setup: [
    { key: 'target', label: 'Play to', default: '5000', options: [['3000', '3,000 (short game)'], ['5000', '5,000'], ['10000', '10,000 (classic)'], ['25000', '25,000 (Spicy Farkel box rules)']] },
    { key: 'spicy', label: 'Spicy dice? 🌶️', default: 'no', options: [['no', 'No, regular dice'], ['yes', 'Yes: red faces double the points']] },
    { key: 'stakes', label: 'High stakes?', default: 'no', options: [['no', 'No'], ['yes', 'Yes: steal leftover dice after someone banks']] },
  ],

  init(ctx, st) {
    return { target: +st.target || 5000, spicy: st.spicy === 'yes', stakes: st.stakes === 'yes', turn: ctx.players[0]?.id, phase: 'start', totals: {}, dice: [], kept: [], sel: [], turnPts: 0, rid: 0 };
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (s.phase === 'over') return null;
    if (from !== s.turn && a.type !== 'skip') return null;
    if (a.type === 'pick' && s.phase === 'choose' && a.i >= 0 && a.i < s.dice.length) {
      s.sel = s.sel.includes(a.i) ? s.sel.filter((x) => x !== a.i) : [...s.sel, a.i];
      return { state: s };
    }
    if (a.type === 'roll') {
      if (s.phase === 'start') { s.offer = null; doRoll(s, ALL); return { state: s }; }
      if (s.phase === 'choose') {
        const pts = selScore(s);
        if (!pts) return null;
        s.turnPts += pts;
        s.kept = [...s.kept, ...selVals(s)];
        s.keptSp = [...s.keptSp, ...selSp(s)];
        const left = s.ids.filter((_, i) => !s.sel.includes(i));
        if (!left.length) { s.kept = []; s.keptSp = []; } // all six scored = "hot dice": pick them all up again
        doRoll(s, left.length ? left : ALL);
        if (!left.length) s.hot = true;
        return { state: s };
      }
    }
    if (a.type === 'steal' && s.phase === 'start' && s.offer && s.offer.to === from) {
      const o = s.offer;
      s.offer = null;
      s.turnPts = o.pts;
      s.stole = { pid: o.from, pts: o.pts };
      doRoll(s, o.ids);
      return { state: s };
    }
    if (a.type === 'bank' && s.phase === 'choose') {
      const pts = selScore(s);
      if (!pts) return null;
      const turnTotal = s.turnPts + pts;
      const left = s.ids.filter((_, i) => !s.sel.includes(i));
      s.totals[from] = (s.totals[from] || 0) + turnTotal;
      s.last = { pid: from, pts: turnTotal, stole: s.stole };
      if (!s.finalBy && s.totals[from] >= s.target) s.finalBy = from;
      nextTurn(ctx, s);
      // high stakes: the next player may take a shot at the leftover dice
      if (s.stakes && left.length && s.phase === 'start') s.offer = { from, to: s.turn, pts: turnTotal, ids: left };
      return { state: s, scores: nightScores(ctx, s) };
    }
    if (a.type === 'skip' && ctx.isControl(from) && s.phase !== 'over') { nextTurn(ctx, s); return { state: s, scores: nightScores(ctx, s) }; }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    if (s.phase === 'farkle' && Math.abs(Date.now() - (s.bustAt || 0)) > 3000) { s.last = { pid: s.turn, pts: 0, bust: s.lost }; nextTurn(ctx, s); return { state: s, scores: nightScores(ctx, s) }; }
    if (s.phase !== 'over' && s.turn && !ctx.isOnline(s.turn)) { nextTurn(ctx, s); return { state: s, scores: nightScores(ctx, s) }; }
    return null;
  },

  // Tumble animation for freshly rolled dice
  after(root) {
    const el = root.querySelector('.dice-row[data-rid]');
    if (!el) return;
    const rid = +el.dataset.rid;
    if (animated === null) { animated = rid; return; }
    if (rid <= animated) return;
    animated = rid;
    const dice = [...el.querySelectorAll('.die')];
    dice.forEach((d, n) => {
      const red = d.classList.contains('spicy');
      d.classList.remove('spicy');
      d.classList.add('rolling');
      d.style.animationDelay = n * 60 + 'ms';
      const pips = [...d.querySelectorAll('i')];
      const final = pips.map((p) => p.className);
      const t = setInterval(() => { const f = PIPS[roll1()]; pips.forEach((p, k) => (p.className = f.includes(k + 1) ? 'on' : '')); }, 90);
      setTimeout(() => { clearInterval(t); pips.forEach((p, k) => (p.className = final[k])); d.classList.remove('rolling'); if (red) d.classList.add('spicy'); }, 800 + n * 60);
    });
  },

  view(v) {
    const { s, me, control, player } = v;
    norm(s);
    const ranking = ranked(s, v.allPlayers, v.isOnline);
    const board = `<div class="card fk-scores">${ranking.map((p) => `
      <div class="fk-row ${p.id === s.turn && s.phase !== 'over' ? 'now' : ''}">${who(p)}
        <div class="rbar"><i style="width:${Math.min(100, (100 * (s.totals[p.id] || 0)) / s.target)}%"></i></div>
        <b>${(s.totals[p.id] || 0).toLocaleString()}</b></div>`).join('')}
      <p class="muted">First to ${s.target.toLocaleString()} ${s.finalBy ? `· <b class="warnt">Final round! ${esc(player(s.finalBy)?.name || '')} reached ${s.target.toLocaleString()}. Everyone gets one last turn.</b>` : ''}</p></div>`;

    if (s.phase === 'over') {
      const w = ranking[0];
      return `<h2 class="center">🎲 ${w ? who(w) : 'Nobody'} wins Farkle!</h2>` + board +
        (control ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : '');
    }

    const mine = me && me === s.turn;
    const turnP = player(s.turn);
    const selPts = selScore(s);
    const plain = score(selVals(s));
    const doubled = s.spicy && selPts > plain && plain > 0 ? ` <span class="fk-spice">🌶️ +${(selPts - plain).toLocaleString()} spicy bonus!</span>` : '';
    const kept = s.kept.length ? `<div class="kept"><span class="muted">Set aside:</span> ${s.kept.map((x, k) => die(x, `small ${s.keptSp[k] ? 'spicy' : ''}`)).join('')}</div>` : '';
    const stoleTxt = (l) => (l.stole ? ` (including ${l.stole.pts.toLocaleString()} stolen from ${esc(player(l.stole.pid)?.name || 'someone')})` : '');
    const last = s.last && s.phase === 'start' ? `<div class="msg ${s.last.pts ? 'good' : 'bad'}">${who(player(s.last.pid))} ${s.last.pts ? `banked ${s.last.pts.toLocaleString()} points${stoleTxt(s.last)}!` : `farkled${s.last.bust ? ` and lost ${s.last.bust.toLocaleString()}` : ''} 💥`}</div>` : '';

    let dice = '';
    if (s.dice.length) {
      dice = `<div class="dice-row" data-rid="${s.rid}">${s.dice.map((x, i) => die(x, `${s.sel.includes(i) ? 'sel' : ''} ${s.phase === 'farkle' ? 'bust' : ''} ${isSp(s, i) ? 'spicy' : ''}`, mine && s.phase === 'choose' ? act('pick', { i }) : 'tabindex="-1"')).join('')}</div>`;
    } else {
      dice = `<div class="dice-row empty">${[1, 2, 3, 4, 5, 6].map((x) => die(x, 'ghost', 'tabindex="-1"')).join('')}</div>`;
    }

    let status;
    const offer = s.phase === 'start' && s.offer && s.offer.to === s.turn ? s.offer : null;
    const offerTxt = offer ? `🎯 <b>High stakes:</b> ${mine ? 'you can' : `${who(turnP)} can`} roll ${esc(player(offer.from)?.name || 'the last player')}'s ${offer.ids.length} leftover ${offer.ids.length === 1 ? 'die' : 'dice'} to steal <b>${offer.pts.toLocaleString()}</b>. Farkle and ${mine ? 'you get' : 'they get'} nothing.` : '';
    if (s.phase === 'farkle') status = `<div class="farkle-bang">FARKLE! 💥</div><p class="center">${who(turnP)} loses ${(s.lost || 0).toLocaleString()} points from this turn.</p>`;
    else if (s.phase === 'start') status = `<p class="center turnmsg">${mine ? "🎲 It's your turn! Tap Roll." : `🎲 ${who(turnP)}'s turn`}</p>${offer ? `<p class="center">${offerTxt}</p>` : ''}`;
    else status = `<p class="center turnmsg">${s.stole && !s.kept.length ? `🎯 Stealing ${s.stole.pts.toLocaleString()} from ${esc(player(s.stole.pid)?.name || '')}! ` : ''}${s.hot ? '🔥 <b>Hot dice!</b> All six scored, rolling them all again. ' : ''}${mine ? (s.sel.length ? (selPts ? `Selected dice: <b>+${selPts.toLocaleString()}</b>${doubled}` : '<span class="bad">Those dice don\'t score together</span>') : 'Tap the dice you want to keep') : `${who(turnP)} is choosing…${doubled}`}</p>`;

    const turnBox = `<div class="fk-turn"><span>This turn${s.spicy ? ' 🌶️' : ''}${s.stakes ? ' 🎯' : ''}</span><b>${(s.turnPts + (s.phase === 'choose' ? selPts : 0)).toLocaleString()}</b></div>`;

    let buttons = '';
    if (mine && s.phase === 'start') buttons = offer
      ? `<div class="row"><button class="fk-steal" ${act('steal')}>🎯 Steal ${offer.pts.toLocaleString()}: roll ${offer.ids.length}</button><button class="primary" ${act('roll')}>🎲 Fresh start: roll 6</button></div>`
      : `<button class="big primary" ${act('roll')}>🎲 Roll 6 dice</button>`;
    else if (mine && s.phase === 'choose') {
      const left = s.dice.length - s.sel.length || 6;
      buttons = `<div class="row"><button class="primary" ${act('roll')} ${selPts ? '' : 'disabled'}>🎲 Roll ${left} ${left === 1 ? 'die' : 'dice'}</button>
        <button class="bankbtn" ${act('bank')} ${selPts ? '' : 'disabled'}>💰 Bank ${(s.turnPts + selPts).toLocaleString()}</button></div>`;
    }
    const skip = control && !mine && s.phase !== 'farkle' ? `<button class="small ghost" ${act('skip')}>Skip ${esc(turnP?.name || '')}'s turn</button>` : '';
    const rules = `<details class="rules"><summary>Scoring rules</summary><ul>
      <li>Each 1 = 100 · each 5 = 50</li><li>Three of a kind = 100 × the number (three 1s = 1,000)</li>
      <li>Four of a kind = 1,000 · five = 2,000 · six = 3,000</li><li>1-2-3-4-5-6 straight = 1,500 · three pairs = 1,500</li>
      <li>Four of a kind + a pair = 1,500 · two triplets = 2,500</li>
      <li>After each roll keep at least one scoring die. No scoring dice = <b>Farkle</b>, you lose this turn's points.</li>
      <li>Score with all six dice = <b>hot dice</b>, roll all six again!</li>
      ${s.spicy ? '<li>🌶️ <b>Spicy dice:</b> each die has one red face. Any scoring combo doubles for every red die in it (a red 1 = 200, a straight with two red dice = 6,000).</li>' : ''}
      ${s.stakes ? '<li>🎯 <b>High stakes:</b> when someone banks with dice left over, the next player may roll those dice to steal the points. Score and keep going; farkle and you get nothing.</li>' : ''}</ul></details>`;

    return last + `<div class="felt">${turnBox}${dice}${kept}</div>` + status + buttons + skip + board + rules;
  },
};
