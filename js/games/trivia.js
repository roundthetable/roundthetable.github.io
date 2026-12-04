import { esc, act, who, shuffle, scoreList } from '../util.js';
import { BANK, CATEGORIES } from '../data/trivia-bank.js';

const LEVELS = [
  { id: 'easy', label: 'Easy', icon: '🌱', pts: 100 },
  { id: 'medium', label: 'Medium', icon: '🌿', pts: 150 },
  { id: 'hard', label: 'Hard', icon: '🌳', pts: 200 },
];
const LV = Object.fromEntries(LEVELS.map((l) => [l.id, l]));
const CHOICE = ['A', 'B', 'C', 'D'];

function norm(s) { s.levels = s.levels || {}; s.answers = s.answers || {}; s.qs = s.qs || {}; s.used = s.used || {}; s.results = s.results || {}; return s; }
const levelOf = (s, pid) => s.levels[pid] || 'medium';

function startQuestion(ctx, s) {
  const inUse = [...new Set(ctx.players.map((p) => levelOf(s, p.id)))];
  s.qs = {};
  for (const lv of inUse) {
    let pool = BANK[lv].map((q, i) => ({ q, i })).filter(({ i }) => !(s.used[lv] || []).includes(i));
    const inCat = pool.filter(({ q }) => !s.cat || q.c === s.cat);
    if (inCat.length) pool = inCat;
    if (!pool.length) { s.used[lv] = []; pool = BANK[lv].map((q, i) => ({ q, i })); }
    const { q, i } = pool[Math.floor(Math.random() * pool.length)];
    s.used[lv] = [...(s.used[lv] || []), i];
    const choices = shuffle([q.a, ...q.w]);
    s.qs[lv] = { q: q.q, c: q.c, choices, ans: choices.indexOf(q.a) };
  }
  s.answers = {}; s.results = {};
  s.start = ctx.now;
  s.deadline = s.timer ? ctx.now + s.timer * 1000 : 0;
  s.phase = 'question';
}

function reveal(ctx, s) {
  const scores = {};
  s.results = {};
  for (const [pid, ans] of Object.entries(s.answers)) {
    const q = s.qs[ans.lv];
    if (!q) continue;
    const ok = ans.i === q.ans;
    let pts = 0;
    if (ok) {
      pts = LV[ans.lv].pts;
      if (s.speed && s.deadline) pts += Math.round(50 * Math.max(0, s.deadline - ans.t) / (s.timer * 1000));
    }
    s.results[pid] = { ok, pts };
    if (pts) scores[pid] = pts;
  }
  s.phase = 'reveal';
  return scores;
}

const allIn = (ctx, s) => ctx.players.every((p) => s.answers[p.id] || !s.qs[levelOf(s, p.id)]);

