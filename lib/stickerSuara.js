import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import webpmux from 'node-webpmux';
import { prepareWAMessageMedia, generateWAMessageFromContent } from 'baileys';

import { downloadQuotedMedia } from './utils.js';
import { ingatStikerSuara } from './stickerAudioCache.js';

const webp = webpmux.default || webpmux;

export const MIME_AUDIO_STIKER = 'audio/ogg; codecs=opus';

export function fieldMedia(up, mimetype) {
  return {
    url: up.url,
    directPath: up.directPath,
    mediaKey: up.mediaKey,
    fileSha256: up.fileSha256,
    fileEncSha256: up.fileEncSha256,
    fileLength: up.fileLength,
    mediaKeyTimestamp: up.mediaKeyTimestamp,
    mimetype,
  };
}

export function audioDariStiker(stickerMessage) {
  return bersihkanAudio(stickerMessage?.audioMessage);
}

export function bersihkanAudio(audio) {
  if (!audio) return null;
  if (!audio.mediaKey || !(audio.directPath || audio.url)) return null;
  const { contextInfo: _buang, ...bersih } = audio;
  return bersih;
}

export async function unggahUlangAudio(sock, remoteJid, audioLama, asal = {}) {
  const buffer = await unduhAudioStiker(remoteJid, audioLama, asal);
  const mimetype = audioLama.mimetype || MIME_AUDIO_STIKER;
  const { audioMessage } = await prepareWAMessageMedia(
    { audio: buffer, mimetype, ptt: false },
    { upload: sock.waUploadToServer },
  );
  return {
    ...audioMessage,
    seconds: audioLama.seconds ?? audioMessage.seconds ?? undefined,
    ptt: false,
  };
}

export async function unduhAudioStiker(remoteJid, audioLama, asal = {}) {
  const namaFile = await downloadQuotedMedia({
    key: { remoteJid, id: asal.stanzaId },
    message: {
      extendedTextMessage: {
        text: '',
        contextInfo: {
          stanzaId: asal.stanzaId,
          participant: asal.participant,
          quotedMessage: { audioMessage: audioLama },
        },
      },
    },
  });
  const filePath = namaFile ? path.join('tmp', namaFile) : null;
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('Suara stiker tidak bisa diunduh.');
  }

  try {
    return fs.readFileSync(filePath);
  } finally {
    fs.rmSync(filePath, { force: true });
  }
}

let cacheMediaConn = null;

async function mediaConn(sock) {
  if (cacheMediaConn && Date.now() + 30_000 < cacheMediaConn.expiresAtMs) return cacheMediaConn;
  const res = await sock.query(
    {
      tag: 'iq',
      attrs: { to: 's.whatsapp.net', type: 'set', xmlns: 'w:m' },
      content: [{ tag: 'media_conn', attrs: {} }],
    },
    20_000,
  );
  const node = (Array.isArray(res?.content) ? res.content : []).find((c) => c.tag === 'media_conn');
  const auth = node?.attrs?.auth;
  const ttl = Number(node?.attrs?.ttl) || 0;
  const hosts = (Array.isArray(node?.content) ? node.content : [])
    .filter((h) => h.tag === 'host' && h.attrs?.hostname)
    .map((h) => ({ hostname: h.attrs.hostname, isFallback: h.attrs.type === 'fallback' }));
  if (!auth || !ttl || !hosts.length) throw new Error('media_conn tidak valid');
  cacheMediaConn = { auth, hosts, expiresAtMs: ttl >= 1e9 ? ttl * 1000 : Date.now() + ttl * 1000 };
  return cacheMediaConn;
}

