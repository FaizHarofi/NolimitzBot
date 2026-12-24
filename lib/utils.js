import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import axios from 'axios';
import crypto from 'crypto';
import chalk from 'chalk';
import archiver from 'archiver';
import ffmpeg from 'fluent-ffmpeg';
import os from 'os';
import FormData from 'form-data';
import { logger, logCustom } from './logger.js';
import moment from 'moment-timezone';
import https from 'https';
import { spawn, spawnSync } from 'child_process';
import config from '../config.js';

import pkg from '../package.json' with { type: 'json' };
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const rootDir = process.cwd();

import { downloadMediaMessage } from 'baileys';
import pino from 'pino';
import { retryRequest } from './retry.js';
import { logLine } from './errorLogger.js';
import { getSetting } from './database.js';

const agent = new https.Agent({ keepAlive: false });

async function safeImport(name) {
  try {
    console.log(`[✔] Memeriksa module '${name}'...`);

    return await import(name);
  } catch (err) {
    console.log(`[⚠] Module '${name}' belum ada. Menginstal...`);

    spawnSync('npm', ['install', name], { stdio: 'inherit' });

    return await import(name);
  }
}

const semver = await safeImport('semver');

import {
  format,
  differenceInSeconds,
  differenceInMinutes,
  differenceInHours,
  differenceInDays,
} from 'date-fns';

const tmpFolder = path.resolve('./tmp');
const DatabaseFolder = path.resolve('./database/media');
const mode = config.mode;

if (!fs.existsSync(tmpFolder)) {
  fs.mkdirSync(tmpFolder, { recursive: true });
}

if (!fs.existsSync(DatabaseFolder)) {
  fs.mkdirSync(DatabaseFolder, { recursive: true });
}

const validations = [
  {
    key: 'type_connection',
    validValues: ['pairing', 'qr'],
    errorMessage: 'Type connection hanya pairing atau qr',
  },
  {
    key: 'phone_number_bot',
    validate: (value) => !value || String(value).replace(/[^0-9]/g, '').length >= 7,
    errorMessage: 'Pastikan NOMOR_BOT valid (minimal 7 digit angka)',
  },
  {
    key: 'bot_destination',
    validValues: ['group', 'private', 'both'],
    errorMessage: 'Destination hanya group, private atau both',
  },
  {
    key: 'mode',
    validValues: ['production', 'development'],
    errorMessage: 'Mode hanya production dan development',
  },
  {
    key: 'pairing_code',
    validate: (value) => !value || isPairingCodeValid(value),
    errorMessage: () => pairingCodeErrorMessage(config.pairing_code),
  },
];

const PAIRING_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTVWXYZ';
const PAIRING_CODE_LENGTH = 8;

function normalizePairingCode(value) {
  return String(value ?? '')
    .replace(/-/g, '')
    .toUpperCase();
}

function isPairingCodeValid(value) {
  const kode = normalizePairingCode(value);
  if (kode.length !== PAIRING_CODE_LENGTH) return false;
  return [...kode].every((huruf) => PAIRING_ALPHABET.includes(huruf));
}

function pairingCodeErrorMessage(value) {
  const kode = normalizePairingCode(value);
  const baris = [`PAIRING_CODE "${value}" tidak valid.`];

  if (kode.length !== PAIRING_CODE_LENGTH) {
    baris.push(`  • Harus tepat ${PAIRING_CODE_LENGTH} karakter, punyamu ${kode.length}.`);
  }

  const salah = [...new Set([...kode].filter((h) => !PAIRING_ALPHABET.includes(h)))];
  if (salah.length) {
    baris.push(`  • Karakter tidak diizinkan: ${salah.map((h) => `"${h}"`).join(', ')}`);
    baris.push(`  • Yang boleh: ${PAIRING_ALPHABET}`);
    baris.push('  • Perhatikan: 0, I, O, dan U TIDAK boleh (mudah tertukar saat dibaca).');
  }

  baris.push('  • Kosongkan PAIRING_CODE kalau ingin kodenya dibuat otomatis.');
  return baris.join('\n');
}

function logWithTime(pushName, truncatedContent, warna = 'hijau') {
  const now = new Date();
  const hours = now.getHours().toString().padStart(2, '0');
  const minutes = now.getMinutes().toString().padStart(2, '0');

  const time = chalk.blue(`[${hours}:${minutes}]`);
  const name = chalk.yellow(pushName);

  if (!truncatedContent || typeof truncatedContent !== 'string') return;
  const trimmedContent = truncatedContent.trim();
  if (!trimmedContent) {
    return;
  }

  let message;
  switch (warna.toLowerCase()) {
    case 'hijau':
      message = chalk.greenBright(trimmedContent);
      break;
    case 'merah':
      message = chalk.redBright(trimmedContent);
      break;
    case 'biru':
      message = chalk.blueBright(trimmedContent);
      break;
    case 'kuning':
      message = chalk.yellowBright(trimmedContent);
      break;
    case 'ungu':
      message = chalk.magentaBright(trimmedContent);
      break;
    case 'cyan':
      message = chalk.cyanBright(trimmedContent);
      break;
    default:
      message = chalk.greenBright(trimmedContent);
  }

  if (mode === 'development') {
    console.log(`${time} ${name} : ${message}`);
    logger.info(`${pushName} : ${trimmedContent}`);
  }
}

function warning(pushName, truncatedContent) {
  const now = new Date();
  const hours = now.getHours().toString().padStart(2, '0');
  const minutes = now.getMinutes().toString().padStart(2, '0');

  const time = chalk.cyan(`[${hours}:${minutes}]`);
  const name = chalk.yellow(pushName);
  const message = chalk.yellowBright(truncatedContent);

  console.log(`${time} ${name} : ${message}`);
  logger.info(`${pushName} : ${truncatedContent}`);
}

function danger(pushName, truncatedContent) {
  const now = new Date();
  const hours = now.getHours().toString().padStart(2, '0');
  const minutes = now.getMinutes().toString().padStart(2, '0');

  const time = chalk.redBright(`[${hours}:${minutes}]`);
  const name = chalk.redBright(pushName);
  const message = chalk.redBright(truncatedContent);

  console.log(`${time} ${name} : ${message}`);
  logger.info(`${pushName} : ${truncatedContent}`);
}

function success(pushName, truncatedContent) {
  const now = new Date();
  const hours = now.getHours().toString().padStart(2, '0');
  const minutes = now.getMinutes().toString().padStart(2, '0');
  const time = chalk.cyan(`[${hours}:${minutes}]`);
  const name = chalk.greenBright(pushName);
  const message = chalk.greenBright(truncatedContent);

  console.log(`${time} ${name} : ${message}`);
}

async function uploadTmpFile(path, waktu = '1hour') {

  try {
    const form = new FormData();
    form.append('expired', waktu);
    form.append('file', fs.createReadStream(path));

    const response = await axios.put('https://autoresbot.com/tmp-files/upload', form, {
      headers: {
        ...form.getHeaders(),
        Referer: 'https://autoresbot.com/',
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 6.0; Nexus 5 Build/MRA58N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 Edg/126.0.0.0',
      },
    });
    return response.data;
  } catch (error) {
    console.error('Upload error:', error.message);
    return false;
  }
}

