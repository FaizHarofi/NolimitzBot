import fs from 'fs';
import os from 'os';
const { tmpdir } = os;
import crypto from 'crypto';
import ff from 'fluent-ffmpeg';
import { path as ffmpegPath } from '@ffmpeg-installer/ffmpeg';
import webp from 'node-webpmux';
import path from 'path';
import FileType from 'file-type';
import { tanganiErrorDisk } from './diskGuard.js';

ff.setFfmpegPath(ffmpegPath);

function pastikanDirTmp() {
  try {
    fs.mkdirSync(os.tmpdir(), { recursive: true });
  } catch {

  }
}

function hapusSementara(...berkas) {
  for (const file of berkas) {
    if (typeof file !== 'string') continue;
    try {
      fs.unlinkSync(file);
    } catch {

    }
  }
}

async function gifToWebp(media) {
  const tmpFileOut = path.join(
    os.tmpdir(),
    `${crypto.randomBytes(6).readUIntLE(0, 6).toString(36)}.webp`,
  );
  const tmpFileIn = path.join(
    os.tmpdir(),
    `${crypto.randomBytes(6).readUIntLE(0, 6).toString(36)}.gif`,
  );

  try {

    pastikanDirTmp();
    fs.writeFileSync(tmpFileIn, media);

    await new Promise((resolve, reject) => {
      ff(tmpFileIn)
        .on('error', reject)
        .on('end', () => resolve(true))
        .outputOptions([
          '-vcodec',
          'libwebp',
          '-vf',
          'fps=15,scale=320:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse',
        ])
        .toFormat('webp')
        .save(tmpFileOut);
    });

    return fs.readFileSync(tmpFileOut);
  } catch (error) {

    console.error('Terjadi kesalahan:', error);
    throw error;
  } finally {
    hapusSementara(tmpFileIn, tmpFileOut);
  }
}

async function webpToImage(webpData) {
  const tmpFileOut = path.join(
    tmpdir(),
    `${crypto.randomBytes(6).readUIntLE(0, 6).toString(36)}.jpg`,
  );
  const tmpFileIn = path.join(
    tmpdir(),
    `${crypto.randomBytes(6).readUIntLE(0, 6).toString(36)}.webp`,
  );

  try {
    pastikanDirTmp();
    fs.writeFileSync(tmpFileIn, webpData);

    await new Promise((resolve, reject) => {
      ff(tmpFileIn)
        .on('error', reject)
        .on('end', () => resolve(true))
        .addOutputOptions([
          '-vcodec',
          'mjpeg',
          '-q:v',
          '2',
          '-vf',
          'fps=15',
        ])
        .toFormat('image2')
        .save(tmpFileOut);
    });

    return fs.readFileSync(tmpFileOut);
  } finally {
    hapusSementara(tmpFileIn, tmpFileOut);
  }
}

const UKURAN_STIKER = 512;

const BATAS_STIKER_ANIMASI = 500 * 1024;

function bacaFrameWebp(media) {
  const frames = [];
  if (!Buffer.isBuffer(media) || media.length < 12) return frames;
  if (media.toString('ascii', 8, 12) !== 'WEBP') return frames;

  let off = 12;
  while (off + 8 <= media.length) {
    const tag = media.toString('ascii', off, off + 4);
    const size = media.readUInt32LE(off + 4);
    if (tag === 'ANMF' && off + 8 + 16 <= media.length) {
      const p = off + 8;
      frames.push({

        x: media.readUIntLE(p, 3) * 2,
        y: media.readUIntLE(p + 3, 3) * 2,
        w: media.readUIntLE(p + 6, 3) + 1,
        h: media.readUIntLE(p + 9, 3) + 1,
        durasi: media.readUIntLE(p + 12, 3),
      });
    }
    off += 8 + size + (size % 2);
    if (size === 0) break;
  }
  return frames;
}

const AMBANG_GAMBAR_ULANG = 0.9;

