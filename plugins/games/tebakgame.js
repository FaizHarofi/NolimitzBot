import { startQuizGame } from '../../lib/quizGame.js';

async function handle(sock, messageInfo) {
  await startQuizGame(sock, messageInfo, {
    file: 'tebakgame.json',
    title: 'Tebak Game',
    hadiah: 20,
    format: (item) => ({
      prompt: `🎮 *TEBAK GAME*\n\nTebak nama game dari gambar di atas!`,
      answer: item.jawaban,
      imageUrl: item.img,
    }),
  });
}

export default {
  handle,
  Commands: ['tebakgame'],
  OnlyPremium: false,
  OnlyOwner: false,
};
