import { esc, act, who, shuffle, scoreList } from '../util.js';
import { FIBS } from '../data/fib-bank.js';

const TRUTH_PTS = 100, FOOL_PTS = 50;
const normText = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim().replace(/^(a|an|the) /, '');
function norm(s) { s.fibs = s.fibs || {}; s.oops = s.oops || {}; s.choices = s.choices || []; s.votes = s.votes || {}; s.order = s.order || []; return s; }
const isTruth = (q, t) => [q.a, ...(q.alt || [])].some((x) => normText(x) === normText(t));
const blank = (q) => esc(q.q).replace('___', '<span class="blank">_____</span>');

function newQuestion(s) {
  s.phase = 'writing'; s.fibs = {}; s.oops = {}; s.choices = []; s.votes = {};
  s.qi = s.order[s.round % s.order.length];
}
function toVoting(s) {
  const q = FIBS[s.qi];
  const groups = {};
  for (const [pid, t] of Object.entries(s.fibs)) {
    const k = normText(t);
    (groups[k] = groups[k] || { t, by: [] }).by.push(pid);
  }
  s.choices = shuffle([{ t: q.a, truth: true }, ...Object.values(groups)]);
  s.votes = {};
  s.phase = 'voting';
}
function toReveal(s) {
  const scores = {};
  for (const [pid, i] of Object.entries(s.votes)) {
    const c = s.choices[i];
    if (!c) continue;
    if (c.truth) scores[pid] = (scores[pid] || 0) + TRUTH_PTS;
    else for (const author of c.by || []) if (author !== pid) scores[author] = (scores[author] || 0) + FOOL_PTS;
  }
  s.phase = 'reveal';
  return scores;
}