async function bersihkanSisaFrameWebp(media) {
  try {
    const frames = bacaFrameWebp(media);
    if (frames.length < 2) return media;

    const sharp = (await import('sharp')).default;
    const meta = await sharp(media, { animated: true }).metadata();
    const W = meta.width;
    const H = meta.pageHeight || meta.height;
    if (!W || !H) return media;

    const menutupKanvas = (r) => r.x === 0 && r.y === 0 && r.w >= W && r.h >= H;

    const terakhir = frames[frames.length - 1];

    if (menutupKanvas(terakhir)) return media;

    const ambilFrame = async (n) => {
      const { data, info } = await sharp(media, { page: n })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      return info.width === W && info.height === H ? data : null;
    };

    const pertamaPenuh = menutupKanvas(frames[0]);
    const pelat = pertamaPenuh ? await ambilFrame(0) : Buffer.alloc(W * H * 4, 0);
    if (!pelat) return media;

    const tempel = (tujuan, sumber, r) => {
      const lebar = Math.min(r.w, W - r.x);
      if (lebar <= 0) return;
      for (let yy = 0; yy < r.h; yy++) {
        const Y = r.y + yy;
        if (Y >= H) break;
        const awal = (Y * W + r.x) * 4;
        sumber.copy(tujuan, awal, awal, awal + lebar * 4);
      }
    };

    const kanvas = Buffer.from(pelat);
    let dataTerakhir = null;
    for (let n = pertamaPenuh ? 1 : 0; n < frames.length; n++) {
      const data = await ambilFrame(n);
      if (!data) return media;
      tempel(kanvas, data, frames[n]);
      if (n === frames.length - 1) dataTerakhir = data;
    }
    if (!dataTerakhir) return media;

    const bersih = Buffer.from(pelat);
    tempel(bersih, dataTerakhir, terakhir);

    let total = 0;
    let didalam = 0;
    for (let y = 0; y < H; y++) {
      const baris = y * W;
      const dalamBarisTerakhir = y >= terakhir.y && y < terakhir.y + terakhir.h;
      for (let x = 0; x < W; x++) {
        const i = (baris + x) * 4;
        if (kanvas.readUInt32LE(i) === pelat.readUInt32LE(i)) continue;
        total++;
        if (dalamBarisTerakhir && x >= terakhir.x && x < terakhir.x + terakhir.w) didalam++;
      }
    }

    if (!total || total === didalam) return media;
    if (didalam / total < AMBANG_GAMBAR_ULANG) return media;

    const webpBersih = await sharp(bersih, { raw: { width: W, height: H, channels: 4 } })
      .webp({ lossless: true, effort: 4 })
      .toBuffer();

    const hasil = gantiFrameTerakhir(media, webpBersih, { durasi: terakhir.durasi });
    if (hasil) return hasil;

    const img = new webp.Image();
    await img.load(media);

    img.frames[img.frames.length - 1] = await webp.Image.generateFrame({
      buffer: webpBersih,
      x: 0,
      y: 0,
      delay: terakhir.durasi,
      blend: false,
      dispose: false,
    });

    return pulihkanFlagAlpha(await img.save(null), media);
  } catch (error) {

    console.warn('[STICKER] Gagal merapikan webp animasi:', error?.message || error);
    return media;
  }
}

async function webpKeStiker(media) {

  const sumber = await bersihkanSisaFrameWebp(media);

  let sudahPas = false;
  try {
    const img = new webp.Image();
    await img.load(sumber);
    sudahPas = img.width === UKURAN_STIKER && img.height === UKURAN_STIKER;
  } catch {
    return sumber;
  }

  if (sudahPas) return sumber;

  try {
    const sharp = (await import('sharp')).default;
    return await sharp(sumber, { animated: true })
      .resize(UKURAN_STIKER, UKURAN_STIKER, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      })
      .webp({ quality: 75 })
      .toBuffer();
  } catch (error) {

    console.warn('[STICKER] Resize webp gagal, dikirim apa adanya:', error?.message || error);
    return sumber;
  }
}

