import fs from 'fs';
import path from 'path';
import { createCanvas, loadImage } from 'canvas';
import { Sticker, StickerTypes } from 'wa-sticker-formatter';
import { downloadQuotedMedia, downloadMedia } from '../../lib/utils.js';

const SHAPES = ['circle', 'star', 'heart', 'hexagon', 'triangle'];

function clipShape(ctx, shape, size) {
  const c = size / 2;
  const r = size * 0.46;
  ctx.beginPath();

  if (shape === 'circle') {
    ctx.arc(c, c, r, 0, Math.PI * 2);
  } else if (shape === 'triangle') {
    ctx.moveTo(c, c - r);
    ctx.lineTo(c + r * 0.92, c + r * 0.8);
    ctx.lineTo(c - r * 0.92, c + r * 0.8);
    ctx.closePath();
  } else if (shape === 'hexagon') {
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const x = c + r * Math.cos(a);
      const y = c + r * Math.sin(a);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else if (shape === 'star') {
    const spikes = 5;
    const inner = r * 0.45;
    for (let i = 0; i < spikes * 2; i++) {
      const rad = i % 2 === 0 ? r : inner;
      const a = (Math.PI / spikes) * i - Math.PI / 2;
      const x = c + rad * Math.cos(a);
      const y = c + rad * Math.sin(a);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  } else if (shape === 'heart') {
    const topCurveHeight = size * 0.3;
    ctx.moveTo(c, size * 0.32);
    ctx.bezierCurveTo(c, size * 0.12, size * 0.12, size * 0.12, size * 0.12, topCurveHeight + size * 0.08);
    ctx.bezierCurveTo(size * 0.12, size * 0.58, c, size * 0.72, c, size * 0.88);
    ctx.bezierCurveTo(c, size * 0.72, size * 0.88, size * 0.58, size * 0.88, topCurveHeight + size * 0.08);
    ctx.bezierCurveTo(size * 0.88, size * 0.12, c, size * 0.12, c, size * 0.32);
    ctx.closePath();
  }

  ctx.clip();
}

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, isQuoted, type, prefix, command } = messageInfo;
  const shape = String(content || 'circle').trim().toLowerCase();
  const mediaType = isQuoted ? isQuoted.type : type;

  if (!SHAPES.includes(shape) || !['image', 'sticker'].includes(mediaType)) {
    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `✂️ *STICKER MULTI-SHAPE CROP*\n\n` +
          `Kirim/reply gambar atau stiker dengan:\n` +
          `*${prefix}${command} <bentuk>*\n` +
          `Pilihan: *${SHAPES.join(' | ')}*`,
      },
      { quoted: message }
    );
  }

  let mediaPath;
  try {
    await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});
    const media = isQuoted ? await downloadQuotedMedia(message) : await downloadMedia(message);
    mediaPath = path.join('tmp', media);
    const img = await loadImage(mediaPath);

    const size = 512;
    const canvas = createCanvas(size, size);
    const ctx = canvas.getContext('2d');
    clipShape(ctx, shape, size);

    const scale = Math.max(size / img.width, size / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);

    const sticker = new Sticker(canvas.toBuffer('image/png'), {
      pack: 'NolimitzBot',
      author: shape,
      type: StickerTypes.FULL,
      quality: 80,
    });

    await sock.sendMessage(remoteJid, { sticker: await sticker.toBuffer() }, { quoted: message });
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal memotong stiker: ${err?.message || err}` },
      { quoted: message }
    );
  } finally {
    if (mediaPath && fs.existsSync(mediaPath)) fs.unlinkSync(mediaPath);
  }
}

export default {
  handle,
  Commands: ['scrop'],
  OnlyPremium: false,
  OnlyOwner: false,
};
