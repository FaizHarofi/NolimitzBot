import fs from 'fs';
import path from 'path';
import ffmpeg from 'fluent-ffmpeg';
import config from '../config.js';
import { apiGet } from './apiClient.js';

const POLA_LINK_TIKTOK = /(?:https?:\/\/)?(?:[\w-]+\.)*tiktok\.com\/[^\s]*/i;

function ambilLinkTiktok(text) {
  const cocok = String(text || '').match(POLA_LINK_TIKTOK);
  if (!cocok) return null;
  return /^https?:\/\//i.test(cocok[0]) ? cocok[0] : `https://${cocok[0]}`;
}

async function tiktokDownload(url) {
  const res = await apiGet('/api/downloader/tiktok', {
    feature: 'TIKTOK',
    auth: false,
    timeout: 30000,
    params: { apikey: config.APIKEY || 'APIKEY_FREE', url },
  });

  const body = res.data;
  if (res.status !== 200 || !body?.status || !body?.data?.url) {
    throw new Error(
      body?.message || `Server TikTok tidak mengembalikan data valid (HTTP ${res.status})`,
    );
  }

  return { title: body.data.title || '', url: body.data.url };
}

async function videoKeAudio(videoBuffer) {
  const tmpDir = path.join(process.cwd(), 'tmp');
  fs.mkdirSync(tmpDir, { recursive: true });
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const input = path.join(tmpDir, `tt_${id}.mp4`);
  const output = path.join(tmpDir, `tt_${id}.m4a`);

  fs.writeFileSync(input, videoBuffer);
  try {
    await new Promise((resolve, reject) => {
      ffmpeg(input)
        .noVideo()
        .audioCodec('aac')
        .audioFrequency(44100)
        .audioBitrate(128)
        .audioChannels(2)
        .on('end', resolve)
        .on('error', reject)
        .save(output);
    });
    return fs.readFileSync(output);
  } finally {
    fs.rmSync(input, { force: true });
    fs.rmSync(output, { force: true });
  }
}

export { ambilLinkTiktok, tiktokDownload, videoKeAudio };