function generateUniqueFilename(extension = 'm4a') {
  const timestamp = Date.now();
  return `tmp/output_${timestamp}.${extension}`;
}

async function convertAudioToCompatibleFormat(inputPath) {
  const baseDir = process.cwd();
  const outputFormat = 'm4a';
  const outputPath = path.join(baseDir, generateUniqueFilename(outputFormat));

  return new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .inputFormat('mp3')
      .audioCodec('aac')
      .audioFrequency(44100)
      .audioBitrate(128)
      .audioChannels(2)
      .on('end', () => {
        resolve(outputPath);
      })
      .on('error', (error) => {
        reject(error);
      })
      .save(outputPath);
  });
}

async function convertAudioToOpus(inputPath) {
  const baseDir = process.cwd();
  const outputFormat = 'opus';
  const outputPath = path.join(baseDir, generateUniqueFilename(outputFormat));

  return new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .audioCodec('libopus')
      .audioFrequency(48000)
      .audioBitrate('64k')
      .audioChannels(2)
      .format('opus')
      .on('end', () => resolve(outputPath))
      .on('error', (err) => reject(err))
      .save(outputPath);
  });
}

async function convertToJid(sock, input) {
  try {
    if (!input) return null;

    const cleanNum = input.replace(/[^0-9]/g, '');
    if (!cleanNum) {
      console.warn('❌ Tidak ada angka valid di input:', input);
      return null;
    }

    if (String(input).endsWith('@s.whatsapp.net')) {
      return `${cleanNum}@s.whatsapp.net`;
    }

    const isExplicitLid = String(input).endsWith('@lid');
    const lid = isExplicitLid ? input : `${cleanNum}@lid`;

    const rawResult = await sock.signalRepository?.lidMapping?.getPNForLID?.(lid);

    if (!rawResult) {
      if (isExplicitLid) {
        console.warn('⚠️ Tidak ada hasil dari getPNForLID untuk:', lid);
        return lid;
      }
      return `${cleanNum}@s.whatsapp.net`;
    }

    const cleanJid = rawResult.replace(/:.*?(?=@)/, '');

    return cleanJid;
  } catch (err) {
    console.error('❌ Gagal konversi input ke JID:', err);
    return null;
  }
}

async function resolveSendableJid(sock, input) {
  if (!input) return null;

  const num = String(input).replace(/[^0-9]/g, '');
  if (!num) return null;

  try {
    const pn = await sock?.signalRepository?.lidMapping?.getPNForLID?.(`${num}@lid`);
    if (pn) return pn.replace(/:\d+(?=@)/, '');
  } catch {

  }

  return `${num}@s.whatsapp.net`;
}

async function downloadFile(url) {
  try {
    const response = await axios.get(url, {
      responseType: 'arraybuffer',
    });
    return response.data;
  } catch (error) {
    throw new Error('Gagal mendownload file: ' + error.message);
  }
}

async function forceConvertToM4a(object) {
  const baseDir = process.cwd();
  const outputPath = path.join(baseDir, generateUniqueFilename());

  let inputPath;
  if (object && object.url) {
    const audioBuffer = await downloadFile(object.url);
    inputPath = path.join(baseDir, generateUniqueFilename('mp3'));
    fs.writeFileSync(inputPath, audioBuffer);
  }

  return new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .noVideo()
      .inputFormat('mp3')
      .audioCodec('aac')
      .audioFrequency(44100)
      .audioBitrate(128)
      .audioChannels(2)
      .on('end', () => {
        resolve(outputPath);
      })
      .on('error', (error) => {
        reject(error);
      })
      .save(outputPath);
  });
}

async function clearDirectory(dirPath) {
  try {
    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });

    const files = entries.filter((entry) => !entry.isDirectory());

    if (files.length === 0) {
      logWithTime('System', `📁 Folder kosong: ${dirPath}`);
      return;
    }

    let successCount = 0;

    for (const file of files) {
      try {
        await fs.promises.unlink(path.join(dirPath, file.name));
        successCount++;
      } catch {

      }
    }

    if (successCount > 0) {
      logWithTime('System', `✔️ ${successCount} file berhasil dihapus dari ${dirPath}`);
    }
  } catch (error) {
    if (error?.code === 'ENOENT') return;
    console.error('❌ Error saat membaca atau menghapus isi folder:', error);
  }
}

async function getBuffer(url, options) {
  try {

    options = options || {};
    const res = await axios({
      method: 'get',
      url,
      headers: {
        DNT: 1,
        'Upgrade-Insecure-Request': 1,
      },
      timeout: 45000,
      ...options,
      responseType: 'arraybuffer',
    });
    return res.data;
  } catch (err) {

    return false;
  }
}

function displayMenu(remoteJid) {
  let number = remoteJid.split('@')[0];

  return new Promise((resolve, reject) => {
    const menuFilePath = path.join(__dirname, 'menu.txt');
    const ownerMenuFilePath = path.join(__dirname, 'menu_owner.txt');

    fs.readFile(menuFilePath, 'utf8', (err, data) => {
      if (err) {
        console.error('Error saat membaca file menu.txt:', err);
        reject(err);
        return;
      }

      let replacedData = data.replace(/@botname/g, config.name_bot);

      if (number === config.owner_number) {

        fs.readFile(ownerMenuFilePath, 'utf8', (err, ownerData) => {
          if (err) {
            console.error('Error saat membaca file menu_owner.txt:', err);
            reject(err);
            return;
          }

          replacedData += '\n' + ownerData;
          resolve(replacedData);
        });
      } else {
        resolve(replacedData);
      }
    });
  });
}

function log(pushname, content) {
  const now = new Date();
  const hours = now.getHours().toString().padStart(2, '0');
  const minutes = now.getMinutes().toString().padStart(2, '0');

  const time = chalk.blue(`[${hours}:${minutes}]`);
  const title = chalk.yellowBright(pushname);
  const message = chalk.greenBright(content);

  console.log(`${time} ${title} : ${message}`);
}

function removeSpace(input) {
  if (!input || typeof input !== 'string') return input;

  const characters = input.split('');

  if (characters[1] === ' ') {
    characters.splice(1, 1);
  }

  return characters.join('');
}

function setupSessionDirectory(sessionDir) {
  try {

    if (!fs.existsSync(sessionDir)) {
      fs.mkdirSync(sessionDir, { recursive: true });
    }

    fs.chmodSync(sessionDir, 0o755);

    const files = fs.readdirSync(sessionDir);
    files.forEach((file) => {
      const filePath = path.join(sessionDir, file);
      try {
        fs.chmodSync(filePath, 0o644);
      } catch (err) {
        console.error(`Error changing file permissions for ${filePath}:`, err);
      }
    });
  } catch (err) {
    console.error('Error setting up session directory:', err);
  }
}

function deleteFolderRecursive(folderPath) {

  const resolved = path.resolve(folderPath);
  const mainSession = path.resolve(process.cwd(), 'session');
  if (resolved === mainSession) {
    console.warn('[SAFETY] Menolak menghapus folder sesi utama:', resolved);
    return;
  }

  if (fs.existsSync(folderPath)) {
    fs.rmSync(folderPath, { recursive: true, force: true });
  } else {
    console.log('Folder does not exist:', folderPath);
  }
}

