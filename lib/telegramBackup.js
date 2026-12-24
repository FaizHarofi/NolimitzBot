import FormData from 'form-data';
import fs from 'fs';
import axios from 'axios';
import moment from 'moment-timezone';
import config from '../config.js';
import { createBackup } from './utils.js';
import { BackupError, STAGE, formatBytes, jelaskanErrorUmum } from './backupErrors.js';

const BACKUP_FILENAME = 'nolimitz-backup.zip';

function namaFileBackup() {
  const nomor = String(global.phone_number_bot || config.phone_number_bot || '').replace(/\D/g, '');
  return nomor ? BACKUP_FILENAME.replace(/\.zip$/, `-${nomor}.zip`) : BACKUP_FILENAME;
}

const TELEGRAM_MAX_UPLOAD = 50 * 1024 * 1024;

const BOT_CEK_ID = '@Get_myidrobot';

function getTelegramConfig(override = {}) {
  const token = String(override.token || config.TELEGRAM?.token || '').trim();
  const chatId = String(override.chatId || config.TELEGRAM?.chat_id || '').trim();
  return { token, chatId };
}

function isTelegramConfigured(override = {}) {
  const { token, chatId } = getTelegramConfig(override);
  return Boolean(token && chatId);
}

function panduanSetup(perintah = '.backuptele') {
  return `⚠️ *Backup Telegram belum dikonfigurasi*

Cukup 3 langkah, semuanya di aplikasi Telegram:

*1. Buat bot & ambil token*
Buka Telegram, cari *@BotFather*, ketik /newbot lalu ikuti instruksinya. BotFather akan memberi *token*, contoh:
\`123456789:AAE-xxxxxxxxxxxxxxxxxxxxxxxxxx\`
Setelah itu buka bot yang baru dibuat dan klik *Start*, supaya bot boleh mengirim file ke kamu.

*2. Ambil ID kamu*
Buka Telegram, cari *${BOT_CEK_ID}*, lalu klik *Start*. ID kamu langsung tampil di sana.

*3. Simpan di config.js*
\`\`\`
const TELEGRAM_BOT_TOKEN = 'token_kamu';
const TELEGRAM_CHAT_ID   = 'id_kamu';
\`\`\`
Restart bot, lalu ketik *${perintah}*

_Mau backup dikirim ke grup Telegram? Masukkan botmu ke grup, lalu ketik *${perintah} id* dan ikuti petunjuknya._`;
}

function isTokenValid(token) {
  return /^\d+:[\w-]{30,}$/.test(String(token || '').trim());
}

async function cariChatId(token, { tungguDetik = 0 } = {}) {
  const api = `https://api.telegram.org/bot${token}`;

  const { data: me } = await axios.get(`${api}/getMe`, { timeout: 20000 });

  const { data } = await axios.get(`${api}/getUpdates`, {
    params: { limit: 100, timeout: tungguDetik },
    timeout: 20000 + tungguDetik * 1000,
  });

  const chats = new Map();
  for (const update of data?.result ?? []) {
    const sumber =
      update.message ||
      update.edited_message ||
      update.channel_post ||
      update.edited_channel_post ||
      update.my_chat_member ||
      update.chat_member;
    const chat = sumber?.chat;
    if (!chat?.id) continue;

    const nama =
      chat.title ||
      [chat.first_name, chat.last_name].filter(Boolean).join(' ') ||
      (chat.username ? `@${chat.username}` : 'Tanpa nama');
    chats.set(chat.id, { id: chat.id, type: chat.type, nama });
  }

  return { bot: me?.result ?? null, chats: [...chats.values()] };
}

function validateTelegramConfig(token, chatId) {
  if (!isTokenValid(token)) {
    throw new BackupError(
      STAGE.CONFIG,
      'Format token bot Telegram tidak valid.',
      'Token harus berbentuk `angka:huruf-acak`, contoh 123456789:AAE-xxxxxxxxxxxxxxxx. Salin ulang dari @BotFather ke TELEGRAM_BOT_TOKEN di config.js.',
      `token diawali "${token.slice(0, 12)}..." (${token.length} karakter)`,
    );
  }

  if (!/^-?\d+$/.test(chatId)) {
    throw new BackupError(
      STAGE.CONFIG,
      `TELEGRAM_CHAT_ID "${chatId}" bukan angka.`,
      `Chat ID harus berupa angka (grup diawali tanda minus). Buka Telegram, cari ${BOT_CEK_ID}, klik Start - ID kamu tampil di sana.`,
    );
  }
}

