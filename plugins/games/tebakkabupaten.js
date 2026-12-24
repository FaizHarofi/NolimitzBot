import { startQuizGame } from '../../lib/quizGame.js';

async function handle(sock, messageInfo) {
  await startQuizGame(sock, messageInfo, {
    file: 'tebakkabupaten.json',
    title: 'Tebak Kabupaten',
    hadiah: 20,
    format: (item) => ({
      prompt: `🗺️ *TEBAK KABUPATEN*\n\nTebak nama kabupaten dari gambar di atas!`,
      answer: item.title,
      imageUrl: item.url,
    }),
  });
}

export default {
  handle,
  Commands: ['tebakkabupaten'],
  OnlyPremium: false,
  OnlyOwner: false,
};
