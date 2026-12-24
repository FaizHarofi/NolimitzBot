import { startQuizGame } from '../../lib/quizGame.js';

async function handle(sock, messageInfo) {
  await startQuizGame(sock, messageInfo, {
    file: 'tebaktebakan.json',
    title: 'Tebak-Tebakan',
    hadiah: 15,
    format: (item) => ({
      prompt: `❓ *TEBAK-TEBAKAN*\n\n${item.soal}`,
      answer: item.jawaban,
    }),
  });
}

export default {
  handle,
  Commands: ['tebaktebakan'],
  OnlyPremium: false,
  OnlyOwner: false,
};
