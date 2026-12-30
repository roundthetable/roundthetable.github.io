import './dieface.js';
// Game registry. To add a game: write a module with the same shape as these
// (id, name, emoji, blurb, minPlayers, setup, init, reduce, tick?, view, local?) and add it here.
import hangman from './hangman.js';
import bingo from './bingo.js';
import questionNight from './question-night.js';
import trivia from './trivia.js';
import fib from './fib.js';
import likely from './likely.js';
import solitaire from './solitaire.js';
import farkle from './farkle.js';
import nerts from './nerts.js';
import telephone from './telephone.js'; import crowns from './crowns.js'; import puzzle from './puzzle.js'; import shed from './shed.js'; import yacht from './yacht.js'; import derby from './derby.js'; import tripoli from './tripoli.js'; import holdem from './holdem.js'; import blackjack from './blackjack.js'; import mahjong from './mahjong.js'; import lastcard from './lastcard.js'; import crazy8 from './crazy8.js'; import casino from './casino.js'; import pair from './pair.js'; import hunt from './hunt.js'; import dutch from './dutch.js'; import chess from './chess.js'; import checkers from './checkers.js'; import uffda from './uffda.js'; import stick from './stick.js'; import flick from './flick.js';

export const GAMES = [questionNight, stick, flick, uffda, bingo, derby, fib, pair, likely, telephone, puzzle, hunt, trivia, farkle, yacht, crowns, lastcard, crazy8, casino, tripoli, holdem, blackjack, mahjong, shed, solitaire, nerts, dutch, chess, checkers, hangman];
export const getGame = (id) => GAMES.find((g) => g.id === id);
// Sections for the game menu on the TV. A new game not listed here still shows up, under "More games".
export const SECTIONS = [
  ['🎉', 'Party & guessing', ['question-night', 'uffda', 'bingo', 'fib', 'pair', 'likely', 'telephone', 'trivia', 'hangman']],
  ['🧩', 'Puzzles & action', ['stick', 'flick', 'derby', 'puzzle', 'hunt']],
  ['🎲', 'Dice & tiles', ['farkle', 'yacht', 'mahjong']],
  ['♟️', 'Board games (2 players)', ['chess', 'checkers']],
  ['🃏', 'Cards', ['crowns', 'lastcard', 'crazy8', 'casino', 'tripoli', 'holdem', 'blackjack', 'shed', 'solitaire', 'nerts', 'dutch']],
];
export function gameSections() {
  const used = new Set();
  const out = SECTIONS.map(([emoji, name, ids]) => ({ emoji, name, games: ids.map(getGame).filter(Boolean).filter((g) => used.add(g.id)) }));
  const rest = GAMES.filter((g) => !used.has(g.id));
  if (rest.length) out.push({ emoji: '✨', name: 'More games', games: rest });
  return out.filter((s) => s.games.length);
}
