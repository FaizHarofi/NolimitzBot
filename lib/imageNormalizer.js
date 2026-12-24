import fsp from 'fs/promises';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';

const PASSTHROUGH = new Set(['jpeg', 'png']);

const MIME_BY_FORMAT = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  tiff: 'image/tiff',
  heic: 'image/heic',
};

const EXT_BY_FORMAT = {
  jpeg: '.jpg',
  png: '.png',
  webp: '.webp',
  gif: '.gif',
  bmp: '.bmp',
  tiff: '.tiff',
  heic: '.heic',
};

function detectImageFormat(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;

  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg';

  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }

  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return 'webp';
  }

  if (buf.toString('ascii', 0, 3) === 'GIF') return 'gif';

  if (buf[0] === 0x42 && buf[1] === 0x4d) return 'bmp';

  if (
    (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
    (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a)
  ) {
    return 'tiff';
  }

  if (buf.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buf.toString('ascii', 8, 12);
    if (['heic', 'heix', 'hevc', 'mif1', 'msf1'].includes(brand)) return 'heic';
  }

  return null;
}

async function convertWithJimp(buf) {
  const { Jimp } = await import('jimp');
  const image = await Jimp.read(buf);
  return await image.getBuffer('image/jpeg', { quality: 90 });
}

async function convertWithFfmpeg(buf, sourceFormat, maxSide = 0) {
  const { default: ffmpegInstaller } = await import('@ffmpeg-installer/ffmpeg');
  const ffmpegPath = ffmpegInstaller?.path;
  if (!ffmpegPath) throw new Error('ffmpeg tidak tersedia');

  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const inPath = path.join(os.tmpdir(), `imgnorm_${stamp}${EXT_BY_FORMAT[sourceFormat] || '.bin'}`);
  const outPath = path.join(os.tmpdir(), `imgnorm_${stamp}.jpg`);

  try {
    await fsp.writeFile(inPath, buf);

    await new Promise((resolve, reject) => {

      const scale = maxSide
        ? ['-vf', `scale=${maxSide}:${maxSide}:force_original_aspect_ratio=decrease`]
        : [];
      const proc = spawn(
        ffmpegPath,
        ['-y', '-loglevel', 'error', '-i', inPath, ...scale, '-frames:v', '1', '-q:v', '2', outPath],
        { windowsHide: true },
      );

      let stderr = '';
      proc.stderr?.on('data', (d) => {
        stderr += d.toString();
      });

      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(stderr.trim().split('\n').pop() || `ffmpeg keluar dengan kode ${code}`));
      });
    });

    return await fsp.readFile(outPath);
  } finally {

    await fsp.rm(inPath, { force: true }).catch(() => {});
    await fsp.rm(outPath, { force: true }).catch(() => {});
  }
}

async function normalizeImageBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('File gambar kosong');
  }

  const detected = detectImageFormat(buffer);

  if (detected && PASSTHROUGH.has(detected)) {
    return {
      buffer,
      format: detected,
      ext: EXT_BY_FORMAT[detected],
      mime: MIME_BY_FORMAT[detected],
      detected,
      converted: false,
    };
  }

  if (!detected) {
    throw new Error('Isi file bukan gambar yang dikenali');
  }

  let converted = null;
  try {
    converted = await convertWithJimp(buffer);
  } catch {
    converted = await convertWithFfmpeg(buffer, detected);
  }

  if (!converted || converted.length === 0) {
    throw new Error(`Gagal mengonversi ${detected} ke JPEG`);
  }

  return {
    buffer: converted,
    format: 'jpeg',
    ext: '.jpg',
    mime: 'image/jpeg',
    detected,
    converted: true,
  };
}

async function normalizeImageFile(filePath) {
  const buffer = await fsp.readFile(filePath);
  return normalizeImageBuffer(buffer);
}

function describeImageBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('File gambar kosong');
  }

  const detected = detectImageFormat(buffer);
  if (!detected) {
    throw new Error('Isi file bukan gambar yang dikenali');
  }

  return {
    buffer,
    format: detected,
    ext: EXT_BY_FORMAT[detected],
    mime: MIME_BY_FORMAT[detected],
    detected,
    converted: false,
  };
}

async function describeImageFile(filePath) {
  const buffer = await fsp.readFile(filePath);
  return describeImageBuffer(buffer);
}

async function shrinkImageBuffer(buffer, maxBytes) {
  const detected = detectImageFormat(buffer);
  let hasil = null;

  for (const maxSide of [2048, 1600, 1280]) {
    hasil = await convertWithFfmpeg(buffer, detected, maxSide);
    if (hasil.length <= maxBytes) break;
  }

  if (!hasil || hasil.length > maxBytes) {
    throw new Error(`Gambar terlalu besar dan gagal diperkecil di bawah ${Math.round(maxBytes / 1048576)} MB`);
  }

  return {
    buffer: hasil,
    format: 'jpeg',
    ext: '.jpg',
    mime: 'image/jpeg',
    detected,
    converted: true,
  };
}

export {
  shrinkImageBuffer,
  detectImageFormat,
  normalizeImageBuffer,
  normalizeImageFile,
  describeImageBuffer,
  describeImageFile,
};