export default {
  id: 'fib',
  name: 'Big Fat Fib',
  emoji: '🤥',
  blurb: 'A weird-but-true question. Everyone writes a fake answer, then tries to spot the real one. Fool people for points!',
  minPlayers: 3,
  setup: [
    { key: 'rounds', label: 'How many questions?', default: '5', options: [['3', '3'], ['5', '5'], ['8', '8'], ['10', '10']] },
  ],

  init(ctx, st) {
    const s = { round: 0, rounds: +st.rounds || 5, order: shuffle(FIBS.map((_, i) => i)) };
    newQuestion(s);
    return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    const q = FIBS[s.qi];
    if (a.type === 'fib' && s.phase === 'writing') {
      const t = String(a.value || '').trim().slice(0, 40);
      if (!t) return null;
      if (isTruth(q, t)) { s.oops[from] = true; delete s.fibs[from]; return { state: s }; }
      s.fibs[from] = t; delete s.oops[from];
      if (ctx.players.every((p) => s.fibs[p.id])) toVoting(s);
      return { state: s };
    }
    if (a.type === 'moveOn' && s.phase === 'writing' && ctx.isControl(from) && Object.keys(s.fibs).length) { toVoting(s); return { state: s }; }
    if (a.type === 'vote' && s.phase === 'voting' && s.votes[from] === undefined) {
      const c = s.choices[a.i];
      if (!c || (c.by || []).includes(from)) return null;
      s.votes[from] = a.i;
      if (ctx.players.every((p) => s.votes[p.id] !== undefined)) return { state: s, scores: toReveal(s) };
      return { state: s };
    }
    if (a.type === 'moveOn' && s.phase === 'voting' && ctx.isControl(from)) return { state: s, scores: toReveal(s) };
    if (a.type === 'next' && s.phase === 'reveal' && ctx.isControl(from)) {
      s.round++;
      if (s.round >= s.rounds) { s.phase = 'over'; return { state: s }; }
      newQuestion(s);
      return { state: s };
    }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    if (s.phase === 'writing' && Object.keys(s.fibs).length && ctx.players.every((p) => s.fibs[p.id])) { toVoting(s); return { state: s }; }
    if (s.phase === 'voting' && Object.keys(s.votes).length && ctx.players.every((p) => s.votes[p.id] !== undefined)) return { state: s, scores: toReveal(s) };
    return null;
  },

  view(v) {
    const { s, me, control, player } = v;
    norm(s);
    const q = FIBS[s.qi];
    const head = `<div class="roundinfo">Question ${Math.min(s.round + 1, s.rounds)} of ${s.rounds}</div>`;
    const qBox = `<div class="bigq">${blank(q)}</div>`;

    if (s.phase === 'over') {
      return `<h2 class="center">Biggest fibber wins! 🤥</h2>` + scoreList(v.allPlayers, v.points, 'Big Fat Fib scores') +
        (control ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : '');
    }

    if (s.phase === 'writing') {
      const status = `<ul class="status">${v.players.map((p) => `<li class="${s.fibs[p.id] ? 'done' : ''}">${s.fibs[p.id] ? '✅' : '✍️'} ${who(p)}</li>`).join('')}</ul>`;
      let mine = '';
      if (me) {
        const has = s.fibs[me];
        mine = `<div class="card" data-enter=".go">
          ${s.oops[me] ? `<p class="warn">😲 That's actually the real answer! Write a fake one instead.</p>` : ''}
          ${has ? `<p class="good">✅ Your fib: <b>${esc(has)}</b></p><p class="muted">You can change it until everyone is done.</p>` : `<h3>Write a believable fake answer</h3><p class="muted">Make it sound real so people pick it!</p>`}
          <input id="fib-${s.round}" maxlength="40" autocomplete="off" placeholder="Your fib">
          <button class="big primary go" data-act="fib" data-input="fib-${s.round}" data-clear>${has ? 'Change my fib' : 'Lock in my fib'}</button></div>`;
      }
      const wait = control && Object.keys(s.fibs).length ? `<button class="small ghost" ${act('moveOn')}>Don't wait for everyone</button>` : '';
      return head + qBox + mine + status + wait;
    }

    if (s.phase === 'voting') {
      const voted = me ? s.votes[me] : undefined;
      let body;
      if (me) {
        body = `<h3 class="center">Which one is TRUE?</h3><div class="bigchoices">${s.choices.map((c, i) => {
          const own = (c.by || []).includes(me);
          return `<button class="choice c${i % 4} ${voted === i ? 'picked' : ''}" ${act('vote', { i })} ${own || voted !== undefined ? 'disabled' : ''}><b>${i + 1}</b>${esc(c.t)}${own ? ' <small>(yours)</small>' : ''}</button>`;
        }).join('')}</div>${voted !== undefined ? '<p class="center good">🔒 Vote locked in!</p>' : ''}`;
      } else {
        body = `<ol class="choices">${s.choices.map((c, i) => `<li class="c${i % 4}"><b>${i + 1}</b> ${esc(c.t)}</li>`).join('')}</ol>`;
      }
      const chips = `<div class="answered">${v.players.map((p) => `<span class="chip ${s.votes[p.id] !== undefined ? 'in' : ''}" title="${esc(p.name)}">${esc(p.avatar)}</span>`).join('')}</div>`;
      return head + qBox + body + chips + (control && Object.keys(s.votes).length ? `<button class="small ghost" ${act('moveOn')}>Reveal now</button>` : '');
    }

    // reveal: fibs first, the truth last
    const ordered = s.choices.map((c, i) => ({ c, i })).sort((a, b) => (a.c.truth ? 1 : 0) - (b.c.truth ? 1 : 0));
    const rows = ordered.map(({ c, i }) => {
      const voters = Object.entries(s.votes).filter(([, x]) => x === i).map(([pid]) => player(pid)).filter(Boolean);
      const label = c.truth ? `<span class="tag truth">✅ THE TRUTH</span>` : `<span class="tag">🤥 Fib by ${c.by.map((pid) => who(player(pid))).join(', ')}</span>`;
      const fooled = voters.length ? (c.truth ? `Found it: ${voters.map(who).join(' ')}` : `Fooled: ${voters.map(who).join(' ')} <b>+${FOOL_PTS * voters.length}</b>`) : (c.truth ? 'Nobody found it!' : 'Fooled nobody');
      return `<div class="ans card ${c.truth ? 'right' : ''}"><div class="fibtext">${esc(c.t)}</div><div>${label}</div><div class="by">${fooled}</div></div>`;
    }).join('');
    return head + qBox + `<div class="answers">${rows}</div>` + scoreList(v.allPlayers, v.points, 'Scores so far') +
      (control ? `<button class="big primary" ${act('next')}>${s.round + 1 >= s.rounds ? 'See final scores' : 'Next question'}</button>` : `<p class="muted center">Waiting for the next question…</p>`);
  },
};
