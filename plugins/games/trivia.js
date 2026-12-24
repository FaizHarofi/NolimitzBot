import axios from 'axios';
import { quizSessions, rapikanJawaban } from '../../lib/quizGame.js';
import mess from '../../strings.js';

function decodeHtml(str) {
  return String(str || '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

async function handle(sock, messageInfo) {
  const { remoteJid, message, fullText } = messageInfo;

  if (quizSessions.has(remoteJid)) {
    return await sock.sendMessage(remoteJid, { text: mess.game.isPlaying }, { quoted: message });
  }

  try {
    const res = await axios.get('https://opentdb.com/api.php?amount=1&type=multiple', { timeout: 15000 });
    const q = res.data?.results?.[0];
    if (!q) throw new Error('Soal trivia tidak tersedia');

    const correct = decodeHtml(q.correct_answer);
    const options = [...q.incorrect_answers.map(decodeHtml), correct].sort(() => Math.random() - 0.5);
    const labels = ['A', 'B', 'C', 'D'];
    const correctIdx = options.indexOf(correct);
    const correctLabel = labels[correctIdx];

    const optText = options.map((o, i) => `*${labels[i]}.* ${o}`).join('\n');
    await sock.sendMessage(
      remoteJid,
      {
        text:
          `🌍 *TRIVIA QUIZ* (${decodeHtml(q.category)} | ${q.difficulty})\n\n` +
          `${decodeHtml(q.question)}\n\n${optText}\n\n` +
          `⏱️ Waktu: *60 detik* | 🎁 Hadiah: *20 Money*\n` +
          `_Jawab dengan teks jawaban yang benar atau ketik *nyerah*._`,
      },
      { quoted: message }
    );

    const timer = setTimeout(async () => {
      const active = quizSessions.get(remoteJid);
      if (!active) return;
      quizSessions.delete(remoteJid);
      await sock
        .sendMessage(remoteJid, { text: `⏰ Waktu habis! Jawaban: *${correctLabel}. ${correct}*` })
        .catch(() => {});
    }, 60000);

    quizSessions.set(remoteJid, {
      answer: rapikanJawaban(correct),
      rawAnswer: `${correctLabel}. ${correct}`,
      hadiah: 20,
      command: fullText,
      timer,
      title: 'Trivia Quiz',
    });
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Gagal memuat trivia: ${err?.message || err}` },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: ['trivia'],
  OnlyPremium: false,
  OnlyOwner: false,
};
