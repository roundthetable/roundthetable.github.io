import { esc, act, who, shuffle, scoreList } from '../util.js';
import { LIKELY_PROMPTS } from '../data/likely-prompts.js';

const CROWD_PTS = 10; // for voting the same way as most of the room

function norm(s) { s.votes = s.votes || {}; s.order = s.order || []; return s; }
function newPrompt(s) { s.phase = 'voting'; s.votes = {}; s.prompt = LIKELY_PROMPTS[s.order[s.pi % s.order.length]]; s.pi++; }
function tally(s) {
  const counts = {};
  for (const t of Object.values(s.votes)) counts[t] = (counts[t] || 0) + 1;
  const max = Math.max(0, ...Object.values(counts));
  return { counts, max, winners: Object.keys(counts).filter((k) => counts[k] === max) };
}
function toReveal(s) {
  const { winners } = tally(s);
  const scores = {};
  for (const [voter, t] of Object.entries(s.votes)) if (winners.includes(t)) scores[voter] = CROWD_PTS;
  s.phase = 'reveal';
  return scores;
}

export default {
  id: 'likely',
  name: 'Most Likely To…',
  emoji: '👉',
  blurb: '"Who is most likely to fall asleep during the movie?" Everyone secretly votes for someone in the room.',
  minPlayers: 3,
  setup: [
    { key: 'rounds', label: 'How many questions?', default: '8', options: [['5', '5'], ['8', '8'], ['12', '12']] },
  ],

  init(ctx, st) {
    const s = { round: 0, rounds: +st.rounds || 8, order: shuffle(LIKELY_PROMPTS.map((_, i) => i)), pi: 0 };
    newPrompt(s);
    return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (a.type === 'vote' && s.phase === 'voting' && ctx.player(a.pid)) {
      s.votes[from] = a.pid;
      if (ctx.players.every((p) => s.votes[p.id])) return { state: s, scores: toReveal(s) };
      return { state: s };
    }
    if (a.type === 'own' && s.phase === 'voting' && ctx.isControl(from)) {
      const t = String(a.value || '').trim().slice(0, 120);
      if (!t) return null;
      s.prompt = /^who/i.test(t) ? t : 'Who is most likely to ' + t.replace(/\?$/, '') + '?';
      s.votes = {};
      return { state: s };
    }
    if (a.type === 'skip' && s.phase === 'voting' && ctx.isControl(from)) { newPrompt(s); return { state: s }; }
    if (a.type === 'moveOn' && s.phase === 'voting' && ctx.isControl(from) && Object.keys(s.votes).length) return { state: s, scores: toReveal(s) };
    if (a.type === 'next' && s.phase === 'reveal' && ctx.isControl(from)) {
      s.round++;
      if (s.round >= s.rounds) { s.phase = 'over'; return { state: s }; }
      newPrompt(s);
      return { state: s };
    }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    if (s.phase === 'voting' && Object.keys(s.votes).length && ctx.players.every((p) => s.votes[p.id])) return { state: s, scores: toReveal(s) };
    return null;
  },

  view(v) {
    const { s, me, control, player } = v;
    norm(s);
    const head = `<div class="roundinfo">Question ${Math.min(s.round + 1, s.rounds)} of ${s.rounds}</div>`;
    const qBox = `<div class="bigq">${esc(s.prompt)}</div>`;

    if (s.phase === 'over') {
      return `<h2 class="center">That's everyone roasted! 👉</h2><p class="center muted">Points went to people who voted with the crowd.</p>` +
        scoreList(v.allPlayers, v.points, 'Most Likely To scores') +
        (control ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : '');
    }

    if (s.phase === 'voting') {
      const mine = me ? s.votes[me] : null;
      const buttons = me ? `<div class="vote-grid">${v.players.map((p) => `<button class="votebtn ${mine === p.id ? 'picked' : ''}" ${act('vote', { pid: p.id })}><span class="av">${esc(p.avatar)}</span>${esc(p.name)}${p.id === me ? ' <small>(you!)</small>' : ''}</button>`).join('')}</div>
        ${mine ? `<p class="center good">🤫 Your vote is secret. You can still change it.</p>` : '<p class="center muted">Tap a person. Your vote stays secret until the reveal.</p>'}` : '';
      const chips = `<div class="answered">${v.players.map((p) => `<span class="chip ${s.votes[p.id] ? 'in' : ''}" title="${esc(p.name)}">${esc(p.avatar)}</span>`).join('')}</div>`;
      const tools = control ? `<div class="row">
          <button class="small ghost" ${act('skip')}>Skip this one</button>
          ${Object.keys(s.votes).length ? `<button class="small ghost" ${act('moveOn')}>Reveal now</button>` : ''}</div>
        <details class="own"><summary>Write your own question</summary><div class="solve" data-enter=".go">
          <input id="own-${s.round}" maxlength="120" autocomplete="off" placeholder="…eat dessert first"><button class="go" data-act="own" data-input="own-${s.round}">Use it</button></div></details>` : '';
      return head + qBox + buttons + chips + tools;
    }

    // reveal
    const { counts, winners } = tally(s);
    const rows = Object.keys(counts).sort((a, b) => counts[b] - counts[a]).map((pid) => {
      const voters = Object.entries(s.votes).filter(([, t]) => t === pid).map(([vid]) => player(vid)).filter(Boolean);
      const total = Object.keys(s.votes).length || 1;
      return `<div class="likely-row ${winners.includes(pid) ? 'top' : ''}">
        <div class="lname">${winners.includes(pid) ? '👑 ' : ''}${who(player(pid))}</div>
        <div class="rbar"><i style="width:${(100 * counts[pid]) / total}%"></i></div>
        <div class="lvoters">${voters.map((p) => `<span title="${esc(p.name)}">${esc(p.avatar)}</span>`).join('')}</div></div>`;
    }).join('');
    const names = winners.map((pid) => who(player(pid))).join(' and ');
    return head + qBox + `<div class="result good">${winners.length > 1 ? "It's a tie: " : 'The room says: '}${names}!</div>` +
      `<div class="card">${rows}</div><p class="center muted">+${CROWD_PTS} for everyone who voted with the crowd</p>` +
      (control ? `<button class="big primary" ${act('next')}>${s.round + 1 >= s.rounds ? 'See final scores' : 'Next question'}</button>` : `<p class="muted center">Waiting for the next question…</p>`);
  },
};