async function verifyTelegramAccess(token, chatId) {
  const { data } = await axios.get(`https://api.telegram.org/bot${token}/getChat`, {
    params: { chat_id: chatId },
    timeout: 20000,
  });

  if (!data?.ok) {
    throw new BackupError(
      STAGE.CONFIG,
      data?.description || 'Telegram menolak permintaan tanpa keterangan.',
      'Periksa kembali token dan chat id di config.js.',
      JSON.stringify(data).slice(0, 300),
    );
  }

  return data.result;
}

function jelaskanErrorTelegram(err, stage) {
  if (err instanceof BackupError) {
    return { stage: err.stage, sebab: err.sebab, solusi: err.solusi, teknis: err.teknis };
  }

  const status = err?.response?.status;
  const description = err?.response?.data?.description || '';
  const desc = description.toLowerCase();
  const teknis = [status && `HTTP ${status}`, err?.code, description || err?.message]
    .filter(Boolean)
    .join(' - ');

  if (status === 401 || desc.includes('unauthorized')) {
    return {
      stage,
      sebab: 'Token bot Telegram ditolak (tidak valid / sudah dicabut).',
      solusi:
        'Buka @BotFather -> /mybots -> pilih bot -> API Token, lalu salin ulang token ke TELEGRAM_BOT_TOKEN di config.js.',
      teknis,
    };
  }

  if (desc.includes('chat not found')) {
    return {
      stage,
      sebab: 'Chat ID tidak ditemukan oleh bot.',
      solusi:
        `Pastikan TELEGRAM_CHAT_ID benar (cek di ${BOT_CEK_ID}), dan kamu sudah pernah menekan /start di bot tersebut. Untuk grup, bot harus sudah ditambahkan ke grup dan ID grup diawali tanda minus (-).`,
      teknis,
    };
  }

  if (desc.includes('bot was blocked') || desc.includes("bot can't initiate")) {
    return {
      stage,
      sebab: 'Bot diblokir atau belum pernah kamu ajak chat.',
      solusi: 'Buka chat bot di Telegram, tekan Unblock / Start, lalu ulangi .backuptele',
      teknis,
    };
  }

  if (status === 403 || desc.includes('not enough rights') || desc.includes('forbidden')) {
    return {
      stage,
      sebab: 'Bot tidak punya izin mengirim file ke chat/grup tujuan.',
      solusi: 'Jadikan bot anggota chat tujuan (untuk channel, jadikan admin).',
      teknis,
    };
  }

  if (status === 413 || desc.includes('too large') || desc.includes('entity too large')) {
    return {
      stage,
      sebab: `File backup melebihi batas upload Telegram (${formatBytes(TELEGRAM_MAX_UPLOAD)}).`,
      solusi:
        'Kecilkan ukuran project: kosongkan folder tmp/ dan logs/, hapus file media besar yang tidak perlu.',
      teknis,
    };
  }

  if (status === 409) {
    return {
      stage,
      sebab: 'Bot Telegram ini sedang dipakai program lain yang membaca pesannya (webhook / bot lain).',
      solusi:
        `Chat ID tidak bisa dicari otomatis untuk bot ini. Buat bot baru khusus backup lewat @BotFather, atau buka ${BOT_CEK_ID} di Telegram lalu klik Start untuk melihat ID akunmu.`,
      teknis,
    };
  }

  if (status === 429 || desc.includes('too many requests')) {
    const retry = err?.response?.data?.parameters?.retry_after;
    return {
      stage,
      sebab: 'Terkena limit Telegram (terlalu sering mengirim).',
      solusi: retry
        ? `Tunggu ${retry} detik lalu coba lagi.`
        : 'Tunggu beberapa menit lalu coba lagi.',
      teknis,
    };
  }

  if (status === 404) {
    return {
      stage,
      sebab: 'Endpoint Telegram tidak ditemukan - biasanya karena format token salah.',
      solusi:
        'Token harus berbentuk `angka:huruf-acak`, contoh 123456789:AAE-xxxxxxxx. Salin ulang dari @BotFather.',
      teknis,
    };
  }

  if (status >= 500) {
    return {
      stage,
      sebab: 'Server Telegram sedang bermasalah.',
      solusi: 'Bukan kesalahan konfigurasi. Tunggu beberapa menit lalu ulangi .backuptele',
      teknis,
    };
  }

  const umum = jelaskanErrorUmum(err, stage, teknis);
  if (umum) {
    if (err?.code === 'ENOTFOUND' || err?.code === 'EAI_AGAIN') {
      umum.sebab = 'Server tidak bisa menghubungi api.telegram.org (DNS gagal / tidak ada internet).';
      umum.solusi = 'Cek koneksi internet server. Jika Telegram diblokir provider, gunakan VPN/proxy.';
    }
    return umum;
  }

  return {
    stage,
    sebab: err?.message || 'Terjadi kesalahan yang tidak dikenali.',
    solusi: 'Lihat detail teknis di bawah, atau cek log ERROR-COMMAND-backuptele.txt',
    teknis,
  };
}