async function imageToWebp(media) {

  const tipeAsli = await FileType.fromBuffer(media);
  if (tipeAsli?.mime === 'image/webp') return webpKeStiker(media);

  if (tipeAsli?.mime === 'image/gif') {
    try {
      return await videoToWebp(media);
    } catch (error) {
      const ringkas = String(error?.message || error).split('\n')[0];
      console.warn('[STICKER] GIF via ffmpeg gagal, pakai sharp:', ringkas);
    }
  }

  try {
    const sharp = (await import('sharp')).default;

    let hasil;
    for (const quality of [75, 50, 35, 20]) {
      hasil = await sharp(media, { animated: true })
        .resize(UKURAN_STIKER, UKURAN_STIKER, {
          fit: 'contain',
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        })
        .webp({ quality })
        .toBuffer();
      if (hasil.length <= BATAS_STIKER_ANIMASI) break;
    }
    return hasil;
  } catch (error) {
    console.warn(
      '[STICKER] sharp gagal untuk gambar diam, fallback ke ffmpeg:',
      error?.message || error,
    );
  }

  const tmpFileOut = path.join(
    tmpdir(),
    `${crypto.randomBytes(6).readUIntLE(0, 6).toString(36)}.webp`,
  );
  const tmpFileIn = path.join(
    tmpdir(),
    `${crypto.randomBytes(6).readUIntLE(0, 6).toString(36)}.jpg`,
  );

  try {
    pastikanDirTmp();
    fs.writeFileSync(tmpFileIn, media);

    await new Promise((resolve, reject) => {
      ff(tmpFileIn)
        .on('error', reject)
        .on('end', () => resolve(true))
        .addOutputOptions([
          '-vcodec',
          'libwebp',
          '-vf',

          "scale='min(512,iw)':min'(512,ih)':force_original_aspect_ratio=decrease,fps=15, pad=512:512:-1:-1:color=white@0.0, split [a][b]; [a] palettegen=reserve_transparent=on:transparency_color=ffffff [p]; [b][p] paletteuse",
        ])
        .toFormat('webp')
        .save(tmpFileOut);
    });

    return fs.readFileSync(tmpFileOut);
  } finally {
    hapusSementara(tmpFileIn, tmpFileOut);
  }
}

const TANGGA_STIKER_VIDEO = [
  { fps: 15, q: 50, isi: 512 },
  { fps: 12, q: 40, isi: 512 },
  { fps: 10, q: 30, isi: 400 },
  { fps: 8, q: 20, isi: 320 },
  { fps: 6, q: 15, isi: 256 },
];

async function videoToWebp(media) {
  const { buffer } = await videoKeStiker(media);
  if (buffer.length > BATAS_STIKER_ANIMASI) {
    console.warn(
      `[STICKER] Stiker video tetap ${Math.round(buffer.length / 1024)} KB ` +
        `(batas ${BATAS_STIKER_ANIMASI / 1024} KB), bisa ditolak WhatsApp.`,
    );
  }
  return buffer;
}