async function unggahMediaSaluran(client, buffer, jenis, mimetype) {
  let terakhir;
  for (let coba = 0; coba < 2; coba++) {
    if (coba) cacheMediaConn = null;
    const conn = await mediaConn(client);
    const sha = crypto.createHash('sha256').update(buffer).digest();
    const token = sha.toString('base64url');
    const mediaId = String(crypto.randomInt(0, 2 ** 47));
    for (const host of [...conn.hosts].sort((a, b) => a.isFallback - b.isFallback)) {
      const url =
        `https://${host.hostname}/newsletter/newsletter-${jenis}/${token}` +
        `?auth=${encodeURIComponent(conn.auth)}&token=${encodeURIComponent(token)}&media_id=${mediaId}`;
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'content-type': mimetype,
            'content-length': String(buffer.length),
            origin: 'https://web.whatsapp.com',
          },
          body: buffer,
          signal: AbortSignal.timeout(60_000),
        });
        const teks = await res.text();
        if (!res.ok) throw new Error(`HTTP ${res.status}: ${teks.slice(0, 200)}`);
        const json = JSON.parse(teks);
        if (!json.url || !json.direct_path) throw new Error('respons upload tanpa url/direct_path');
        return { url: json.url, directPath: json.direct_path, fileSha256: sha, fileLength: buffer.length };
      } catch (error) {
        terakhir = error;
      }
    }
  }
  throw new Error(`Upload suara ke jalur saluran gagal: ${terakhir?.message || terakhir}`);
}

export async function kirimStikerKeSaluran(sock, newsletterJid, { webpBuffer, isAnimated, audio }) {
  let audioMessage;
  if (audio?.buffer) {
    const mimetype = audio.mimetype || MIME_AUDIO_STIKER;
    const up = await unggahMediaSaluran(sock, audio.buffer, 'audio', mimetype);
    audioMessage = {
      url: up.url,
      directPath: up.directPath,
      mimetype,
      fileSha256: up.fileSha256,
      fileLength: up.fileLength,
      seconds: audio.seconds ?? undefined,
      ptt: false,
    };
  }

  const upSticker = await unggahMediaSaluran(sock, webpBuffer, 'sticker', 'image/webp');
  const dims = await ukuranWebp(webpBuffer);
  const stickerMessage = {
    url: upSticker.url,
    directPath: upSticker.directPath,
    mimetype: 'image/webp',
    fileSha256: upSticker.fileSha256,
    fileLength: upSticker.fileLength,
    ...dims,
    isAnimated: !!isAnimated,
    ...(audioMessage ? { audioMessage } : {}),
  };

  const msg = generateWAMessageFromContent(
    newsletterJid,
    { stickerMessage },
    { userJid: sock.user?.id },
  );
  await sock.relayMessage(newsletterJid, msg.message, { messageId: msg.key.id });
  return msg;
}

async function ukuranWebp(webpBuffer) {
  try {
    const img = new webp.Image();
    await img.load(webpBuffer);
    if (img.width > 0 && img.height > 0) return { width: img.width, height: img.height };
  } catch {

  }
  return { width: 512, height: 512 };
}

export async function kirimStikerSuara(
  sock,
  remoteJid,
  { webpBuffer, isAnimated, audioMessage, quoted, langkah = (_n, _ms, fn) => fn() },
) {
  const { stickerMessage: uploadedSticker } = await langkah('upload stiker', 60_000, () =>
    prepareWAMessageMedia({ sticker: webpBuffer }, { upload: sock.waUploadToServer }),
  );

  const stickerMessage = {
    ...uploadedSticker,
    ...(await ukuranWebp(webpBuffer)),
    isAnimated: !!isAnimated,
    audioMessage,
  };

  const hasil = await langkah('kirim stiker suara', null, async () => {
    const msg = generateWAMessageFromContent(
      remoteJid,
      { stickerMessage },
      quoted ? { quoted, userJid: sock.user?.id } : { userJid: sock.user?.id },
    );
    await sock.relayMessage(remoteJid, msg.message, { messageId: msg.key.id });
    return msg;
  });

  ingatStikerSuara(remoteJid, hasil?.key?.id, audioMessage, stickerMessage.fileSha256);
  return hasil;
}