function containsViewOnce(obj) {
  if (typeof obj !== 'object' || obj === null) return false;

  if ('viewOnce' in obj && obj.viewOnce === true) return true;

  return Object.values(obj).some((value) => containsViewOnce(value));
}

function getMessageType(rawMessageType) {
  const typeAlias = {
    conversation: 'text',
    extendedTextMessage: 'text',
    senderKeyDistributionMessage: 'text',
    imageMessage: 'image',
    videoMessage: 'video',
    stickerMessage: 'sticker',
    audioMessage: 'audio',
    documentMessage: 'document',
    contactMessage: 'contact',
    locationMessage: 'location',
    reactionMessage: 'reaction',
    templateButtonReplyMessage: 'button_reply',

    listResponseMessage: 'text',
    interactiveResponseMessage: 'text',
    viewOnceMessage: 'viewonce',
    viewOnceMessageV2: 'viewonce',

    pollCreationMessage: 'poll',
    pollCreationMessageV2: 'poll',
    pollCreationMessageV3: 'poll',
    pollCreationMessageV4: 'poll',
    pollCreationMessageV5: 'poll',
    pollCreationMessageV6: 'poll',
  };

  return typeAlias[rawMessageType] || 'unknown';
}

function bukaEphemeral(isi) {
  let hasil = isi;
  for (let i = 0; i < 3 && hasil?.ephemeralMessage?.message; i++) {
    hasil = hasil.ephemeralMessage.message;
  }
  return hasil;
}

function isQuotedMessage(message) {
  const isi = bukaEphemeral(message.message);
  if (
    isi &&
    isi.extendedTextMessage &&
    isi.extendedTextMessage.contextInfo &&
    isi.extendedTextMessage.contextInfo.quotedMessage
  ) {
    const quoted = isi.extendedTextMessage.contextInfo.quotedMessage;
    const sender = isi.extendedTextMessage.contextInfo.participant || null;

    if (!sender) return false;

    const rawMessageType = Object.keys(quoted)[0];
    const viewOnce = containsViewOnce(message?.message) ? true : null;

    let messageType = getMessageType(rawMessageType);

    if (viewOnce) {
      messageType = 'viewonce';
    }

    const x = `${messageType}Message`;
    const content = quoted[x];
    const textQuoted = quoted[rawMessageType]?.text || quoted[rawMessageType] || '';

    const id = isi.extendedTextMessage.contextInfo.stanzaId || null;

    return {
      sender: sender,
      content: content,
      type: messageType,
      text: textQuoted,
      id: id,
      rawMessageType: rawMessageType || '',
    };
  }

  return false;
}

const MEDIA_TYPE_MAP = {
  imageMessage: 'image',
  videoMessage: 'video',
  audioMessage: 'audio',
  stickerMessage: 'sticker',
  documentMessage: 'document',
};

function resolveMessage(input) {
  let content = input?.message ? input.message : input;
  if (!content || typeof content !== 'object') return null;

  for (let guard = 0; guard < 10; guard++) {
    const next =
      content.ephemeralMessage?.message ||
      content.viewOnceMessage?.message ||
      content.viewOnceMessageV2?.message ||
      content.viewOnceMessageV2Extension?.message ||
      content.documentWithCaptionMessage?.message ||
      content.editedMessage?.message ||
      content.protocolMessage?.editedMessage ||
      null;

    if (!next) break;
    content = next;
  }

  return content;
}

function extractMedia(input) {
  const content = resolveMessage(input);
  if (!content || typeof content !== 'object') return null;

  for (const [field, mediaType] of Object.entries(MEDIA_TYPE_MAP)) {
    if (content[field]) {
      return { mediaType, mediaMessage: content[field] };
    }
  }
  return null;
}

function getContextInfo(input) {
  const content = resolveMessage(input);
  if (!content || typeof content !== 'object') return null;

  for (const key of Object.keys(content)) {
    const ci = content[key]?.contextInfo;
    if (ci) return ci;
  }
  return null;
}

function sanitizeMediaFileName(name) {
  if (!name || typeof name !== 'string') return '';

  const base = name.split(/[/\\]/).pop() || '';

  const safe = base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 100);

  return safe;
}

function getMediaExtension(mediaType, mediaMessage) {
  switch (mediaType) {
    case 'image':
      return '.jpg';
    case 'video':
      return '.mp4';
    case 'audio':
      return mediaMessage?.mimetype?.includes('ogg') ? '.ogg' : '.mp3';
    case 'sticker':
      return '.webp';
    case 'document': {

      const raw = path.extname(sanitizeMediaFileName(mediaMessage?.fileName));
      return raw && raw !== '.' ? raw : '.bin';
    }
    default:
      return '.bin';
  }
}

