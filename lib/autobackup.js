import config from '../config.js';
import {
  createAndSendTelegramBackup,
  isTelegramConfigured,
  jelaskanErrorTelegram,
} from './telegramBackup.js';
import { STAGE, buildErrorMessage } from './backupErrors.js';
import { resolveSendableJid } from './utils.js';
import { listOwner } from './users.js';
import { logCustom } from './logger.js';

const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;

let initialized = false;
let scheduler = null;
let running = false;
let sudahDiperingatkan = false;

async function laporGagalKeOwner(sock, teks) {
  try {
    const owner = (listOwner() || [])[0];
    if (!owner) return;
    const jid = await resolveSendableJid(sock, owner);
    if (!jid) return;
    await sock.sendMessage(jid, { text: teks });
  } catch (err) {
    console.error(`[AUTO_BACKUP] Gagal melapor ke owner: ${err?.message || err}`);
  }
}

async function runBackup(sock, { type, startLog, successLog }) {
  if (running) {
    console.warn('[AUTO_BACKUP] Siklus sebelumnya masih berjalan - dilewati.');
    return;
  }

  if (!isTelegramConfigured()) {
    console.warn(
      '[AUTO_BACKUP] Dilewati: TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID di config.js masih kosong.',
    );
    if (!sudahDiperingatkan) {
      sudahDiperingatkan = true;
      await laporGagalKeOwner(
        sock,
        [
          '⚠️ *AUTO BACKUP tidak berjalan*',
          '',
          'Auto backup sekarang hanya dikirim ke Telegram, tetapi token / chat id Telegram belum diisi di config.js.',
          '',
          'Ketik *.backuptele* untuk melihat cara mengisinya. Backup manual ke WhatsApp tetap bisa lewat *.backup*.',
        ].join('\n'),
      );
    }
    return;
  }

  running = true;
  console.log(startLog);
  try {
    await createAndSendTelegramBackup({ type });
    console.log(successLog);
    console.log('[AUTO_BACKUP] Backup terkirim ke Telegram');
  } catch (err) {
    const info = jelaskanErrorTelegram(err, STAGE.UPLOAD);
    console.error(`[AUTO_BACKUP] ${info.stage}: ${info.sebab}`);
    logCustom(
      'error',
      `[AUTO_BACKUP][TELEGRAM][${info.stage}] ${info.sebab} | ${info.teknis || '-'}`,
      'ERROR-COMMAND-backuptele.txt',
    );
    await laporGagalKeOwner(sock, buildErrorMessage(info, '❌ *AUTO BACKUP ke Telegram GAGAL*'));
  } finally {
    running = false;
  }
}

function initAutoBackup(sock) {
  if (!config.autobackup) return;
  if (initialized) return;
  initialized = true;

  runBackup(sock, {
    type: 'Startup',
    startLog: '[AUTO_BACKUP] Startup backup started',
    successLog: '[AUTO_BACKUP] Startup backup success',
  });

  scheduler = setInterval(() => {
    runBackup(sock, {
      type: 'Scheduled 4 Hour Backup',
      startLog: '[AUTO_BACKUP] Scheduled backup started',
      successLog: '[AUTO_BACKUP] Scheduled backup success',
    });
  }, FOUR_HOURS_MS);

  if (typeof scheduler.unref === 'function') scheduler.unref();
}

export { initAutoBackup };