async function videoKeStiker(media, tangga = TANGGA_STIKER_VIDEO) {
  const acak = () => crypto.randomBytes(6).readUIntLE(0, 6).toString(36);
  const tmpFileIn = path.join(tmpdir(), `${acak()}.mp4`);
  const tmpFileOut = path.join(tmpdir(), `${acak()}.webp`);

  const encode = ({ fps, q, isi, durasi = 5 }) =>
    new Promise((resolve, reject) => {
      ff(tmpFileIn)
        .on('error', reject)
        .on('end', () => resolve(true))
        .addOutputOptions([
          '-vcodec',
          'libwebp',
          '-vf',
          `scale='min(${isi},iw)':'min(${isi},ih)':force_original_aspect_ratio=decrease,` +
            `fps=${fps},pad=${UKURAN_STIKER}:${UKURAN_STIKER}:-1:-1:color=white@0.0,format=yuva420p`,
          '-lossless',
          '0',
          '-q:v',
          String(q),
          '-compression_level',
          '4',
          '-loop',
          '0',
          '-ss',
          '00:00:00',
          '-t',
          String(durasi),
          '-an',
          '-vsync',
          '0',
        ])
        .toFormat('webp')
        .save(tmpFileOut);
    });

  try {
    pastikanDirTmp();
    fs.writeFileSync(tmpFileIn, media);

    let hasil;
    let dipakai;
    for (const opsi of tangga) {
      await encode(opsi);
      hasil = fs.readFileSync(tmpFileOut);
      dipakai = opsi;
      if (hasil.length <= BATAS_STIKER_ANIMASI) break;
    }
    return { buffer: hasil, opsi: dipakai };
  } finally {
    hapusSementara(tmpFileIn, tmpFileOut);
  }
}

function packId(metadata = {}) {
  return crypto
    .createHash('sha256')
    .update(`${metadata.packname ?? ''}|${metadata.author ?? ''}`)
    .digest('hex');
}

function bangunExif(metadata) {
  const json = {
    'sticker-pack-id': packId(metadata),
    'sticker-pack-name': metadata.packname,
    'sticker-pack-publisher': metadata.author,
    emojis: metadata.categories ? metadata.categories : [''],
  };
  const exifAttr = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41, 0x57, 0x07, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x16, 0x00, 0x00, 0x00,
  ]);
  const jsonBuff = Buffer.from(JSON.stringify(json), 'utf-8');
  const exif = Buffer.concat([exifAttr, jsonBuff]);
  exif.writeUIntLE(jsonBuff.length, 14, 4);
  return exif;
}

const VP8X_FLAG_EXIF = 0x08;

function bacaChunkWebp(media) {
  if (media.length < 12) return null;
  if (media.toString('ascii', 0, 4) !== 'RIFF') return null;
  if (media.toString('ascii', 8, 12) !== 'WEBP') return null;

  const chunks = [];
  let offset = 12;
  while (offset + 8 <= media.length) {
    const tag = media.toString('ascii', offset, offset + 4);
    const size = media.readUInt32LE(offset + 4);
    const akhir = offset + 8 + size + (size % 2);
    if (akhir > media.length) return null;
    chunks.push({ tag, data: media.subarray(offset + 8, offset + 8 + size) });
    offset = akhir;
  }
  return chunks.length ? chunks : null;
}

function susunChunkWebp(chunks) {
  const isi = Buffer.concat(
    chunks.flatMap(({ tag, data }) => {
      const header = Buffer.alloc(8);
      header.write(tag, 0, 'ascii');
      header.writeUInt32LE(data.length, 4);
      return data.length % 2 ? [header, data, Buffer.alloc(1)] : [header, data];
    }),
  );
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(4 + isi.length, 4);
  header.write('WEBP', 8, 'ascii');
  return Buffer.concat([header, isi]);
}

const VP8X_FLAG_ALPHA = 0x10;

function pulihkanFlagAlpha(hasil, asli) {
  try {
    const vp8xAsli = bacaChunkWebp(asli)?.find((c) => c.tag === 'VP8X');
    if (!vp8xAsli || !(vp8xAsli.data[0] & VP8X_FLAG_ALPHA)) return hasil;

    const chunks = bacaChunkWebp(hasil);
    const vp8x = chunks?.find((c) => c.tag === 'VP8X');
    if (!vp8x || vp8x.data[0] & VP8X_FLAG_ALPHA) return hasil;

    const flags = Buffer.from(vp8x.data);
    flags[0] |= VP8X_FLAG_ALPHA;
    vp8x.data = flags;
    return susunChunkWebp(chunks);
  } catch {
    return hasil;
  }
}

