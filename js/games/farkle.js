import { esc, act, who } from '../util.js';

// Farkle: push-your-luck dice. The host rolls (so nobody can cheat); dice tumble on every screen.

const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
const roll1 = () => 1 + Math.floor(Math.random() * 6);

// Points for a set of dice, or 0 if any die in the set doesn't score.
export function score(vals) {
  const n = vals.length;
  if (!n) return 0;
  const c = [0, 0, 0, 0, 0, 0, 0];
  vals.forEach((v) => c[v]++);
  const counts = c.slice(1).filter(Boolean).sort((a, b) => b - a);
  let special = 0;
  if (n === 6) {
    if (counts.length === 6) special = 1500;                               // 1-2-3-4-5-6
    else if (counts.join() === '2,2,2') special = 1500;                     // three pairs
    else if (counts.join() === '4,2') special = 1500;                       // four of a kind + a pair
    else if (counts.join() === '3,3') special = 2500;                       // two triplets
  }
  let total = 0;
  for (let f = 1; f <= 6; f++) {
    let k = c[f];
    if (k >= 3) { total += k === 3 ? (f === 1 ? 1000 : f * 100) : k === 4 ? 1000 : k === 5 ? 2000 : 3000; k = 0; }
    if (f === 1) total += k * 100;
    else if (f === 5) total += k * 50;
    else if (k) { total = -1; break; }
  }
  return Math.max(special, total, 0);
}
// Can anything in this roll score?
const canScore = (vals) => vals.some((v) => v === 1 || v === 5) || [1, 2, 3, 4, 5, 6].some((f) => vals.filter((v) => v === f).length >= 3) || score(vals) > 0;

function norm(s) { s.totals = s.totals || {}; s.dice = s.dice || []; s.kept = s.kept || []; s.sel = s.sel || []; return s; }
const selVals = (s) => s.sel.map((i) => s.dice[i]).filter(Boolean);

