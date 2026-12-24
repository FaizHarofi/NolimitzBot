import { createCanvas } from 'canvas';
import { Sticker, StickerTypes } from 'wa-sticker-formatter';

function wrapLines(ctx, text, maxWidth) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, isQuoted, prefix, command } = messageInfo;
  const teks =
    String(content || '').trim() ||
    String(isQuoted?.text || isQuoted?.content?.caption || '').trim();

  if (!teks) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Masukkan teks untuk stiker!\nContoh: *${prefix}${command} katanya jago | kok kalah terus*` },
      { quoted: message }
    );
  }

  const canvas = createCanvas(512, 512);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0f0f12';
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = '#ff3b5c';
  ctx.lineWidth = 8;
  ctx.strokeRect(20, 20, 472, 472);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 42px sans-serif';

  const rawLines = teks.includes('|')
    ? teks.split('|').map((s) => s.trim()).filter(Boolean)
    : wrapLines(ctx, teks, 420);

  const lineHeight = 56;
  const startY = 256 - ((rawLines.length - 1) * lineHeight) / 2;
  rawLines.slice(0, 7).forEach((ln, i) => {
    ctx.fillStyle = i % 2 === 1 ? '#ffd166' : '#ffffff';
    ctx.fillText(ln, 256, startY + i * lineHeight, 440);
  });

  const sticker = new Sticker(canvas.toBuffer('image/png'), {
    pack: 'NolimitzBot',
    author: 'sroast',
    type: StickerTypes.FULL,
    quality: 80,
  });

  await sock.sendMessage(remoteJid, { sticker: await sticker.toBuffer() }, { quoted: message });
}

export default {
  handle,
  Commands: ['sroast'],
  OnlyPremium: false,
  OnlyOwner: false,
};
