import chalk from 'chalk';
import config from '../config.js';
import { logLine } from './errorLogger.js';

const FILE_LOG = 'jejak-chat.log';

function jejakAktif() {
  if (config.trace_chat === true) return true;
  if (config.trace_chat === false) return false;
  return config.mode === 'development';
}

function potong(teks, maks = 40) {
  const satuBaris = String(teks ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!satuBaris) return '';
  return satuBaris.length > maks ? `${satuBaris.slice(0, maks)}...` : satuBaris;
}

function pendekkanJid(jid) {
  if (!jid) return '-';
  const [nomor, domain] = String(jid).split('@');
  if (!domain) return jid;
  const ringkas = nomor.length > 12 ? `${nomor.slice(0, 6)}..${nomor.slice(-4)}` : nomor;
  return `${ringkas}@${domain}`;
}

function teksMentah(message) {
  const isi = message?.message || {};
  const dalam = isi.ephemeralMessage?.message || isi.viewOnceMessage?.message || isi;
  return (
    dalam.conversation ||
    dalam.extendedTextMessage?.text ||
    dalam.imageMessage?.caption ||
    dalam.videoMessage?.caption ||
    dalam.documentMessage?.caption ||
    (dalam.stickerMessage ? '[stiker]' : '') ||
    (dalam.audioMessage ? '[audio]' : '') ||
    (dalam.imageMessage ? '[gambar]' : '') ||
    (dalam.videoMessage ? '[video]' : '') ||
    ''
  );
}

function ringkas(info = {}) {
  const nama = info.pushName || info.sender || '-';
  const chat = pendekkanJid(info.remoteJid);
  const teks = potong(info.fullText ?? info.teks ?? '');
  const id = String(info.id || '-').slice(0, 8);
  return `${nama} @ ${chat}${teks ? ` | "${teks}"` : ''} | id:${id}`;
}

function tulis(label, warna, isi) {
  if (!jejakAktif()) return;
  console.log(warna(`${label} ${isi}`));
  try {
    logLine(FILE_LOG, `${label} ${isi}`);
  } catch {

  }
}

function chatMasuk(info) {
  tulis('[CHAT MASUK]   ', chalk.cyan, ringkas(info));
}

function chatBerhenti(tahap, alasan, info) {
  tulis(
    '[CHAT BERHENTI]',
    chalk.yellow,
    `${tahap}${alasan ? ` - ${alasan}` : ''} | ${ringkas(info)}`,
  );
}

function chatSelesai(tahap, info) {
  tulis('[CHAT SELESAI] ', chalk.green, `${tahap} | ${ringkas(info)}`);
}

function chatTahap(tahap, info) {
  tulis('[CHAT LANJUT]  ', chalk.gray, `${tahap} | ${ringkas(info)}`);
}

function chatError(tahap, error, info) {
  const isi = `[CHAT ERROR]    ${tahap} - ${error?.message || error} | ${ringkas(info)}`;
  console.log(chalk.redBright(isi));
  try {
    logLine(FILE_LOG, isi);
  } catch {

  }
}

export {
  jejakAktif,
  chatMasuk,
  chatBerhenti,
  chatSelesai,
  chatTahap,
  chatError,
  teksMentah,
  pendekkanJid,
  potong,
};
