import fs from 'fs';
import path from 'path';

const FILE_MAP = {
  katabucin: 'katabucin.json',
  katagalau: 'katagalau.json',
  katailham: 'katailham.json',
  renungan: 'renungan.json',
  gombalan: 'gombalan.json',
  quotesjawa: 'quotesjawa.json',
  dilan: 'dilan.json',
  motivasi: 'motivasi.json',
};

const cache = new Map();

function getQuoteList(cmd) {
  const file = FILE_MAP[cmd];
  if (!file) return null;
  if (cache.has(file)) return cache.get(file);
  const data = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'database', 'quotes', file), 'utf-8'));
  cache.set(file, data);
  return data;
}

async function handle(sock, messageInfo) {
  const { remoteJid, message, command } = messageInfo;
  const list = getQuoteList(command);
  if (!Array.isArray(list) || !list.length) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Data quotes tidak tersedia.' },
      { quoted: message }
    );
  }

  const picked = list[Math.floor(Math.random() * list.length)];
  await sock.sendMessage(remoteJid, { text: `💬 ${picked}` }, { quoted: message });
}

export default {
  handle,
  Commands: Object.keys(FILE_MAP),
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
};
