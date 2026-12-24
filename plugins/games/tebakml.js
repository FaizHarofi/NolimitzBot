import { startQuizGame } from '../../lib/quizGame.js';

async function handle(sock, messageInfo) {
  await startQuizGame(sock, messageInfo, {
    file: 'tebakanml.json',
    title: 'Tebak Hero ML',
    hadiah: 20,
    format: (item) => ({
      prompt: `⚔️ *TEBAK HERO MOBILE LEGENDS*\n\n${item.soal}`,
      answer: item.jawaban,
    }),
  });
}

export default {
  handle,
  Commands: ['tebakml', 'tebakanml'],
  OnlyPremium: false,
  OnlyOwner: false,
};