async function streamToBuffer(stream) {
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function getMainSock() {
  try {
    const { sessions } = await import('./cache.js');
    return sessions.get('session') || [...sessions.values()][0] || null;
  } catch {
    return null;
  }
}

async function downloadMediaToFile(fullMessage, mediaType, mediaMessage, folderUse, logLabel) {
  const sock = await getMainSock();
  const silentLogger = pino({ level: 'silent' });

  const buffer = await retryRequest(
    async () => {
      const buf = await downloadMediaMessage(
        fullMessage,
        'buffer',
        {},
        {
          logger: silentLogger,
          reuploadRequest: sock.updateMediaMessage,
        },
      );

      if (!buf || buf.length === 0) {
        throw new Error('Buffer kosong / media tidak terbaca');
      }
      return buf;
    },
    { maxRetry: 3, label: `MEDIA_DOWNLOAD:${logLabel}`, logFile: 'media.log' },
  );

  const ext = getMediaExtension(mediaType, mediaMessage);

  let fileName = sanitizeMediaFileName(mediaMessage?.fileName) || `${mediaType}_${Date.now()}`;
  if (!fileName.toLowerCase().endsWith(ext.toLowerCase())) {
    fileName += ext;
  }

  const filePath = path.join(folderUse, fileName);
  await fsp.writeFile(filePath, buffer);
  return fileName;
}

function logMediaError(type, error, message) {
  const messageId = message?.key?.id || message?.message?.key?.id || '-';
  const reason = error?.cause?.code || error?.cause?.message || error?.message || String(error);
  logLine(
    'media.log',
    `[MEDIA_DOWNLOAD_ERROR] Type: ${type} | Reason: ${reason} | MessageID: ${messageId}`,
  );
}

function mediaRantai(message) {
  const nama = message?.__mediaRantai;
  return typeof nama === 'string' && nama ? nama : null;
}

async function downloadQuotedMedia(message, folderPath) {
  const folderUse = folderPath ? DatabaseFolder : tmpFolder;

  const dariRantai = mediaRantai(message);
  if (dariRantai) return dariRantai;

  try {
    const ctx = getContextInfo(message);
    const quoted = ctx?.quotedMessage;
    if (!quoted) return null;

    const media = extractMedia(quoted);
    if (!media) return null;

    const fullMessage = {
      key: {
        remoteJid: message?.key?.remoteJid,
        fromMe: false,
        id: ctx.stanzaId,
        participant: ctx.participant,
      },
      message: quoted,
    };

    return await downloadMediaToFile(
      fullMessage,
      media.mediaType,
      media.mediaMessage,
      folderUse,
      `quoted_${media.mediaType}`,
    );
  } catch (error) {
    logMediaError('quotedMedia', error, message);
    return null;
  }
}

async function downloadMedia(message, folderPath) {
  const folderUse = folderPath ? DatabaseFolder : tmpFolder;

  const dariRantai = mediaRantai(message);
  if (dariRantai) return dariRantai;

  try {
    const media = extractMedia(message);
    if (!media) return null;

    const fullMessage = message?.message ? message : { key: message?.key, message };

    return await downloadMediaToFile(
      fullMessage,
      media.mediaType,
      media.mediaMessage,
      folderUse,
      media.mediaType,
    );
  } catch (error) {
    logMediaError('media', error, message);
    return null;
  }
}

function deleteMedia(fileName) {
  const mediaFolder = path.join(__dirname, '../database/media');
  const filePath = path.join(mediaFolder, fileName);

  if (fs.existsSync(filePath)) {

    fs.unlink(filePath, (err) => {
      if (err) {
        console.error('Error saat menghapus file:', err);
        return;
      }
      console.log(`File ${fileName} berhasil dihapus.`);
    });
  } else {
    console.log(`File ${fileName} tidak ditemukan di folder ${mediaFolder}.`);
  }
}

async function readJsonFile(filePath) {
  try {
    const data = await fsp.readFile(filePath, 'utf8');
    return JSON.parse(data);
  } catch (error) {

    console.error('Error membaca file JSON:', error);
    return {};
  }
}

async function addJsonEntry(filePath, newEntry, key) {
  try {

    const data = await readJsonFile(filePath);

    if (Array.isArray(data)) {

      data.push(newEntry);
    } else if (typeof data === 'object') {

      if (!key) {
        throw new Error('Key harus disediakan untuk menambahkan data ke objek.');
      }
      if (data[key]) {
        console.warn(`Key "${key}" sudah ada. Data akan ditimpa.`);
      }
      data[key] = newEntry;
    } else {
      throw new Error('Format JSON tidak dikenali. Harus berupa array atau object.');
    }

    await fsp.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch (error) {
    console.error('Error menambah data ke file JSON:', error);
  }
}

async function updateJsonEntry(filePath, idUnix, updatedData) {
  try {
    const data = await readJsonFile(filePath);

    if (data[idUnix]) {
      data[idUnix] = { ...data[idUnix], ...updatedData };
      console.log(`Data dengan ID ${idUnix} berhasil diperbarui.`);
    } else {
      console.log(`ID ${idUnix} tidak ditemukan.`);
    }

    await fsp.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
  } catch (error) {
    console.error('Error mengupdate data di file JSON:', error);
  }
}

async function deleteJsonEntry(filePath, key) {
  try {

    const data = await readJsonFile(filePath);

    if (Array.isArray(data)) {

      const filteredData = data.filter((item) => item.id !== key);
      if (filteredData.length === data.length) {
        console.warn(`Tidak ada data dengan key "${key}" yang ditemukan.`);
      } else {
        console.log(`Data dengan key "${key}" berhasil dihapus.`);
      }

      await fsp.writeFile(filePath, JSON.stringify(filteredData, null, 2), 'utf8');
    } else if (typeof data === 'object') {

      if (data[key]) {
        delete data[key];
        console.log(`Data dengan key "${key}" berhasil dihapus.`);
      } else {
        console.warn(`Tidak ada data dengan key "${key}" yang ditemukan.`);
      }

      await fsp.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
    } else {
      throw new Error('Format JSON tidak dikenali. Harus berupa array atau object.');
    }
  } catch (error) {
    console.error('Error menghapus data dari file JSON:', error);
  }
}

async function getName(sock, jid) {
  try {

    const contact = sock.contacts?.[jid];
    if (contact) {
      return contact.name || contact.notify || '+' + jid.split('@')[0];
    }

    if (jid.endsWith('@g.us')) {
      logTracking(`utils.js - groupMetadata (${jid})`);

      const { getGroupMetadata } = await import('./cache.js');
      const groupMetadata = await getGroupMetadata(sock, jid);
      if (!groupMetadata) return 'Unknown Group';
      return groupMetadata.subject || 'Unknown Group';
    }

    return '+' + jid.split('@')[0];
  } catch (error) {
    console.error('Error fetching name:', error.message);
    return 'Unknown';
  }
}

async function resolveMentionJids(sock, remoteJid, text, senderType) {
  const digits = [...text.matchAll(/@(\d{5,16})/g)].map((m) => m[1]);
  if (!digits.length) return [];

  const byDigits = new Map();
  if (typeof remoteJid === 'string' && remoteJid.endsWith('@g.us') && sock) {
    try {

      const { getGroupMetadata } = await import('./cache.js');
      const metadata = await getGroupMetadata(sock, remoteJid);
      for (const p of metadata?.participants ?? []) {
        for (const jid of [p.phoneNumber, p.id, p.lid]) {
          if (typeof jid !== 'string') continue;
          const key = jid.split('@')[0];

          if (!byDigits.has(key)) byDigits.set(key, jid);
        }
      }
    } catch {

    }
  }

  const domainCadangan = senderType === 'lid' ? '@lid' : '@s.whatsapp.net';
  return digits.map((d) => byDigits.get(d) ?? d + domainCadangan);
}

async function sendMessageWithMention(
  sock,
  remoteJid,
  text,
  message,
  senderType = null,
  mentions = null,
) {

  let mentionedJid = [];

  if (!text || typeof text !== 'string') {
    console.warn('Text harus berupa string yang valid untuk mention.3');
    return;
  }

  mentionedJid = Array.isArray(mentions)
    ? mentions.filter(Boolean)
    : await resolveMentionJids(sock, remoteJid, text, senderType);

  await sock.sendMessage(
    remoteJid,
    {
      text: text,
      contextInfo: {
        mentionedJid,
      },
      ...message,
    },
    { quoted: message },
  );
}

async function sendMessageWithMentionNotQuoted(sock, remoteJid, text, senderType = null) {
  if (!text || typeof text !== 'string') {
    console.warn('Text harus berupa string yang valid untuk mention.');
    return;
  }

  let mentionedJid = [];

  mentionedJid = await resolveMentionJids(sock, remoteJid, text, senderType);

  return await sock.sendMessage(remoteJid, {
    text: text,
    contextInfo: {
      mentionedJid,
    },
  });
}

async function sendImagesWithMentionNotQuoted(sock, remoteJid, buffer, text, senderType = null) {

  let mentionedJid = [];

  if (!text || typeof text !== 'string') {
    console.warn('Text harus berupa string yang valid untuk mention.2');
    return;
  }

  mentionedJid = await resolveMentionJids(sock, remoteJid, text, senderType);

  return await sock.sendMessage(remoteJid, {
    image: buffer,
    caption: text,
    contextInfo: {
      mentionedJid,
    },
  });
}

async function sendVideoWithMentionNotQuoted(
  sock,
  remoteJid,
  buffer,
  text,
  senderType = null,
  gifPlayback = false,
) {
  if (!text || typeof text !== 'string') {
    console.warn('Text harus berupa string yang valid untuk mention.');
    return;
  }

  const mentionedJid = await resolveMentionJids(sock, remoteJid, text, senderType);

  return await sock.sendMessage(remoteJid, {
    video: buffer,
    caption: text,
    gifPlayback,
    contextInfo: {
      mentionedJid,
    },
  });
}

async function sendImagesWithMention(sock, remoteJid, buffer, text, message, senderType = null) {

  let mentionedJid = [];

  if (!text || typeof text !== 'string') {
    console.warn('Text harus berupa string yang valid untuk mention.');
    return;
  }

  mentionedJid = await resolveMentionJids(sock, remoteJid, text, senderType);

  return await sock.sendMessage(
    remoteJid,
    {
      image: buffer,
      caption: text,
      contextInfo: {
        mentionedJid,
      },
    },
    { quoted: message },
  );
}

function normalizeMentionJids(jids) {
  const arr = Array.isArray(jids) ? jids : [jids];
  const seen = new Set();
  const result = [];
  for (const raw of arr) {
    if (!raw || typeof raw !== 'string') continue;
    let jid = raw.trim();
    if (!jid) continue;
    if (!jid.includes('@')) {
      const num = jid.replace(/[^0-9]/g, '');
      if (!num) continue;
      jid = `${num}@s.whatsapp.net`;
    }
    if (!seen.has(jid)) {
      seen.add(jid);
      result.push(jid);
    }
  }
  return result;
}

async function sendTextWithMentions(sock, remoteJid, text, mentions = [], quoted = null) {
  if (!text || typeof text !== 'string') {
    console.warn('sendTextWithMentions: teks tidak valid.');
    return;
  }
  return await sock.sendMessage(
    remoteJid,
    { text, contextInfo: { mentionedJid: normalizeMentionJids(mentions) } },
    quoted ? { quoted } : undefined,
  );
}

async function sendImageWithMentions(
  sock,
  remoteJid,
  buffer,
  caption = '',
  mentions = [],
  quoted = null,
) {
  return await sock.sendMessage(
    remoteJid,
    { image: buffer, caption, contextInfo: { mentionedJid: normalizeMentionJids(mentions) } },
    quoted ? { quoted } : undefined,
  );
}

function formatDuration(lastChat) {
  const now = new Date();
  const lastDate = new Date(lastChat);

  const diffInSeconds = differenceInSeconds(now, lastDate);
  if (diffInSeconds < 60) return `${diffInSeconds} detik yang lalu`;

  const diffInMinutes = differenceInMinutes(now, lastDate);
  if (diffInMinutes < 60) return `${diffInMinutes} menit yang lalu`;

  const diffInHours = differenceInHours(now, lastDate);
  if (diffInHours < 24) return `${diffInHours} jam yang lalu`;

  const diffInDays = differenceInDays(now, lastDate);
  if (diffInDays < 7) return `${diffInDays} hari yang lalu`;

  return format(lastDate, 'dd MMM yyyy, HH:mm');
}

async function checkIfAdmin(sock, remoteJid, sender) {
  try {
    logTracking(`utils.js - groupMetadatax (${remoteJid})`);

    if (remoteJid.endsWith('@status.broadcast') || remoteJid.endsWith('@broadcast')) {
      console.warn(`Lewati pengambilan metadata untuk broadcast: ${remoteJid}`);
      return null;
    }

    const { getGroupMetadata, pesertaAdalahAdmin } = await import('./cache.js');
    const groupMetadata = await getGroupMetadata(sock, remoteJid);

    return pesertaAdalahAdmin(groupMetadata?.participants, sender);
  } catch (err) {
    console.error('Gagal cek admin:', remoteJid, '-', err.message || err);
    return false;
  }
}

function getCurrentTime() {
  const now = moment().tz(config.timezone || 'Asia/Jakarta');
  const hours = String(now.hour()).padStart(2, '0');
  const minutes = String(now.minute()).padStart(2, '0');
  const seconds = String(now.second()).padStart(2, '0');

  return `${hours}:${minutes}:${seconds}`;
}
function getCurrentDate() {
  const now = moment().tz(config.timezone || 'Asia/Jakarta');
  const day = now.date();
  const monthNames = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];
  const month = monthNames[now.month()];
  const year = now.year();

  return `${day} ${month} ${year}`;
}

function random(length = 12) {
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const charactersLength = characters.length;

  let result = '';
  for (let i = 0; i < length; i++) {
    const randomIndex = crypto.randomBytes(1)[0] % charactersLength;
    result += characters[randomIndex];
  }
  return result;
}

async function reply(m, text) {
  if (!m || !text) {
    throw new Error("Parameter 'm' dan 'text' wajib diisi.");
  }

  const { sock, message, remoteJid } = m;

  if (!sock || !remoteJid || !message) {
    throw new Error('Data yang dibutuhkan (sock, remoteJid, atau message) tidak valid.');
  }

  const typeReply = getSetting('typereply', config.typereply || 'v1');
  let payload = { text };

  if (typeReply === 'v2') {
    const botName = getSetting('bot_name', config.bot_name || config.owner_name || 'Nolimitz');
    const rawSite = String(config.owner_website || '').trim();
    const sourceUrl = rawSite
      ? /^https?:\/\//i.test(rawSite)
        ? rawSite
        : `https://${rawSite}`
      : undefined;
    const externalAdReply = {
      title: `${botName} v${global.version || '5.5.2'}`,
      body: config.owner_name || botName,
      mediaType: 1,
      renderLargerThumbnail: false,
    };
    if (sourceUrl) externalAdReply.sourceUrl = sourceUrl;

    payload = {
      text,
      contextInfo: { externalAdReply },
    };
  } else if (typeReply === 'v3') {
    payload = {
      text,
      contextInfo: {
        forwardingScore: 999,
        isForwarded: true,
      },
    };
  }

  try {
    if (config.mode === 'development') {
      console.log(
        `[REPLY_DEBUG] typeReply=${typeReply} | to=${remoteJid} | hasContextInfo=${Boolean(payload.contextInfo)}`
      );
    }
    const result = await sock.sendMessage(remoteJid, payload, { quoted: message });
    if (config.mode === 'development') {
      console.log(
        `[REPLY_DEBUG] sent typeReply=${typeReply} | msgId=${result?.key?.id || '-'} | status=${result?.status ?? '-'}`
      );
    }
    return result;
  } catch (error) {
    console.error(`Gagal mengirim pesan (${typeReply}): ${error.message}`);
    if (typeReply !== 'v1') {
      return await sock.sendMessage(remoteJid, { text }, { quoted: message });
    }
    throw error;
  }
}

function isURL(e) {
  try {
    return (new URL(e), !0);
  } catch (e) {
    return !1;
  }
}

function isUrlValid(str) {

  if (typeof str !== 'string') return false;
  return /https?:\/\/\S+/i.test(str);
}

const POLA_URL = /(?:https?:\/\/)?(?:www\.)?[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:\/[^\s]*)?/g;

const POLA_LINK_WHATSAPP =
  /^(?:https?:\/\/)?(?:www\.)?(?:chat\.whatsapp\.com|whatsapp\.com\/channel)(?:\/|$)/i;

const TLD_DIKENAL = new Set([
  'com', 'net', 'org', 'info', 'biz', 'co', 'io', 'me', 'tv', 'cc', 'ly', 'gg',
  'to', 'be', 'app', 'dev', 'xyz', 'site', 'online', 'store', 'shop', 'link',
  'live', 'club', 'fun', 'win', 'vip', 'top', 'pro', 'space', 'website', 'click',
  'zip', 'page', 'blog', 'news', 'tech', 'cloud', 'id', 'my', 'sg', 'ph', 'th',
  'vn', 'jp', 'kr', 'cn', 'in', 'au', 'nz', 'ca', 'uk', 'us', 'de', 'fr', 'nl',
  'es', 'it', 'br', 'ru', 'tr', 'ir', 'pk', 'bd', 'sa', 'ae',
  'co.id', 'my.id', 'web.id', 'or.id', 'sch.id', 'ac.id', 'go.id', 'co.uk',
]);

function kandidatUrlValid(kandidat) {
  if (/^https?:\/\//i.test(kandidat)) return true;
  if (/^www\./i.test(kandidat)) return true;

  const host = kandidat.split('/')[0].toLowerCase();
  const bagian = host.split('.').filter(Boolean);
  if (bagian.length < 2) return false;

  return (
    TLD_DIKENAL.has(bagian.slice(-2).join('.')) || TLD_DIKENAL.has(bagian[bagian.length - 1])
  );
}

function daftarUrl(str) {
  if (typeof str !== 'string') return [];

  const hasil = [];
  for (const cocok of str.matchAll(POLA_URL)) {

    if (cocok.index > 0 && str[cocok.index - 1] === '@') continue;
    if (kandidatUrlValid(cocok[0])) hasil.push(cocok[0]);
  }
  return hasil;
}

function isLinkGrupAtauSaluranWa(url) {
  return typeof url === 'string' && POLA_LINK_WHATSAPP.test(url);
}

function isUrlInText(str) {

  if (typeof str !== 'string') return false;
  return daftarUrl(str).length > 0;
}

function isUrlInTextSelainWa(str) {
  return daftarUrl(str).some((url) => !isLinkGrupAtauSaluranWa(url));
}

function extractLink(text) {

  if (typeof text !== 'string') return null;
  const urlPattern = /https?:\/\/[^\s]+/g;
  const matches = text.match(urlPattern);
  return matches ? matches[0] : null;
}

function toText(input) {
  if (input === null) return 'null';
  if (input === undefined) return 'undefined';
  if (typeof input === 'object') return JSON.stringify(input);
  return String(input);
}

async function fetchJson(url) {
  try {
    const res = await axios.get(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/95.0.4638.69 Safari/537.36',
      },
    });
    return res.data;
  } catch (err) {
    console.error(`Error fetching JSON from ${url}:`, err.message);
    return null;
  }
}