export default {
  id: 'trivia',
  name: 'Trivia',
  emoji: '🧠',
  blurb: 'Everyone answers on their own phone. Each player picks Easy, Medium or Hard, so all ages can compete.',
  minPlayers: 1,
  setup: [
    { key: 'count', label: 'Number of questions', default: '10', options: [['5', '5'], ['10', '10'], ['15', '15'], ['20', '20']] },
    { key: 'timer', label: 'Time to answer', default: '30', options: [['15', '15 seconds'], ['20', '20 seconds'], ['30', '30 seconds'], ['0', 'No timer']] },
    { key: 'speed', label: 'Bonus points for answering fast?', default: 'off', options: [['off', 'No, just be right'], ['on', 'Yes, up to +50']] },
    { key: 'cat', label: 'Category', default: 'mix', options: [['mix', 'Mix of everything'], ...CATEGORIES.map((c) => [c, c])] },
  ],

  init(ctx, st) {
    return { phase: 'levels', round: 0, count: +st.count || 10, timer: +st.timer || 0, speed: st.speed === 'on', cat: st.cat === 'mix' ? null : st.cat, levels: {} };
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (a.type === 'level' && LV[a.l] && (s.phase === 'levels' || s.phase === 'reveal')) {
      s.levels[from] = a.l;
      return { state: s };
    }
    if (a.type === 'go' && s.phase === 'levels' && ctx.isControl(from)) { startQuestion(ctx, s); return { state: s }; }
    if (a.type === 'pick' && s.phase === 'question' && !s.answers[from]) {
      const lv = levelOf(s, from);
      if (!s.qs[lv] || !(a.i >= 0 && a.i < 4)) return null;
      if (s.deadline && ctx.now > s.deadline + 1500) return null;
      s.answers[from] = { i: a.i, t: ctx.now, lv };
      if (allIn(ctx, s)) return { state: s, scores: reveal(ctx, s) };
      return { state: s };
    }
    if (a.type === 'reveal' && s.phase === 'question' && ctx.isControl(from)) return { state: s, scores: reveal(ctx, s) };
    if (a.type === 'next' && s.phase === 'reveal' && ctx.isControl(from)) {
      s.round++;
      if (s.round >= s.count) { s.phase = 'over'; return { state: s }; }
      startQuestion(ctx, s);
      return { state: s };
    }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    if (s.phase !== 'question') return null;
    if ((s.deadline && ctx.now > s.deadline + 500) || (ctx.players.length && allIn(ctx, s))) return { state: s, scores: reveal(ctx, s) };
    return null;
  },

  view(v) {
    const { s, me, control, player } = v;
    norm(s);
    const myLv = me ? levelOf(s, me) : null;
    const levelPicker = (title) => `<div class="card"><h3>${title}</h3><div class="levels">${LEVELS.map((l) => `
      <button class="lvl ${myLv === l.id && s.levels[me] ? 'sel' : ''}" ${act('level', { l: l.id })}><span>${l.icon}</span><b>${l.label}</b><small>${l.pts} pts</small></button>`).join('')}</div></div>`;

    if (s.phase === 'over') {
      return `<h2 class="center">Trivia champions! 🏆</h2>` + scoreList(v.allPlayers, v.points, 'Trivia scores') +
        (control ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : '');
    }

    if (s.phase === 'levels') {
      const list = `<div class="card"><h3>Who's playing at what level</h3><ul class="status">${v.players.map((p) =>
        `<li class="${s.levels[p.id] ? 'done' : ''}">${s.levels[p.id] ? LV[s.levels[p.id]].icon : '⌛'} ${who(p)} <small>${s.levels[p.id] ? LV[s.levels[p.id]].label : 'choosing… (Medium if no pick)'}</small></li>`).join('')}</ul></div>`;
      const settings = `<p class="muted center">${s.count} questions · ${s.timer ? s.timer + ' seconds each' : 'no timer'}${s.speed ? ' · speed bonus on' : ''}${s.cat ? ' · ' + esc(s.cat) : ''}</p>`;
      return `<h2 class="center">🧠 Trivia</h2>${settings}` + (me ? levelPicker('Pick your level') : '') + list +
        (control ? `<button class="big primary" ${act('go')}>Start trivia</button>` : `<p class="muted center">The game starts when the ${v.tv ? 'captain' : 'host'} is ready.</p>`);
    }

    const total = s.timer * 1000;
    const timer = s.phase === 'question' && s.deadline
      ? `<div class="timer" data-deadline="${s.deadline}" data-total="${total}"><span class="t">${Math.ceil(Math.max(0, s.deadline - v.now) / 1000)}</span><div class="bar"><i style="width:${100 * Math.max(0, s.deadline - v.now) / total}%"></i></div></div>` : '';
    const head = `<div class="roundinfo">Question ${s.round + 1} of ${s.count}</div>${timer}`;
    const answered = `<div class="answered">${v.players.map((p) => `<span class="chip ${s.answers[p.id] ? 'in' : ''}" title="${esc(p.name)}">${esc(p.avatar)}</span>`).join('')}</div>`;

    const panel = (lv, q, showAns) => `<div class="qpanel lv-${lv}">
      <div class="qlv">${LV[lv].icon} ${LV[lv].label} <small>${esc(q.c)}</small></div>
      <div class="qtext">${esc(q.q)}</div>
      <ol class="choices">${q.choices.map((c, i) => `<li class="c${i} ${showAns ? (i === q.ans ? 'right' : 'dim') : ''}"><b>${CHOICE[i]}</b> ${esc(c)}</li>`).join('')}</ol></div>`;

    if (s.phase === 'question') {
      if (me && s.qs[myLv]) {
        const q = s.qs[myLv], mine = s.answers[me];
        return head + `<div class="qpanel mine lv-${myLv}"><div class="qlv">${LV[myLv].icon} ${LV[myLv].label} <small>${esc(q.c)}</small></div><div class="qtext">${esc(q.q)}</div></div>
          <div class="bigchoices">${q.choices.map((c, i) => `<button class="choice c${i} ${mine && mine.i === i ? 'picked' : ''}" ${act('pick', { i })} ${mine ? 'disabled' : ''}><b>${CHOICE[i]}</b>${esc(c)}</button>`).join('')}</div>
          ${mine ? `<p class="center good">🔒 Locked in! Waiting for the others…</p>` : ''}${answered}
          ${control && !v.tv && Object.keys(s.answers).length ? `<button class="small ghost" ${act('reveal')}>Reveal now</button>` : ''}`;
      }
      if (me) return head + `<p class="center muted">You'll join in on the next question.</p>` + answered;
      return head + `<div class="panels">${Object.entries(s.qs).map(([lv, q]) => panel(lv, q, false)).join('')}</div>` + answered +
        (control ? `<button class="small ghost" ${act('reveal')}>Reveal now</button>` : '');
    }

    // reveal
    const resRows = v.allPlayers.filter((p) => s.answers[p.id] || v.isOnline(p.id)).map((p) => {
      const r = s.results[p.id];
      return `<li class="${r?.ok ? 'done' : ''}">${r ? (r.ok ? '✅' : '❌') : '⌛'} ${who(p)} <small>${LV[levelOf(s, p.id)].label}</small> <b>${r?.pts ? '+' + r.pts : ''}</b></li>`;
    }).join('');
    let mineBox = '';
    if (me) {
      const r = s.results[me], q = s.qs[s.answers[me]?.lv || myLv];
      mineBox = r ? `<div class="result ${r.ok ? 'good' : 'bad'}">${r.ok ? `🎉 Correct! +${r.pts}` : `Not quite. It was <b>${esc(q.choices[q.ans])}</b>`}</div>`
        : q ? `<div class="result bad">⏰ Time's up! It was <b>${esc(q.choices[q.ans])}</b></div>` : '';
    }
    const panels = !me || v.tv ? `<div class="panels">${Object.entries(s.qs).map(([lv, q]) => panel(lv, q, true)).join('')}</div>` : '';
    return `<div class="roundinfo">Question ${s.round + 1} of ${s.count}</div>` + mineBox + panels +
      `<div class="card"><ul class="status">${resRows}</ul></div>` + scoreList(v.allPlayers, v.points, 'Trivia so far') +
      (me ? levelPicker('Change your level for the next question?') : '') +
      (control ? `<button class="big primary" ${act('next')}>${s.round + 1 >= s.count ? 'See final scores' : 'Next question'}</button>` : '');
  },
};
