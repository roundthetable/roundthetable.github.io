// Game registry. To add a game: write a module with the same shape as these
// (id, name, emoji, blurb, minPlayers, setup, init, reduce, tick?, view, local?) and add it here.
import hangman from './hangman.js';
import questionNight from './question-night.js';
import trivia from './trivia.js';
import fib from './fib.js';
import likely from './likely.js';
import solitaire from './solitaire.js';

export const GAMES = [questionNight, fib, likely, trivia, solitaire, hangman];
export const getGame = (id) => GAMES.find((g) => g.id === id);