function style(
  text,
  styles = 'ᴀ ʙ ᴄ ᴅ ᴇ ꜰ ɢ ʜ ɪ ᴊ ᴋ ʟ ᴍ ɴ ᴏ ᴘ Q ʀ ꜱ ᴛ ᴜ ᴠ ᴡ x ʏ ᴢ 0 1 2 3 4 5 6 7 8 9 ᴀ ʙ ᴄ ᴅ ᴇ ꜰ ɢ ʜ ɪ ᴊ ᴋ ʟ ᴍ ɴ ᴏ ᴘ Q ʀ ꜱ ᴛ ᴜ ᴠ ᴡ x ʏ ᴢ',
) {
  if (!text) return false;

  const styleArray = styles.trim().split(/\s+/);

  const charMap = {};
  for (let i = 0; i < 26; i++) {
    charMap[String.fromCharCode(97 + i)] = styleArray[i];
  }
  for (let i = 0; i < 10; i++) {
    charMap[String.fromCharCode(48 + i)] = styleArray[26 + i];
  }
  for (let i = 0; i < 26; i++) {
    charMap[String.fromCharCode(65 + i)] = styleArray[36 + i];
  }

  return [...text.trim()]
    .map((char) => {
      if (char === ' ') return char;
      return charMap[char] || char;
    })
    .join('');
}

