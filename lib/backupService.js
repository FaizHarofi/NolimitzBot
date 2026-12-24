import fs from 'fs';
import moment from 'moment-timezone';
import config from '../config.js';
import { createBackup, resolveSendableJid, sleep } from './utils.js';
import { listOwner } from './users.js';
import { BackupError, STAGE, formatBytes, jelaskanErrorWa } from './backupErrors.js';

const BACKUP_FILENAME = 'nolimitz-backup.zip';
const BACKUP_MIMETYPE = 'application/zip';

const WA_MAX_UPLOAD = 90 * 1024 * 1024;

const MAX_RETRY = 3;
const RETRY_DELAY_MS = [5000, 15000, 30000];

const DELAY_MIN_MS = 5000;
const DELAY_MAX_MS = 12000;
const MAX_TARGETS = 10;

function buildCaption(backup, type) {
  const tanggal = moment.tz('Asia/Jakarta').format('DD/MM/YYYY HH:mm:ss');
  const lines = ['🗄️ *Backup Data*', `📅 Tanggal : ${tanggal}`];
  if (backup?.size) lines.push(`📦 Ukuran : ${backup.size}`);
  lines.push(`🏷️ Jenis : ${type}`);
  return lines.join('\n');
}

function validateBackupFile(filePath) {
  let stats;
  try {
    stats = fs.statSync(filePath);
  } catch (err) {
    throw new BackupError(
      STAGE.CHECK,
      'File backup tidak berhasil dibuat.',
      'Pastikan folder project bisa ditulis dan ruang disk masih cukup.',
      `${err.code || 'ERR'} - ${filePath}`,
    );
  }

  if (stats.size === 0) {
    throw new BackupError(
      STAGE.CHECK,
      'File backup kosong (0 byte).',
      'Proses zip gagal. Jalankan ulang .backup, jika tetap kosong periksa izin folder project.',
      filePath,
    );
  }

  if (stats.size > WA_MAX_UPLOAD) {
    throw new BackupError(
      STAGE.CHECK,
      `Ukuran backup ${formatBytes(stats.size)} melebihi batas aman dokumen WhatsApp (${formatBytes(
        WA_MAX_UPLOAD,
      )}).`,
      'Kosongkan folder tmp/ dan logs/, hapus media besar yang tidak perlu, lalu ulangi. Untuk file besar gunakan *.backuptele*.',
      `size=${stats.size} byte`,
    );
  }

  return stats;
}

async function isRegisteredOnWa(sock, jid) {
  try {
    const result = await sock?.onWhatsApp?.(jid);
    if (!Array.isArray(result)) return true;
    if (result.length === 0) return false;
    return result[0]?.exists !== false;
  } catch {
    return true;
  }
}

async function buildTargets(sock, includeBot) {
  const rawIds = [];
  if (includeBot && config.phone_number_bot) rawIds.push(config.phone_number_bot);
  for (const owner of listOwner() || []) {
    if (owner) rawIds.push(owner);
  }

  const targets = [];
  const invalid = [];

  for (const id of rawIds) {
    const jid = await resolveSendableJid(sock, id);

    if (!jid) {
      invalid.push(`${id} (tidak bisa diubah ke nomor WhatsApp)`);
      continue;
    }
    if (targets.includes(jid)) continue;

    if (!(await isRegisteredOnWa(sock, jid))) {
      invalid.push(`${jid.split('@')[0]} (tidak terdaftar di WhatsApp)`);
      continue;
    }

    targets.push(jid);
  }

  const dibatasi = targets.length > MAX_TARGETS;
  return { targets: dibatasi ? targets.slice(0, MAX_TARGETS) : targets, invalid, dibatasi };
}

function bolehRetry(err) {
  const pesan = String(err?.message || '').toLowerCase();
  return (
    pesan.includes('media upload failed') ||
    pesan.includes('all hosts') ||
    pesan.includes('timed out') ||
    pesan.includes('timeout') ||
    ['ETIMEDOUT', 'ECONNRESET', 'ECONNABORTED', 'EPIPE', 'EAI_AGAIN'].includes(err?.code)
  );
}

async function sendWithRetry(sock, jid, message) {
  let lastErr;

  for (let percobaan = 0; percobaan <= MAX_RETRY; percobaan++) {
    try {
      return await sock.sendMessage(jid, message);
    } catch (err) {
      lastErr = err;
      if (percobaan === MAX_RETRY || !bolehRetry(err)) break;

      const jeda = RETRY_DELAY_MS[percobaan] ?? RETRY_DELAY_MS[RETRY_DELAY_MS.length - 1];
      console.warn(
        `[BACKUP] Upload gagal (${err.message}). Coba ulang ${percobaan + 1}/${MAX_RETRY} dalam ${
          jeda / 1000
        }s`,
      );

      try {
        await sock?.refreshMediaConn?.(true);
      } catch {

      }

      await sleep(jeda);
    }
  }

  throw lastErr;
}

async function createAndSendBackup(sock, options = {}) {
  const { type = 'Manual', includeBot = true } = options;

  let backup;
  try {
    backup = await createBackup();
  } catch (err) {
    const info = jelaskanErrorWa(err, STAGE.BACKUP);
    throw new BackupError(info.stage, info.sebab, info.solusi, info.teknis);
  }

  validateBackupFile(backup.path);

  const { targets, invalid, dibatasi } = await buildTargets(sock, includeBot);

  if (targets.length === 0) {
    throw new BackupError(
      STAGE.TARGET,
      'Tidak ada nomor tujuan yang valid untuk menerima backup.',
      'Periksa DATA_OWNER di config.js - pastikan nomor/LID owner benar dan terdaftar di WhatsApp. File backup tetap tersimpan di server.',
      [`file=${backup.path}`, invalid.length ? `ditolak: ${invalid.join(', ')}` : null]
        .filter(Boolean)
        .join(' | '),
    );
  }

  const message = {
    document: { url: backup.path },
    fileName: BACKUP_FILENAME,
    mimetype: BACKUP_MIMETYPE,
    caption: buildCaption(backup, type),
  };

  const terkirim = [];
  const gagal = [];

  for (let i = 0; i < targets.length; i++) {
    const jid = targets[i];

    if (i > 0) {
      const jeda = Math.floor(Math.random() * (DELAY_MAX_MS - DELAY_MIN_MS)) + DELAY_MIN_MS;
      await sleep(jeda);
    }

    try {
      await sendWithRetry(sock, jid, message);
      terkirim.push(jid);
    } catch (err) {
      const info = jelaskanErrorWa(err, STAGE.UPLOAD);
      gagal.push({ jid, ...info });
      console.error(`[BACKUP] Gagal kirim ke ${jid}: ${info.sebab}`);
    }
  }

  if (terkirim.length === 0) {
    const utama = gagal[0];
    throw new BackupError(
      utama?.stage || STAGE.UPLOAD,
      utama?.sebab || 'Backup gagal terkirim ke semua nomor tujuan.',
      utama?.solusi || 'Ulangi .backup saat koneksi stabil. File backup tetap tersimpan di server.',
      [utama?.teknis, `file=${backup.path}`].filter(Boolean).join(' | '),
    );
  }

  return { backup, terkirim, gagal, invalid, dibatasi };
}

export { createAndSendBackup, validateBackupFile, WA_MAX_UPLOAD };
