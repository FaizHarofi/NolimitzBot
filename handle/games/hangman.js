import { processHangmanGuess } from '../../plugins/games/hangman.js';

async function process(sock, messageInfo) {
  return await processHangmanGuess(sock, messageInfo);
}

export const name = 'Hangman Game';

export default {
  name,
  priority: 10,
  process,
};