function buildCaption(backup, type = 'Manual') {
  const tanggal = moment.tz('Asia/Jakarta').format('DD/MM/YYYY HH:mm:ss');
  const lines = ['🗄️ *Backup Data (Telegram)*', `📅 Tanggal : ${tanggal}`];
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
      'Proses zip gagal. Jalankan ulang .backuptele, jika tetap kosong periksa izin folder project.',
      filePath,
    );
  }

  if (stats.size > TELEGRAM_MAX_UPLOAD) {
    throw new BackupError(
      STAGE.CHECK,
      `Ukuran backup ${formatBytes(stats.size)} melebihi batas upload Telegram (${formatBytes(
        TELEGRAM_MAX_UPLOAD,
      )}).`,
      'Kosongkan folder tmp/ dan logs/, hapus file media besar yang tidak perlu, lalu ulangi.',
      `size=${stats.size} byte`,
    );
  }

  return stats;
}

async function sendToTelegram(token, chatId, filePath, caption) {
  const form = new FormData();
  form.append('chat_id', chatId);
  form.append('caption', caption);
  form.append('parse_mode', 'Markdown');
  form.append('document', fs.createReadStream(filePath), { filename: namaFileBackup() });

  const { data } = await axios.post(`https://api.telegram.org/bot${token}/sendDocument`, form, {
    headers: form.getHeaders(),
    maxContentLength: Infinity,
    maxBodyLength: Infinity,
    timeout: 300000,
  });

  if (!data?.ok) {
    throw new BackupError(
      STAGE.UPLOAD,
      data?.description || 'Telegram menolak permintaan tanpa keterangan.',
      'Periksa kembali token dan chat id di config.js.',
      JSON.stringify(data).slice(0, 300),
    );
  }

  return data;
}

async function createAndSendTelegramBackup(options = {}) {
  const { type = 'Manual' } = options;
  const { token, chatId } = getTelegramConfig(options);

  if (!token || !chatId) {
    throw new BackupError(
      STAGE.CONFIG,
      'Token bot / chat id Telegram belum diisi.',
      'Isi TELEGRAM_BOT_TOKEN dan TELEGRAM_CHAT_ID di config.js. Ketik .backuptele untuk melihat panduan lengkap.',
    );
  }
  validateTelegramConfig(token, chatId);

  const chat = await verifyTelegramAccess(token, chatId);

  const backup = await createBackup();

  validateBackupFile(backup.path);

  await sendToTelegram(token, chatId, backup.path, buildCaption(backup, type));

  return { backup, chat: chat || null };
}

async function sendTelegramText(text, override = {}) {
  const { token, chatId } = getTelegramConfig(override);
  if (!token || !chatId) return false;

  try {
    await axios.post(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      },
      { timeout: 20000 },
    );
    return true;
  } catch (e) {
    console.warn('[TELEGRAM] Gagal kirim notifikasi teks:', e?.message || e);
    return false;
  }
}

export {
  createAndSendTelegramBackup,
  sendTelegramText,
  isTelegramConfigured,
  getTelegramConfig,
  isTokenValid,
  cariChatId,
  BOT_CEK_ID,
  jelaskanErrorTelegram,
  panduanSetup,
  TELEGRAM_MAX_UPLOAD,
};
