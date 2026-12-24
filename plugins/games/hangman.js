import { loadQuestions } from '../../lib/quizGame.js';
import { findUser, updateUser } from '../../lib/users.js';

export const hangmanSessions = new Map();

const GALLOWS = [
  '```\n  +---+\n  |   |\n      |\n      |\n      |\n      |\n=========```',
  '```\n  +---+\n  |   |\n  O   |\n      |\n      |\n      |\n=========```',
  '```\n  +---+\n  |   |\n  O   |\n  |   |\n      |\n      |\n=========```',
  '```\n  +---+\n  |   |\n  O   |\n /|   |\n      |\n      |\n=========```',
  '```\n  +---+\n  |   |\n  O   |\n /|\\  |\n      |\n      |\n=========```',
  '```\n  +---+\n  |   |\n  O   |\n /|\\  |\n /    |\n      |\n=========```',
  '```\n  +---+\n  |   |\n  O   |\n /|\\  |\n / \\  |\n      |\n=========```',
];

export function renderHangmanBoard(session) {
  const masked = session.word
    .split('')
    .map((ch) => (ch === ' ' ? '  ' : session.guessed.has(ch) ? ch.toUpperCase() : '_'))
    .join(' ');
  const tried = Array.from(session.guessed).sort().join(', ').toUpperCase() || '-';
  return (
    `🪢 *HANGMAN*\n` +
    `${GALLOWS[session.wrong]}\n` +
    `Kata: \`${masked}\`\n` +
    `Petunjuk: _${session.clue}_\n` +
    `Kesalahan: *${session.wrong}/6*\n` +
    `Huruf dicoba: ${tried}\n\n` +
    `_Kirim 1 huruf (a-z) atau ketik kata lengkap, atau ketik *nyerah*._`
  );
}

async function handle(sock, messageInfo) {
  const { remoteJid, message } = messageInfo;

  if (hangmanSessions.has(remoteJid)) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Masih ada permainan Hangman yang berlangsung di chat ini!' },
      { quoted: message }
    );
  }

  const list = loadQuestions('susunkata.json').filter(
    (item) => item?.jawaban && /^[a-z]+$/i.test(item.jawaban.trim()) && item.jawaban.trim().length >= 4
  );
  const picked = list[Math.floor(Math.random() * list.length)];
  const word = picked.jawaban.trim().toLowerCase();

  const timer = setTimeout(async () => {
    const s = hangmanSessions.get(remoteJid);
    if (!s) return;
    hangmanSessions.delete(remoteJid);
    await sock
      .sendMessage(remoteJid, { text: `⏰ Waktu Hangman habis! Jawabannya adalah *${s.word.toUpperCase()}*.` })
      .catch(() => {});
  }, 120 * 1000);

  const session = {
    word,
    clue: picked.tipe || 'Kata',
    guessed: new Set(),
    wrong: 0,
    hadiah: 25,
    timer,
  };
  hangmanSessions.set(remoteJid, session);

  await sock.sendMessage(remoteJid, { text: renderHangmanBoard(session) }, { quoted: message });
}

export async function processHangmanGuess(sock, messageInfo) {
  const { remoteJid, fullText, message, senderLid } = messageInfo;
  const session = hangmanSessions.get(remoteJid);
  if (!session) return true;

  const text = String(fullText || '').trim().toLowerCase();
  if (!text) return true;

  if (text === 'nyerah') {
    clearTimeout(session.timer);
    hangmanSessions.delete(remoteJid);
    await sock.sendMessage(
      remoteJid,
      { text: `🏳️ Menyerah! Jawabannya adalah *${session.word.toUpperCase()}*.` },
      { quoted: message }
    );
    return false;
  }

  if (!/^[a-z]+$/.test(text)) return true;

  if (text.length > 1) {
    if (text === session.word) {
      clearTimeout(session.timer);
      hangmanSessions.delete(remoteJid);
      const user = await findUser(senderLid, 'hangman');
      if (user) {
        await updateUser(senderLid, { money: (user[1].money || 0) + session.hadiah });
      }
      await sock.sendMessage(
        remoteJid,
        { text: `🎉 *MENANG!* Kata: *${session.word.toUpperCase()}*\n🎁 Hadiah: *+${session.hadiah} Money*` },
        { quoted: message }
      );
      return false;
    }
    session.wrong += 1;
  } else {
    if (session.guessed.has(text)) {
      await sock.sendMessage(
        remoteJid,
        { text: `ℹ️ Huruf *${text.toUpperCase()}* sudah pernah ditebak.` },
        { quoted: message }
      );
      return false;
    }
    session.guessed.add(text);
    if (!session.word.includes(text)) {
      session.wrong += 1;
    }
  }

  const allRevealed = session.word.split('').every((ch) => session.guessed.has(ch));
  if (allRevealed) {
    clearTimeout(session.timer);
    hangmanSessions.delete(remoteJid);
    const user = await findUser(senderLid, 'hangman');
    if (user) {
      await updateUser(senderLid, { money: (user[1].money || 0) + session.hadiah });
    }
    await sock.sendMessage(
      remoteJid,
      { text: `🎉 *MENANG!* Kata: *${session.word.toUpperCase()}*\n🎁 Hadiah: *+${session.hadiah} Money*` },
      { quoted: message }
    );
    return false;
  }

  if (session.wrong >= 6) {
    clearTimeout(session.timer);
    hangmanSessions.delete(remoteJid);
    await sock.sendMessage(
      remoteJid,
      { text: `${GALLOWS[6]}\n💀 *KALAH!* Jawabannya adalah *${session.word.toUpperCase()}*.` },
      { quoted: message }
    );
    return false;
  }

  await sock.sendMessage(remoteJid, { text: renderHangmanBoard(session) }, { quoted: message });
  return false;
}

export default {
  handle,
  Commands: ['hangman'],
  OnlyPremium: false,
  OnlyOwner: false,
};
