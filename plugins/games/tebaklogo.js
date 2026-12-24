import { startQuizGame } from '../../lib/quizGame.js';

async function handle(sock, messageInfo) {
  await startQuizGame(sock, messageInfo, {
    file: 'tebaklogo.json',
    title: 'Tebak Logo',
    hadiah: 20,
    format: (item) => ({
      prompt: `🏷️ *TEBAK LOGO* (${item.type || 'Brand'})\n\n${item.deskripsi ? `_${item.deskripsi}_\n` : ''}Tebak nama logo di atas!`,
      answer: item.jawaban,
      imageUrl: item.img,
    }),
  });
}

export default {
  handle,
  Commands: ['tebaklogo'],
  OnlyPremium: false,
  OnlyOwner: false,
};
