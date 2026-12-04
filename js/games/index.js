// Game registry. To add a game: write a module with the same shape as these
// (id, name, emoji, blurb, minPlayers, setup, init, reduce, tick?, view) and add it here.
import hangman from './hangman.js';
import questionNight from './question-night.js';
import trivia from './trivia.js';

export const GAMES = [questionNight, trivia, hangman];
export const getGame = (id) => GAMES.find((g) => g.id === id);
