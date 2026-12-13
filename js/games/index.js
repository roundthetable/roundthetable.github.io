import './dieface.js';
// Game registry. To add a game: write a module with the same shape as these
// (id, name, emoji, blurb, minPlayers, setup, init, reduce, tick?, view, local?) and add it here.
import hangman from './hangman.js';
import questionNight from './question-night.js';
import trivia from './trivia.js';
import fib from './fib.js';
import likely from './likely.js';
import solitaire from './solitaire.js';
import farkle from './farkle.js';
import nerts from './nerts.js';
import telephone from './telephone.js'; import crowns from './crowns.js'; import puzzle from './puzzle.js'; import shed from './shed.js'; import yacht from './yacht.js'; import derby from './derby.js'; import tripoli from './tripoli.js'; import holdem from './holdem.js'; import blackjack from './blackjack.js'; import mahjong from './mahjong.js'; import lastcard from './lastcard.js'; import crazy8 from './crazy8.js'; import casino from './casino.js'; import pair from './pair.js'; import hunt from './hunt.js';

export const GAMES = [questionNight, derby, fib, pair, likely, telephone, puzzle, hunt, trivia, farkle, yacht, crowns, lastcard, crazy8, casino, tripoli, holdem, blackjack, mahjong, shed, solitaire, nerts, hangman];
export const getGame = (id) => GAMES.find((g) => g.id === id);