function readMore() {
  return ' .͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏͏.';
}

function formatRemainingTime(seconds) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  let timeString = '';
  if (days > 0) {
    timeString += `${days} hari `;
  }
  if (hours > 0) {
    timeString += `${hours} jam `;
  }
  if (minutes > 0) {
    timeString += `${minutes} menit `;
  }
  timeString += `${remainingSeconds} detik`;

  return timeString;
}

function selisihHari(endDate) {
  const now = new Date();
  const timeDifference = new Date(endDate).getTime() - now.getTime();
  const daysLeft = Math.floor(timeDifference / 864e5);
  const hoursLeft = Math.floor((timeDifference % 864e5) / 36e5);
  const minutesLeft = Math.floor((timeDifference % 36e5) / 6e4);
  const secondsLeft = Math.floor((timeDifference % 6e4) / 1e3);

  if (daysLeft === 0) {
    return `Hari ini, tersisa ${hoursLeft} jam ${minutesLeft} menit ${secondsLeft} detik lagi`;
  } else if (daysLeft === 1) {
    return `Besok, tersisa 1 Hari ${hoursLeft} jam ${minutesLeft} menit ${secondsLeft} detik lagi`;
  } else if (daysLeft === -1) {
    return 'Kemarin';
  } else if (daysLeft > 1) {
    return `${daysLeft} hari mendatang`;
  } else if (daysLeft < -1) {
    return `${Math.abs(daysLeft)} hari yang lalu`;
  }
  return undefined;
}

function pickRandom(n) {
  return n[Math.floor(Math.random() * n.length)];
}

async function restaring() {
  try {

    if (fs.existsSync('restaring.txt')) {

      const fileContent = fs.readFileSync('restaring.txt', 'utf-8');

      return fileContent;
    }

    return null;
  } catch (error) {
    console.error('Terjadi kesalahan:', error);
    return null;
  }
}

const jakartaTime = moment().tz('Asia/Jakarta');
const hariini = jakartaTime.format('DD MMMM YYYY');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function reset() {
  const mediaFolder = path.join(rootDir, 'database', 'media');

  try {

    await clearFolder(mediaFolder);

    try {
      const { getDb } = await import('./database.js');
      const db = getDb();
      const tables = [
        'users',
        'owners',
        'groups_data',
        'badwords',
        'sewa',
        'jadibot',
        'list',
        'slr',
        'totalchat',
        'absen',
        'participants',
        'alarms',
        'media_files',
      ];
      for (const table of tables) {
        db.prepare(`DELETE FROM ${table}`).run();
      }
    } catch (dbError) {
      console.error('❌ Gagal mereset SQLite:', dbError);
    }

    console.log('✅ Semua data berhasil direset!');
  } catch (error) {
    console.error('❌ Gagal mereset data:', error);
  }
}

async function resetGroupData(id) {
  try {
    const { deleteAllListInGroup } = await import('./list.js');
    const result = await deleteAllListInGroup(id);
    if (result.success) {
      console.log(`Semua data list pada ID "${id}" berhasil dihapus.`);
    } else {
      console.log(`ID "${id}" tidak ditemukan dalam file.`);
    }
  } catch (error) {
    console.error('Gagal menghapus data:', error);
  }
}

async function clearFolder(folderPath) {
  try {
    const files = await fsp.readdir(folderPath);
    for (const file of files) {
      const filePath = path.join(folderPath, file);
      const stat = await fsp.lstat(filePath);
      if (stat.isDirectory()) {
        await clearFolder(filePath);
        await fsp.rmdir(filePath);
      } else {
        await fsp.unlink(filePath);
      }
    }
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('Gagal menghapus folder:', err);
  }
}

