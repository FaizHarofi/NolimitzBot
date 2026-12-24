import fs from 'fs';
import path from 'path';
import axios from 'axios';
import mess from '../strings.js';
import { findUser, updateUser } from './users.js';

const sessions = new Map();
const questionCache = new Map();
const WAKTU_GAMES = 60;

function rapikanJawaban(teks) {
  return String(teks || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function loadQuestions(fileName) {
  if (questionCache.has(fileName)) return questionCache.get(fileName);
  const filePath = path.join(process.cwd(), 'database', 'games', fileName);
  const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  questionCache.set(fileName, data);
  return data;
}

function makeHint(answer) {
  const words = String(answer || '').split(' ');
  return words
    .map((w) =>
      w
        .split('')
        .map((ch, idx) => (idx === 0 || idx === w.length - 1 || !/[a-z0-9]/i.test(ch) ? ch : '_'))
        .join('')
    )
    .join(' ');
}

export async function startQuizGame(sock, messageInfo, opts) {
  const { remoteJid, message, fullText } = messageInfo;

  if (sessions.has(remoteJid)) {
    return await sock.sendMessage(remoteJid, { text: mess.game.isPlaying }, { quoted: message });
  }

  const list = loadQuestions(opts.file);
  if (!Array.isArray(list) || !list.length) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ _Bank soal tidak tersedia._' },
      { quoted: message }
    );
  }

  const item = list[Math.floor(Math.random() * list.length)];
  const parsed = opts.format(item);
  if (!parsed?.answer) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ _Soal tidak valid, silakan coba lagi._' },
      { quoted: message }
    );
  }

  const hadiah = opts.hadiah ?? 15;
  const caption =
    `${parsed.prompt}\n\n` +
    `⏱️ Waktu: *${WAKTU_GAMES} detik*\n` +
    `🎁 Hadiah: *${hadiah} Money*\n` +
    `_Ketik *hint* untuk bantuan atau *nyerah* untuk menyerah._`;

  if (parsed.imageUrl) {
    try {
      const res = await axios.get(parsed.imageUrl, { responseType: 'arraybuffer', timeout: 15000 });
      await sock.sendMessage(
        remoteJid,
        { image: Buffer.from(res.data), caption },
        { quoted: message }
      );
    } catch {
      return await sock.sendMessage(
        remoteJid,
        { text: '⚠️ _Gagal memuat gambar soal, silakan ulangi._' },
        { quoted: message }
      );
    }
  } else {
    await sock.sendMessage(remoteJid, { text: caption }, { quoted: message });
  }

  const timer = setTimeout(async () => {
    const active = sessions.get(remoteJid);
    if (!active) return;
    sessions.delete(remoteJid);
    const timeoutText = (mess.game_handler?.waktu_habis || '⏰ Waktu habis! Jawaban: *@answer*')
      .replace('@answer', active.rawAnswer);
    await sock.sendMessage(remoteJid, { text: timeoutText }).catch(() => {});
  }, WAKTU_GAMES * 1000);

  sessions.set(remoteJid, {
    answer: rapikanJawaban(parsed.answer),
    rawAnswer: parsed.answer,
    hadiah,
    command: fullText,
    timer,
    title: opts.title,
  });
}

export async function handleQuizReply(sock, messageInfo) {
  const { remoteJid, fullText, message, senderLid } = messageInfo;
  const active = sessions.get(remoteJid);
  if (!active) return true;

  const teks = rapikanJawaban(fullText);
  if (!teks) return true;

  if (teks === 'nyerah' || teks.includes('nyerah')) {
    clearTimeout(active.timer);
    sessions.delete(remoteJid);
    const msg = (mess.game_handler?.menyerah || '🏳️ Menyerah! Jawaban: *@answer*')
      .replace('@answer', active.rawAnswer)
      .replace('@command', active.command || '');
    await sock.sendMessage(remoteJid, { text: msg }, { quoted: message });
    return false;
  }

  if (teks === 'hint') {
    await sock.sendMessage(
      remoteJid,
      { text: `💡 *Hint:* \`${makeHint(active.rawAnswer)}\`` },
      { quoted: message }
    );
    return false;
  }

  if (teks === active.answer) {
    clearTimeout(active.timer);
    sessions.delete(remoteJid);

    const user = await findUser(senderLid, active.title || 'quiz game');
    if (user) {
      const [, userData] = user;
      await updateUser(senderLid, { money: (userData.money || 0) + active.hadiah });
    }

    await sock.sendMessage(
      remoteJid,
      {
        text: `🎉 *Benar!* (${active.title})\nJawaban: *${active.rawAnswer}*\n🎁 Hadiah: *+${active.hadiah} Money*`,
      },
      { quoted: message }
    );
    return false;
  }

  return true;
}

export { sessions as quizSessions, rapikanJawaban, loadQuestions };
