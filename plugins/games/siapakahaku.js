import { startQuizGame } from '../../lib/quizGame.js';

async function handle(sock, messageInfo) {
  await startQuizGame(sock, messageInfo, {
    file: 'siapakahaku.json',
    title: 'Siapakah Aku',
    hadiah: 15,
    format: (item) => ({
      prompt: `🕵️ *SIAPAKAH AKU?*\n\n${item.soal}`,
      answer: item.jawaban,
    }),
  });
}

export default {
  handle,
  Commands: ['siapakahaku'],
  OnlyPremium: false,
  OnlyOwner: false,
};