function determineUser(mentionedJid, isQuoted, content, senderType = 'user') {
  const ext = senderType === 'lid' ? '@lid' : '@s.whatsapp.net';

  if (mentionedJid?.[0]) {
    return mentionedJid[0];
  }
  if (isQuoted) {
    return isQuoted.sender;
  }
  const extractedNumber = content.replace(/[^0-9]/g, '');
  return extractedNumber ? `${extractedNumber}${ext}` : null;
}

function getGreeting() {
  const now = new Date();
  const utcHours = now.getUTCHours();
  const wibHours = (utcHours + 7) % 24;

  if (wibHours >= 5 && wibHours <= 10) {
    return 'Pagi';
  } else if (wibHours >= 11 && wibHours < 15) {
    return 'Siang';
  } else if (wibHours >= 15 && wibHours <= 18) {
    return 'Sore';
  } else if (wibHours > 18 && wibHours <= 19) {
    return 'Petang';
  } else {
    return 'Malam';
  }
}

function getHari() {
  const hariIndonesia = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  const now = new Date();
  const indexHari = now.getDay();

  return hariIndonesia[indexHari];
}

let backupBerjalan = null;

function createBackup() {
  if (!backupBerjalan) {
    backupBerjalan = buatBackup().finally(() => {
      backupBerjalan = null;
    });
  }
  return backupBerjalan;
}

async function buatBackup() {
  const start = Date.now();

  const projectPath = process.cwd();
  const backupFilePath = path.join(projectPath, `nolimitz backup.zip`);

  const dbAsli = path.join(projectPath, 'database', 'bot.db');
  let dbSalinan = null;
  if (fs.existsSync(dbAsli)) {
    const tmpDir = path.join(projectPath, 'tmp');
    await fsp.mkdir(tmpDir, { recursive: true });
    dbSalinan = path.join(tmpDir, `bot-backup-${Date.now()}.db`);
    try {
      const { backupDatabase } = await import('./database.js');
      await backupDatabase(dbSalinan);
    } catch (err) {
      await fsp.rm(dbSalinan, { force: true }).catch(() => {});
      throw new Error(`Gagal menyalin database untuk backup: ${err.message}`);
    }
  }

  const hapusSalinan = () => {
    if (dbSalinan) fsp.rm(dbSalinan, { force: true }).catch(() => {});
  };

  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(backupFilePath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('error', (err) => {
      hapusSalinan();
      reject(err);
    });

    output.on('close', () => {
      hapusSalinan();

      const end = Date.now();
      const duration = ((end - start) / 1000).toFixed(3);

      const stats = fs.statSync(backupFilePath);
      let size = stats.size / 1024;
      let sizeUnit = 'KB';

      if (size >= 1024) {
        size = size / 1024;
        sizeUnit = 'MB';
      }

      resolve({
        path: backupFilePath,
        time: `${duration} seconds`,
        size: `${size.toFixed(2)} ${sizeUnit}`,
      });
    });

    archive.on('error', (err) => {
      hapusSalinan();
      reject(err);
    });

    archive.pipe(output);

    archive.glob('**/*', {
      cwd: projectPath,
      ignore: [
        'tmp/**',
        'session/**',
        'logs/**',
        'node_modules/**',
        '**/node_modules/**',
        '**/*.zip',

        'database/bot.db',
        'database/bot.db-wal',
        'database/bot.db-shm',
      ],
    });

    if (dbSalinan) archive.file(dbSalinan, { name: 'database/bot.db' });

    archive.finalize();
  });
}

function getnumberbot(input) {
  let number;

  if (input.includes(':')) {

    number = input.split(':')[0];
  } else if (input.includes('@')) {

    number = input.split('@')[0];
  } else {

    number = null;
  }

  return number;
}

function updateVersionInStrings() {
  const files = [
    path.join(process.cwd(), 'strings.js'),
    path.join(process.cwd(), 'index.js'),
    path.join(process.cwd(), 'nolimitz.js'),
    path.join(process.cwd(), 'config.js'),
  ];
  files.forEach((filePath) => {
    try {
      const fileContent = fs.readFileSync(filePath, 'utf-8');
      const updatedContent = fileContent.replace(
        /^║ 📦 Version\s+:.*$/gm,
        `║ 📦 Version   : ${global.version}`,
      );
      fs.writeFileSync(filePath, updatedContent, 'utf-8');
    } catch (error) {
      console.error(
        `Terjadi kesalahan saat memperbarui file ${path.basename(filePath)}: ${error.message}`,
      );
    }
  });
}

function isDocker() {
  const path = '/proc/1/cgroup';
  try {
    const data = fs.readFileSync(path, 'utf8');
    return data.includes('docker');
  } catch (err) {
    return false;
  }
}

function isLinux() {
  return process.platform === 'linux';
}

function isLocal() {
  const interfaces = os.networkInterfaces();
  let isVPS = false;

  for (const name in interfaces) {
    for (const net of interfaces[name]) {
      if (!net.internal && net.family === 'IPv4') {
        if (
          !net.address.startsWith('192.') &&
          !net.address.startsWith('10.') &&
          !net.address.startsWith('127.')
        ) {
          isVPS = true;
        }
      }
    }
  }

  return !isVPS;
}

function convertTime(inputTime) {
  const [hour, minute] = String(inputTime).split(':').map(Number);
  const WIB_OFFSET_JAM = 7;

  const sekarang = new Date();

  const wib = new Date(sekarang.getTime() + WIB_OFFSET_JAM * 3600 * 1000);
  const momen = new Date(
    Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate(), hour - WIB_OFFSET_JAM, minute),
  );

  const jam = String(momen.getHours()).padStart(2, '0');
  const menit = String(momen.getMinutes()).padStart(2, '0');
  return `${jam}:${menit}`;
}

function getTimeRemaining(input = '13:04') {
  const now = new Date();

  const [inputHour, inputMinute] = input.split(':').map(Number);

  const targetDate = new Date(now);
  targetDate.setHours(inputHour, inputMinute, 0, 0);

  if (targetDate <= now) {
    targetDate.setDate(targetDate.getDate() + 1);
  }

  const diffMs = targetDate - now;

  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

  return { hours, minutes };
}

function extractNumbers(text) {

  if (typeof text !== 'string') return '';
  const numbers = text.match(/\d+/g);
  return numbers ? numbers.join('') : '';
}

function extractNumber(jid) {
  return (
    jid
      .replace(/^@/, '')
      .replace(/@s\.whatsapp\.net$/, '')
      .replace(/[^0-9]/g, '') || null
  );
}

async function checkAndInstallModule(moduleName, version = null) {
  let needInstall = false;
  const fullModule = version ? `${moduleName}@${version}` : moduleName;
  let currentVersion = null;

  try {

    const mod = await import(moduleName).catch(() => null);

    if (!mod) {
      console.log(`[⚠] Module '${moduleName}' tidak ditemukan. Akan diinstal.`);
      needInstall = true;
    } else {

      try {
        currentVersion = pkg.default?.version || null;
      } catch {
        currentVersion = null;
      }

      if (version && currentVersion) {
        if (!semver.satisfies(currentVersion, version)) {
          console.log(
            `[⚠] Versi '${moduleName}' saat ini ${currentVersion}, target ${version}. Akan diupdate.`,
          );
          needInstall = true;
        } else {
          console.log(
            `[✔] Module '${moduleName}' versi ${currentVersion} sudah sesuai (${version}).`,
          );
        }
      } else {
        console.log(`[✔] Module '${moduleName}' sudah terinstal.`);
      }
    }
  } catch (err) {
    needInstall = true;
  }

  if (needInstall) {
    await installModule(fullModule, moduleName);
  }
}