function gantiFrameTerakhir(media, webpFrame, { durasi }) {
  const chunks = bacaChunkWebp(media);
  const sumber = bacaChunkWebp(webpFrame);
  if (!chunks || !sumber) return null;

  let posisi = -1;
  chunks.forEach((c, i) => {
    if (c.tag === 'ANMF') posisi = i;
  });
  if (posisi < 0) return null;

  const isiGambar = sumber.filter((c) => ['ALPH', 'VP8 ', 'VP8L'].includes(c.tag));
  if (!isiGambar.some((c) => c.tag === 'VP8 ' || c.tag === 'VP8L')) return null;

  let lebar;
  let tinggi;
  const vp8l = isiGambar.find((c) => c.tag === 'VP8L');
  if (vp8l) {

    const bits = vp8l.data.readUInt32LE(1);
    lebar = (bits & 0x3fff) + 1;
    tinggi = ((bits >> 14) & 0x3fff) + 1;
  } else {
    const vp8x = sumber.find((c) => c.tag === 'VP8X');
    if (!vp8x) return null;
    lebar = vp8x.data.readUIntLE(4, 3) + 1;
    tinggi = vp8x.data.readUIntLE(7, 3) + 1;
  }

  const header = Buffer.alloc(16);
  header.writeUIntLE(0, 0, 3);
  header.writeUIntLE(0, 3, 3);
  header.writeUIntLE(lebar - 1, 6, 3);
  header.writeUIntLE(tinggi - 1, 9, 3);
  header.writeUIntLE(Math.min(durasi ?? 0, 0xffffff), 12, 3);
  header[15] = 0x02;

  const isi = susunChunkWebp(isiGambar).subarray(12);
  chunks[posisi] = { tag: 'ANMF', data: Buffer.concat([header, isi]) };
  return susunChunkWebp(chunks);
}

function sisipkanExif(media, exif) {
  const chunks = bacaChunkWebp(media);
  if (!chunks) return null;

  const vp8x = chunks.find((chunk) => chunk.tag === 'VP8X');
  if (!vp8x || vp8x.data.length < 1) return null;

  const hasil = chunks.filter((chunk) => chunk.tag !== 'EXIF');

  const flags = Buffer.from(vp8x.data);
  flags[0] |= VP8X_FLAG_EXIF;
  vp8x.data = flags;

  hasil.push({ tag: 'EXIF', data: exif });
  return susunChunkWebp(hasil);
}

async function simpanDenganExif(wMedia, metadata) {
  if (!metadata.packname && !metadata.author) return undefined;

  const exif = bangunExif(metadata);
  const tmpFileOut = path.join(
    tmpdir(),
    `${crypto.randomBytes(6).readUIntLE(0, 6).toString(36)}.webp`,
  );

  const utuh = sisipkanExif(wMedia, exif);
  if (utuh) {
    try {
      pastikanDirTmp();
      fs.writeFileSync(tmpFileOut, utuh);
    } catch (error) {

      hapusSementara(tmpFileOut);
      throw error;
    }
    return tmpFileOut;
  }

  const tmpFileIn = path.join(
    tmpdir(),
    `${crypto.randomBytes(6).readUIntLE(0, 6).toString(36)}.webp`,
  );
  try {
    pastikanDirTmp();
    fs.writeFileSync(tmpFileIn, wMedia);

    const img = new webp.Image();
    await img.load(tmpFileIn);
    img.exif = exif;
    await img.save(tmpFileOut);
    return tmpFileOut;
  } catch (error) {
    hapusSementara(tmpFileOut);
    throw error;
  } finally {
    hapusSementara(tmpFileIn);
  }
}

async function writeExifImg(media, metadata) {

  let wMedia = await imageToWebp(media);
  return simpanDenganExif(wMedia, metadata);
}

async function writeExifVid(media, metadata) {
  let wMedia = await videoToWebp(media);
  return simpanDenganExif(wMedia, metadata);
}

