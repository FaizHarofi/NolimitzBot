import { startQuizGame } from '../../lib/quizGame.js';

async function handle(sock, messageInfo) {
  await startQuizGame(sock, messageInfo, {
    file: 'tekateki.json',
    title: 'Teka-Teki',
    hadiah: 15,
    format: (item) => ({
      prompt: `🧩 *TEKA-TEKI*\n\n${item.soal}`,
      answer: item.jawaban,
    }),
  });
}

export default {
  handle,
  Commands: ['tekateki'],
  OnlyPremium: false,
  OnlyOwner: false,
};