async function installModule(fullModule, moduleName) {
  await new Promise((resolve, reject) => {
    const install = spawn('npm', ['install', fullModule], {
      stdio: 'inherit',
      shell: true,
    });

    install.on('close', (code) => {
      if (code === 0) {
        console.log(`[✔] Module '${moduleName}' berhasil diinstal.`);
        resolve();
      } else {
        reject(new Error(`[❌] Gagal menginstal module '${moduleName}'`));
      }
    });
  });
}

async function checkAndInstallModules(modules) {
  for (const module of modules) {
    const [name, version] = module.split('@');
    await checkAndInstallModule(name, version);
  }
}

function cleanText(text) {
  return text.replace(/[\u2066\u2067\u2068\u2069]/g, '');
}

const LOG_INTERVAL = 5000;
const LOG_LIMIT = 30;

const folderPath = path.join(process.cwd(), 'tracking_action');
const filePath = path.join(folderPath, 'info.txt');

let buffer = [];
let timerStarted = false;

function getFormattedTimeWIB() {
  const now = new Date();
  const offsetWIB = 7 * 60;
  const localTime = new Date(now.getTime() + offsetWIB * 60000);
  return localTime
    .toISOString()
    .replace('T', ' ')
    .replace(/\.\d+Z$/, '')
    .slice(0, 19);
}

function flush() {
  if (buffer.length === 0) {
    timerStarted = false;
    return;
  }

  console.log(buffer.join('\n'));

  buffer = [];

  setTimeout(flush, LOG_INTERVAL);
}

function logTracking(data) {
  if (mode != 'development') return;

  const logLine = `[${getFormattedTimeWIB()} WIB ] ${data}`;
  buffer.push(logLine);

  if (!timerStarted) {
    timerStarted = true;
    setTimeout(flush, LOG_INTERVAL);
  }
}

function flushLogs() {

  if (!fs.existsSync(folderPath)) {
    fs.mkdirSync(folderPath, { recursive: true });
  }

  let existingLogs = [];

  if (fs.existsSync(filePath)) {
    const content = fs.readFileSync(filePath, 'utf-8');
    existingLogs = content.split('\n').filter((line) => line.trim() !== '');
  }

  const combinedLogs = [...existingLogs, ...buffer];
  const trimmedLogs = combinedLogs.slice(-LOG_LIMIT);

  fs.writeFile(filePath, trimmedLogs.join('\n'), 'utf-8', (err) => {
    if (err) console.error('Gagal menulis log:', err);
  });

  buffer = [];
  timerStarted = false;
}

async function downloadToBuffer(url, format = 'mp4') {

  const tmpDir = path.resolve(__dirname, '..', 'tmp');
  if (!fs.existsSync(tmpDir)) {
    fs.mkdirSync(tmpDir, { recursive: true });
  }

  const tmpFile = path.join(
    tmpDir,
    `audio_${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${format}`,
  );

  for (let i = 0; i < 2; i++) {
    try {
      return await new Promise((resolve, reject) => {
        axios({
          method: 'get',
          url,
          responseType: 'stream',
          timeout: 60000,
          httpsAgent: agent,
          headers: {
            'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
          },
        })
          .then((response) => {
            const writer = fs.createWriteStream(tmpFile);
            response.data.pipe(writer);
            writer.on('finish', () => {
              fs.readFile(tmpFile, (err, data) => {
                fs.unlink(tmpFile, () => {});
                if (err) return reject(err);
                resolve(data);
              });
            });
            writer.on('error', reject);
          })
          .catch(reject);
      });
    } catch (err) {
      console.log(`Retry download (attempt ${i + 1}) failed:`, err.message);
      if (i === 1) throw err;
    }
  }
}

async function downloadAudio(url) {
  let lastErr;
  for (let i = 0; i < 2; i++) {
    try {
      const response = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 60000,
        httpsAgent: agent,
        headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
      });
      const contentType = String(response.headers['content-type'] || '')
        .split(';')[0]
        .trim();
      if (/text\/html|application\/json/i.test(contentType)) {
        throw new Error(`respons bukan audio (${contentType})`);
      }
      const buffer = Buffer.from(response.data);
      if (buffer.length === 0) {
        throw new Error('File audio gagal diunduh dari server downloader.');
      }
      return {
        buffer,
        mimetype: contentType.startsWith('audio/') ? contentType : 'audio/mp4',
      };
    } catch (err) {
      lastErr = err;
      console.log(`Retry download audio (attempt ${i + 1}) failed:`, err.message);
    }
    if (i === 0) await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  throw lastErr;
}

function getSenderType(jid) {
  if (jid.endsWith('@lid')) return 'lid';
  if (jid.endsWith('@s.whatsapp.net')) return 'user';
  if (jid.endsWith('@c.us')) return 'user-old';
  if (jid.endsWith('@g.us')) return 'group';
  return 'unknown';
}

export {
  validations,
  logTracking,
  downloadToBuffer,
  downloadAudio,
  getMessageType,
  uploadTmpFile,
  cleanText,
  checkAndInstallModules,
  extractNumbers,
  extractNumber,
  generateUniqueFilename,
  createBackup,
  getHari,
  isLocal,
  isDocker,
  isLinux,
  getGreeting,
  downloadFile,
  forceConvertToM4a,
  determineUser,
  reset,
  resetGroupData,
  getnumberbot,
  pickRandom,
  sleep,
  isUrlInText,
  isUrlInTextSelainWa,
  isLinkGrupAtauSaluranWa,
  daftarUrl,
  extractLink,
  isUrlValid,
  warning,
  danger,
  success,
  restaring,
  hariini,
  toText,
  selisihHari,
  formatRemainingTime,
  readMore,
  style,
  random,
  getCurrentTime,
  getCurrentDate,
  clearDirectory,
  getBuffer,
  logWithTime,
  displayMenu,
  log,
  setupSessionDirectory,
  isQuotedMessage,
  bukaEphemeral,
  downloadQuotedMedia,
  downloadMedia,
  resolveMessage,
  extractMedia,
  getContextInfo,
  removeSpace,
  deleteMedia,
  readJsonFile,
  updateJsonEntry,
  addJsonEntry,
  deleteJsonEntry,
  getName,
  sendMessageWithMention,
  sendMessageWithMentionNotQuoted,
  sendImagesWithMention,
  sendImagesWithMentionNotQuoted,
  sendVideoWithMentionNotQuoted,
  normalizeMentionJids,
  sendTextWithMentions,
  sendImageWithMentions,
  formatDuration,
  checkIfAdmin,
  reply,
  convertAudioToCompatibleFormat,
  convertAudioToOpus,
  isURL,
  fetchJson,
  updateVersionInStrings,
  convertTime,
  getTimeRemaining,
  deleteFolderRecursive,
  getSenderType,
  convertToJid,
  resolveSendableJid,
};
