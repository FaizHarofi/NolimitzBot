import { startQuizGame } from '../../lib/quizGame.js';

async function handle(sock, messageInfo) {
  await startQuizGame(sock, messageInfo, {
    file: 'asahotak.json',
    title: 'Asah Otak',
    hadiah: 15,
    format: (item) => ({
      prompt: `🧠 *ASAH OTAK*\n\n${item.soal}`,
      answer: item.jawaban,
    }),
  });
}

export default {
  handle,
  Commands: ['asahotak'],
  OnlyPremium: false,
  OnlyOwner: false,
};
