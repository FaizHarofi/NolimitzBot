import fs from 'fs';
import path from 'path';

import { createBoundedMap } from './boundedStore.js';
import { extractMedia, getContextInfo } from './utils.js';

const JENIS_VISUAL = new Set(['sticker', 'image', 'video']);

const ingatan = createBoundedMap({ max: 1000, ttl: 6 * 60 * 60 * 1000 });

const EKSTENSI_AUDIO = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|amr|wma|3gp)$/i;

function mediaSa(content) {
  const media = extractMedia(content);
  if (media?.mediaType !== 'document') return media;
  const m = media.mediaMessage || {};
  const audio = /^audio\//i.test(m.mimetype || '') || EKSTENSI_AUDIO.test(m.fileName || '');
  return audio ? { ...media, mediaType: 'audio' } : media;
}

const kunci = (remoteJid, id) => `${remoteJid}|${id}`;

function visualDibalasAudio(audioContent) {
  const media = mediaSa(audioContent);
  if (media?.mediaType !== 'audio') return null;

  const ctx = media.mediaMessage?.contextInfo ?? getContextInfo(audioContent);
  const quoted = ctx?.quotedMessage;
  if (!quoted) return null;

  const visual = extractMedia(quoted);
  if (!visual || !JENIS_VISUAL.has(visual.mediaType)) return null;

  const m = visual.mediaMessage;
  if (!m?.mediaKey || !(m.directPath || m.url)) return null;

  return { quoted, stanzaId: ctx.stanzaId, participant: ctx.participant };
}

function ingatVisualDibalasVN(remoteJid, message) {
  const id = message?.key?.id;
  if (!remoteJid || !id) return;
  const hasil = visualDibalasAudio(message);
  if (hasil) ingatan.set(kunci(remoteJid, id), hasil);
}

function cariVisualDibalasVN(remoteJid, idVN) {
  if (!remoteJid || !idVN) return null;
  return ingatan.get(kunci(remoteJid, idVN)) ?? null;
}

const MASA_PILIHAN = 60 * 1000;
const pilihan = createBoundedMap({ max: 500, ttl: MASA_PILIHAN });

function simpanPilihan(remoteJid, user, jenis, media) {
  pilihan.set(kunci(remoteJid, user), { jenis, ...media });
}

function ambilPilihan(remoteJid, user) {
  return pilihan.get(kunci(remoteJid, user)) ?? null;
}

function hapusPilihan(remoteJid, user) {
  pilihan.delete(kunci(remoteJid, user));
}

const stikerSuara = createBoundedMap({ max: 1000, ttl: 6 * 60 * 60 * 1000 });

const FILE_STIKER_SUARA = path.join('database', 'additional', 'stiker_suara.json');
const MAKS_DISK = 500;
const TTL_DISK = 14 * 24 * 60 * 60 * 1000;

function keJson(_k, nilai) {
  const asli = this?.[_k];
  if (asli instanceof Uint8Array) return { __b64: Buffer.from(asli).toString('base64') };
  if (typeof asli === 'bigint') return Number(asli);
  if (asli && typeof asli === 'object' && 'low' in asli && 'high' in asli && Object.keys(asli).length <= 3) {
    return asli.high * 2 ** 32 + (asli.low >>> 0);
  }
  return nilai;
}

function dariJson(_k, nilai) {
  return nilai && typeof nilai === 'object' && typeof nilai.__b64 === 'string'
    ? Buffer.from(nilai.__b64, 'base64')
    : nilai;
}

let disk = null;
function muatDisk() {
  if (disk) return disk;
  try {
    disk = JSON.parse(fs.readFileSync(FILE_STIKER_SUARA, 'utf8'), dariJson) || {};
  } catch {
    disk = {};
  }
  return disk;
}

let timerSimpan = null;
function simpanDisk() {
  if (timerSimpan) return;
  timerSimpan = setTimeout(() => {
    timerSimpan = null;
    try {
      const batas = Date.now() - TTL_DISK;
      const entri = Object.entries(muatDisk())
        .filter(([, v]) => v?.t > batas)
        .slice(-MAKS_DISK);
      disk = Object.fromEntries(entri);
      fs.mkdirSync(path.dirname(FILE_STIKER_SUARA), { recursive: true });
      fs.writeFileSync(FILE_STIKER_SUARA, JSON.stringify(disk, keJson));
    } catch (error) {
      console.warn('[STIKER SUARA] ingatan gagal disimpan:', error?.message || error);
    }
  }, 2000);
  timerSimpan.unref?.();
}

function kunciSidik(fileSha256) {
  if (!fileSha256) return null;
  const b64 = typeof fileSha256 === 'string' ? fileSha256 : Buffer.from(fileSha256).toString('base64');
  return b64 ? `sha|${b64}` : null;
}

function simpanIngatan(k, audioMessage) {
  stikerSuara.set(k, audioMessage);
  const d = muatDisk();
  delete d[k];
  d[k] = { t: Date.now(), audio: audioMessage };
}

function ambilIngatan(k) {
  const diRam = stikerSuara.get(k);
  if (diRam) return diRam;
  const diDisk = muatDisk()[k];
  return diDisk?.audio && diDisk.t > Date.now() - TTL_DISK ? diDisk.audio : null;
}

function ingatStikerSuara(remoteJid, id, audioMessage, fileSha256Stiker) {
  if (!audioMessage) return;
  const kunciList = [remoteJid && id ? kunci(remoteJid, id) : null, kunciSidik(fileSha256Stiker)].filter(Boolean);
  if (!kunciList.length) return;
  for (const k of kunciList) simpanIngatan(k, audioMessage);
  simpanDisk();
}

function cariStikerSuara(remoteJid, id, fileSha256Stiker) {
  const lewatId = remoteJid && id ? ambilIngatan(kunci(remoteJid, id)) : null;
  if (lewatId) return lewatId;
  const k = kunciSidik(fileSha256Stiker);
  return k ? ambilIngatan(k) : null;
}

function ingatStikerSuaraMasuk(remoteJid, message) {
  const media = extractMedia(message);
  if (media?.mediaType !== 'sticker') return;
  const audio = media.mediaMessage?.audioMessage;
  if (audio?.mediaKey) ingatStikerSuara(remoteJid, message?.key?.id, audio, media.mediaMessage?.fileSha256);
}

export {
  mediaSa,
  ingatStikerSuara,
  cariStikerSuara,
  ingatStikerSuaraMasuk,
  visualDibalasAudio,
  ingatVisualDibalasVN,
  cariVisualDibalasVN,
  simpanPilihan,
  ambilPilihan,
  hapusPilihan,
  MASA_PILIHAN,
};
