import { startQuizGame } from '../../lib/quizGame.js';

async function handle(sock, messageInfo) {
  await startQuizGame(sock, messageInfo, {
    file: 'susunkata.json',
    title: 'Susun Kata',
    hadiah: 15,
    format: (item) => ({
      prompt: `🔤 *SUSUN KATA*\n\nHuruf: *${item.soal}*\nTipe: _${item.tipe}_`,
      answer: item.jawaban,
    }),
  });
}

export default {
  handle,
  Commands: ['susunkata'],
  OnlyPremium: false,
  OnlyOwner: false,
};
