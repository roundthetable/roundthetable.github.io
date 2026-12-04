import { esc, act, who, shuffle, scoreList } from '../util.js';
import { QUESTION_IDEAS } from '../data/question-ideas.js';

const LETTER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function norm(s) { s.answers = s.answers || {}; s.deal = s.deal || []; s.guesses = s.guesses || []; return s; }
const answerers = (ctx, s) => ctx.players.map((p) => p.id).filter((id) => id !== s.asker);

function toMatching(s) {
  s.deal = shuffle(Object.keys(s.answers));
  s.phase = 'matching';
}
function nextAsker(ctx, s) {
  const ids = ctx.players.map((p) => p.id);
  if (!ids.length) return;
  const i = ids.indexOf(s.asker);
  s.asker = ids[(i + 1) % ids.length];
}
function resetRound(s) { s.phase = 'asking'; s.question = null; s.answers = {}; s.deal = []; s.guesses = []; }

export default {
  id: 'question-night',
  name: 'Question Night',
  emoji: '💬',
  blurb: 'One person asks a question, everyone answers secretly, and the asker guesses who wrote what.',
  minPlayers: 3,
  setup: [
    { key: 'rounds', label: 'How many rounds?', default: 'all', options: [['all', 'Everyone asks once'], ['3', '3'], ['5', '5'], ['10', '10']] },
  ],

  init(ctx, st) {
    const s = { round: 0, rounds: st.rounds === 'all' ? Math.max(1, ctx.players.length) : +st.rounds || 5, asker: ctx.players[0]?.id };
    resetRound(s);
    return s;
  },

  reduce(ctx, s, from, a) {
    norm(s);
    if (a.type === 'ask' && s.phase === 'asking' && from === s.asker) {
      s.question = String(a.value || '').slice(0, 160);
      if (!s.question) return null;
      s.phase = 'answering'; s.answers = {};
      return { state: s };
    }
    if (a.type === 'answer' && s.phase === 'answering' && from !== s.asker) {
      const v = String(a.value || '').slice(0, 160);
      if (!v) return null;
      s.answers[from] = v;
      if (answerers(ctx, s).every((id) => s.answers[id])) toMatching(s);
      return { state: s };
    }
    if (a.type === 'moveOn' && s.phase === 'answering' && (from === s.asker || ctx.isControl(from)) && Object.keys(s.answers).length) {
      toMatching(s);
      return { state: s };
    }
    if (a.type === 'match' && s.phase === 'matching' && from === s.asker) {
      const val = a.value || {};
      const guesses = s.deal.map((_, i) => val['m' + i] || '');
      if (guesses.some((g) => !g)) return null;
      s.guesses = guesses;
      const scores = {};
      s.deal.forEach((owner, i) => {
        if (guesses[i] === owner) scores[s.asker] = (scores[s.asker] || 0) + 10;
        else scores[owner] = (scores[owner] || 0) + 5;
      });
      s.phase = 'reveal';
      return { state: s, scores };
    }
    if (a.type === 'next' && s.phase === 'reveal' && (from === s.asker || ctx.isControl(from))) {
      s.round++;
      if (s.round >= s.rounds) { s.phase = 'over'; return { state: s }; }
      nextAsker(ctx, s); resetRound(s);
      return { state: s };
    }
    return null;
  },

  tick(ctx, s) {
    norm(s);
    if ((s.phase === 'asking' || s.phase === 'matching') && s.asker && !ctx.isOnline(s.asker)) {
      if (s.phase === 'matching') { s.phase = 'reveal'; s.guesses = []; return { state: s }; }
      nextAsker(ctx, s); return { state: s };
    }
    if (s.phase === 'answering') {
      const need = answerers(ctx, s);
      if (Object.keys(s.answers).length && need.every((id) => s.answers[id])) { toMatching(s); return { state: s }; }
    }
    return null;
  },

  view(v) {
    const { s, me, control, player } = v;
    norm(s);
    const asker = player(s.asker);
    const head = `<div class="roundinfo">Round ${Math.min(s.round + 1, s.rounds)} of ${s.rounds} · Asking: ${who(asker)}</div>`;
    const qBox = s.question ? `<div class="bigq">“${esc(s.question)}”</div>` : '';

    if (s.phase === 'over') {
      return `<h2 class="center">That's a wrap! 🎉</h2>` + scoreList(v.allPlayers, v.points, 'Question Night scores') +
        (control ? `<button class="big primary" ${act('core:end')}>Back to game menu</button>` : '');
    }

    if (s.phase === 'asking') {
      if (me === s.asker) {
        return head + `<div class="card">
          <h2>You're asking! 🎤</h2>
          <p class="muted">Ask something where the answers will give people away… or not!</p>
          <textarea id="qn-q-${s.round}" rows="3" maxlength="160" placeholder="Type your question"></textarea>
          <div class="row"><button class="ghost" data-local="fill" data-target="qn-q-${s.round}" data-options="${esc(JSON.stringify(QUESTION_IDEAS))}">💡 Need an idea?</button>
          <button class="primary" data-act="ask" data-input="qn-q-${s.round}">Ask everyone</button></div></div>`;
      }
      return head + `<div class="card center"><p class="wait">🤔 ${who(asker)} is thinking of a question…</p></div>`;
    }

    if (s.phase === 'answering') {
      const list = answerers(v, s);
      const status = `<ul class="status">${list.map((id) => `<li class="${s.answers[id] ? 'done' : ''}">${s.answers[id] ? '✅' : '⌛'} ${who(player(id))}</li>`).join('')}</ul>`;
      let mine = '';
      if (me && me !== s.asker) {
        const has = s.answers[me];
        mine = `<div class="card" data-enter=".go">
          ${has ? `<p class="good">✅ Your answer is in: <b>${esc(has)}</b></p><p class="muted">You can still change it until everyone is done.</p>` : `<h3>Your secret answer</h3>`}
          <textarea id="qn-a-${s.round}" rows="2" maxlength="160" placeholder="Type your answer"></textarea>
          <button class="big primary go" data-act="answer" data-input="qn-a-${s.round}" data-clear>${has ? 'Change my answer' : 'Send answer'}</button></div>`;
      } else if (me === s.asker) {
        const n = Object.keys(s.answers).length;
        mine = `<p class="center muted">Answers are coming in. No peeking at phones! 👀</p>` +
          (n && n < list.length ? `<button class="small ghost" ${act('moveOn')}>Don't wait, go with ${n} answer${n > 1 ? 's' : ''}</button>` : '');
      }
      if (!me && control && Object.keys(s.answers).length) mine += `<button class="small ghost" ${act('moveOn')}>Don't wait for everyone</button>`;
      return head + qBox + status + mine;
    }

    if (s.phase === 'matching') {
      const owners = s.deal;
      if (me === s.asker) {
        return head + qBox + `<div class="card"><h3>Who wrote each answer?</h3>
          ${owners.map((_, i) => `<div class="match"><div class="ans"><span class="lt">${LETTER[i]}</span> ${esc(s.answers[owners[i]])}</div>
            <select name="m${i}" class="qn-m"><option value="">Pick a person…</option>${owners.map((o) => `<option value="${o}">${esc(player(o)?.avatar || '')} ${esc(player(o)?.name || '?')}</option>`).join('')}</select></div>`).join('')}
          <button class="big primary" data-act="match" data-collect=".qn-m" data-required>Lock in my guesses</button></div>`;
      }
      return head + qBox + `<div class="answers">${owners.map((o, i) => `<div class="ans card"><span class="lt">${LETTER[i]}</span> ${esc(s.answers[o])}</div>`).join('')}</div>
        <p class="wait center">🕵️ ${who(asker)} is figuring out who wrote what…</p>`;
    }

    // reveal
    const right = s.deal.filter((o, i) => s.guesses[i] === o).length;
    const rows = s.deal.map((o, i) => {
      const g = s.guesses[i];
      const ok = g === o;
      return `<div class="ans card ${ok ? 'right' : 'wrong'}"><div><span class="lt">${LETTER[i]}</span> ${esc(s.answers[o])}</div>
        <div class="by">${g ? (ok ? `✅ ${who(player(o))}` : `❌ Guessed ${who(player(g))}, it was ${who(player(o))} <small>+5 for fooling</small>`) : `It was ${who(player(o))}`}</div></div>`;
    }).join('');
    const summary = s.guesses.length ? `<div class="result ${right * 2 >= s.deal.length ? 'good' : 'bad'}">${who(asker)} got ${right} of ${s.deal.length} right! +${right * 10}</div>` : '';
    const canNext = me === s.asker || control;
    return head + qBox + summary + `<div class="answers">${rows}</div>` +
      (canNext ? `<button class="big primary" ${act('next')}>${s.round + 1 >= s.rounds ? 'See final scores' : 'Next asker'}</button>` : `<p class="muted center">Waiting for the next round…</p>`);
  },
};
