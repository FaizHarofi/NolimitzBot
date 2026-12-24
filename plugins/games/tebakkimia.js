import { startQuizGame } from '../../lib/quizGame.js';

async function handle(sock, messageInfo) {
  await startQuizGame(sock, messageInfo, {
    file: 'tebakkimia.json',
    title: 'Tebak Kimia',
    hadiah: 20,
    format: (item) => ({
      prompt: `⚗️ *TEBAK KIMIA*\n\nApa nama unsur kimia untuk lambang *${item.lambang}*?`,
      answer: item.unsur,
    }),
  });
}

export default {
  handle,
  Commands: ['tebakkimia'],
  OnlyPremium: false,
  OnlyOwner: false,
};
