import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import ff from 'fluent-ffmpeg';
import { path as ffmpegPath } from '@ffmpeg-installer/ffmpeg';
import ApiAutoresbotModule from 'api-autoresbot';
import config from '../config.js';
import { downloadQuotedMedia, downloadMedia, deleteMedia } from './utils.js';
import { normalizeImageBuffer } from './imageNormalizer.js';
import { uploadImageFile } from './uploader.js';

const ApiAutoresbot = ApiAutoresbotModule.default || ApiAutoresbotModule;

ff.setFfmpegPath(ffmpegPath);

const MEDIA_DIR = path.join(process.cwd(), 'database', 'media');

function webpAnimasi(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 16) return false;
  if (buffer.subarray(0, 4).toString('ascii') !== 'RIFF') return false;
  if (buffer.subarray(8, 12).toString('ascii') !== 'WEBP') return false;

  const awal = buffer.subarray(0, Math.min(buffer.length, 4096)).toString('latin1');
  return awal.includes('ANIM') || awal.includes('ANMF');
}

const fileSementara = (ext) =>
  path.join(os.tmpdir(), `sapaan_${crypto.randomBytes(6).toString('hex')}.${ext}`);

async function webpAnimasiKeMp4(isiWebp) {
  const sharp = (await import('sharp')).default;
  const gif = await sharp(isiWebp, { animated: true }).gif().toBuffer();
  if (!gif?.length) throw new Error('hasil konversi ke gif kosong');

  const berkasGif = fileSementara('gif');
  const berkasMp4 = fileSementara('mp4');
  fs.writeFileSync(berkasGif, gif);

  try {
    await new Promise((resolve, reject) => {
      ff(berkasGif)
        .on('error', reject)
        .on('end', () => resolve(true))

        .outputOptions([
          '-movflags',
          'faststart',
          '-pix_fmt',
          'yuv420p',
          '-vf',
          'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        ])
        .save(berkasMp4);
    });

    const hasil = fs.readFileSync(berkasMp4);
    if (!hasil.length) throw new Error('hasil konversi ke mp4 kosong');
    return hasil;
  } finally {
    for (const berkas of [berkasGif, berkasMp4]) {
      try {
        fs.unlinkSync(berkas);
      } catch {

      }
    }
  }
}

async function stikerGerakKeVideo(namaFile) {
  const asal = path.join(MEDIA_DIR, namaFile);
  const fileBaru = `${path.parse(namaFile).name}.mp4`;
  const tujuan = path.join(MEDIA_DIR, fileBaru);

  try {
    fs.writeFileSync(tujuan, await webpAnimasiKeMp4(fs.readFileSync(asal)));
    return fileBaru;
  } catch (error) {
    console.warn(
      '[SAPAAN] Konversi stiker di server gagal, mencoba lewat API:',
      error?.message || error,
    );
  }

  const url = await uploadImageFile(asal, {
    convert: false,
    label: 'SAPAAN',
  });

  const api = new ApiAutoresbot(config.APIKEY);
  const buffer = await api.getBuffer('/api/convert/webptovideo', { url });
  if (!buffer?.length) throw new Error('hasil konversi kosong');

  fs.writeFileSync(tujuan, buffer);
  return fileBaru;
}

function deteksiMediaSapaan({ isQuoted, type, message }) {
  const tipePesan = isQuoted ? isQuoted.type : type;
  if (!['image', 'video', 'sticker'].includes(tipePesan)) return null;

  const gif = Boolean(
    isQuoted ? isQuoted.content?.gifPlayback : message?.message?.videoMessage?.gifPlayback,
  );

  return { tipePesan, gif };
}

async function simpanMediaSapaan(message, isQuoted, { tipePesan, gif }) {
  const file = isQuoted
    ? await downloadQuotedMedia(message, true)
    : await downloadMedia(message, true);

  if (!file) return null;

  if (tipePesan === 'sticker') {
    const asal = path.join(MEDIA_DIR, file);

    try {
      const isiStiker = fs.readFileSync(asal);

      if (webpAnimasi(isiStiker)) {
        const fileBaru = await stikerGerakKeVideo(file);
        if (fileBaru !== file) deleteMedia(file);
        return { tipe: 'video', file: fileBaru, gif: true };
      }

      const hasil = await normalizeImageBuffer(isiStiker);
      const fileBaru = `${path.parse(file).name}.jpg`;

      fs.writeFileSync(path.join(MEDIA_DIR, fileBaru), hasil.buffer);
      if (fileBaru !== file) deleteMedia(file);

      return { tipe: 'image', file: fileBaru, gif: false };
    } catch (error) {
      console.error('[SAPAAN] Gagal memproses stiker:', error?.message || error);
      deleteMedia(file);
      return {
        error:
          '⚠️ _Stiker ini gagal diproses._\n\n_Coba kirim sebagai foto/video biasa, atau pakai stiker lain._',
      };
    }
  }

  return { tipe: tipePesan === 'video' ? 'video' : 'image', file, gif };
}

function labelMedia({ tipe, gif }) {
  if (tipe === 'video') return gif ? 'GIF sendiri' : 'Video sendiri';
  return 'Foto sendiri';
}

export { deteksiMediaSapaan, simpanMediaSapaan, labelMedia };