async function writeExif(media, metadata) {
  let wMedia = /webp/.test(media.mimetype)
    ? media.data
    : /image/.test(media.mimetype)
      ? await imageToWebp(media.data)
      : /video/.test(media.mimetype)
        ? await videoToWebp(media.data)
        : '';
  return simpanDenganExif(wMedia, metadata);
}

async function animasiStiker(buffer) {
  try {
    const img = new webp.Image();
    await img.load(buffer);
    return img.hasAnim ? { isAnimated: true } : {};
  } catch {

    return {};
  }
}

function tulisSementaraWebp(buffer) {
  const file = path.join(tmpdir(), `${crypto.randomBytes(6).readUIntLE(0, 6).toString(36)}.webp`);
  try {
    pastikanDirTmp();
    fs.writeFileSync(file, buffer);
  } catch (error) {
    hapusSementara(file);
    throw error;
  }
  return file;
}

async function stikerCadangan(imageBuffer, type, options) {
  const pakaiExif = options.packname || options.author;
  let webpBuffer = type.mime === 'image/webp' ? imageBuffer : null;

  if (!webpBuffer) {
    try {
      const sharp = (await import('sharp')).default;
      webpBuffer = await sharp(imageBuffer, { animated: true })
        .resize(UKURAN_STIKER, UKURAN_STIKER, {
          fit: 'contain',
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        })
        .webp({ quality: 75 })
        .toBuffer();
    } catch (error) {
      console.warn('[STICKER] Cadangan sharp gagal:', error?.message || error);
      throw error;
    }
  }

  if (pakaiExif) {
    try {
      const hasil = await simpanDenganExif(webpBuffer, options);
      if (hasil) return hasil;
    } catch (error) {
      console.warn('[STICKER] Cadangan EXIF gagal, dikirim tanpa EXIF:', error?.message || error);
    }
  }
  return tulisSementaraWebp(webpBuffer);
}

async function sendImageAsSticker(sock, remoteJid, imageBuffer, options = {}, message) {

  const type = await FileType.fromBuffer(imageBuffer);

  if (!type) {
    throw new Error('Tidak dapat menentukan tipe file');
  }

  if (type.mime.startsWith('image/')) {

    let stickerUrl;
    try {
      stickerUrl =
        options.packname || options.author
          ? await writeExifImg(imageBuffer, options)
          : await imageToWebp(imageBuffer);
      if (typeof stickerUrl !== 'string' && !Buffer.isBuffer(stickerUrl)) {
        throw new Error('Hasil konversi stiker kosong');
      }
    } catch (error) {

      const ringkas = String(error?.message || error).split('\n')[0];
      console.warn('[STICKER] Proses normal gagal, pakai cadangan:', ringkas);
      tanganiErrorDisk(error);
      stickerUrl = await stikerCadangan(imageBuffer, type, options);
    }

    try {
      await sock.sendMessage(
        remoteJid,
        {
          sticker: { url: stickerUrl },

          ...(await animasiStiker(imageBuffer)),

          ...options,
        },
        { quoted: message },
      );
    } finally {

      hapusSementara(stickerUrl);
    }

    return stickerUrl;
  }

  else if (type.mime.startsWith('video/')) {
    const stickerUrl =
      options.packname || options.author
        ? await writeExifVid(imageBuffer, options)
        : await videoToWebp(imageBuffer);

    try {
      await sock.sendMessage(
        remoteJid,
        {
          sticker: { url: stickerUrl },

          ...options,
        },
        { quoted: message },
      );
    } finally {
      hapusSementara(stickerUrl);
    }

    return stickerUrl;
  }

  else {
    throw new Error(`Tipe file tidak didukung: ${type.mime}`);
  }
}

export {
  BATAS_STIKER_ANIMASI,
  gifToWebp,
  imageToWebp,
  webpToImage,
  videoToWebp,
  videoKeStiker,
  writeExifImg,
  writeExifVid,
  writeExif,
  sendImageAsSticker,
};