function nextTurn(ctx, s) {
  const ids = ctx.players.map((p) => p.id);
  if (!ids.length) return;
  const i = ids.indexOf(s.turn);
  s.turn = ids[(i + 1) % ids.length];
  s.phase = 'start'; s.dice = []; s.kept = []; s.sel = []; s.turnPts = 0; s.hot = false;
  if (s.finalBy && s.turn === s.finalBy) s.phase = 'over';
}
function doRoll(s, n) {
  s.dice = Array.from({ length: n }, roll1);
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
    { key: 'target', label: 'Play to', default: '5000', options: [['3000', '3,000 (short game)'], ['5000', '5,000'], ['10000', '10,000 (classic)']] },
  ],

  init(ctx, st) {
    return { target: +st.target || 5000, turn: ctx.players[0]?.id, phase: 'start', totals: {}, dice: [], kept: [], sel: [], turnPts: 0, rid: 0 };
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
      if (s.phase === 'start') { doRoll(s, 6); return { state: s }; }
      if (s.phase === 'choose') {
        const pts = score(selVals(s));
        if (!pts) return null;
        s.turnPts += pts;
        s.kept = [...s.kept, ...selVals(s)];
        const left = s.dice.length - s.sel.length;
        doRoll(s, left || 6); // all six scored = "hot dice", roll them all again
        if (!left) s.hot = true;
        return { state: s };
      }
    }
    if (a.type === 'bank' && s.phase === 'choose') {
      const pts = score(selVals(s));
      if (!pts) return null;
      const turnTotal = s.turnPts + pts;
      s.totals[from] = (s.totals[from] || 0) + turnTotal;
      s.last = { pid: from, pts: turnTotal };
      if (!s.finalBy && s.totals[from] >= s.target) s.finalBy = from;
      nextTurn(ctx, s);
      return { state: s, scores: { [from]: Math.round(turnTotal / 10) } };
    }
    if (a.type === 'skip' && ctx.isControl(from) && s.phase !== 'over') { nextTurn(ctx, s); return { state: s }; }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    if (s.phase === 'farkle' && Math.abs(Date.now() - (s.bustAt || 0)) > 3000) { s.last = { pid: s.turn, pts: 0, bust: s.lost }; nextTurn(ctx, s); return { state: s }; }
    if (s.phase !== 'over' && s.turn && !ctx.isOnline(s.turn)) { nextTurn(ctx, s); return { state: s }; }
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
      d.classList.add('rolling');
      d.style.animationDelay = n * 60 + 'ms';
      const pips = [...d.querySelectorAll('i')];
      const final = pips.map((p) => p.className);
      const t = setInterval(() => { const f = PIPS[roll1()]; pips.forEach((p, k) => (p.className = f.includes(k + 1) ? 'on' : '')); }, 90);
      setTimeout(() => { clearInterval(t); pips.forEach((p, k) => (p.className = final[k])); d.classList.remove('rolling'); }, 800 + n * 60);
    });
  },

  view(v) {
    const { s, me, control, player } = v;
    norm(s);
    const ranking = v.allPlayers.filter((p) => s.totals[p.id] !== undefined || v.isOnline(p.id))
      .sort((a, b) => (s.totals[b.id] || 0) - (s.totals[a.id] || 0));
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
    const selPts = score(selVals(s));
    const kept = s.kept.length ? `<div class="kept"><span class="muted">Set aside:</span> ${s.kept.map((x) => die(x, 'small')).join('')}</div>` : '';
    const last = s.last && s.phase === 'start' ? `<div class="msg ${s.last.pts ? 'good' : 'bad'}">${who(player(s.last.pid))} ${s.last.pts ? `banked ${s.last.pts.toLocaleString()} points!` : `farkled${s.last.bust ? ` and lost ${s.last.bust.toLocaleString()}` : ''} 💥`}</div>` : '';

    let dice = '';
    if (s.dice.length) {
      dice = `<div class="dice-row" data-rid="${s.rid}">${s.dice.map((x, i) => die(x, `${s.sel.includes(i) ? 'sel' : ''} ${s.phase === 'farkle' ? 'bust' : ''}`, mine && s.phase === 'choose' ? act('pick', { i }) : 'tabindex="-1"')).join('')}</div>`;
    } else {
      dice = `<div class="dice-row empty">${[1, 2, 3, 4, 5, 6].map((x) => die(x, 'ghost', 'tabindex="-1"')).join('')}</div>`;
    }

    let status;
    if (s.phase === 'farkle') status = `<div class="farkle-bang">FARKLE! 💥</div><p class="center">${who(turnP)} loses ${(s.lost || 0).toLocaleString()} points from this turn.</p>`;
    else if (s.phase === 'start') status = `<p class="center turnmsg">${mine ? "🎲 It's your turn! Tap Roll." : `🎲 ${who(turnP)}'s turn`}</p>`;
    else status = `<p class="center turnmsg">${s.hot ? '🔥 <b>Hot dice!</b> All six scored, rolling them all again. ' : ''}${mine ? (s.sel.length ? (selPts ? `Selected dice: <b>+${selPts}</b>` : '<span class="bad">Those dice don\'t score together</span>') : 'Tap the dice you want to keep') : `${who(turnP)} is choosing…`}</p>`;

    const turnBox = `<div class="fk-turn"><span>This turn</span><b>${(s.turnPts + (s.phase === 'choose' ? selPts : 0)).toLocaleString()}</b></div>`;

    let buttons = '';
    if (mine && s.phase === 'start') buttons = `<button class="big primary" ${act('roll')}>🎲 Roll 6 dice</button>`;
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
      <li>Score with all six dice = <b>hot dice</b>, roll all six again!</li></ul></details>`;

    return last + `<div class="felt">${turnBox}${dice}${kept}</div>` + status + buttons + skip + board + rules;
  },
};
