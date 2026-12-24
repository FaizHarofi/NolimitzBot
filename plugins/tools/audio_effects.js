import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { downloadQuotedMedia, downloadMedia, reply } from '../../lib/utils.js';

const execFileAsync = promisify(execFile);

async function handle(sock, messageInfo) {
  const { m, content, prefix, command, remoteJid, message, type, isQuoted } = messageInfo;
  const mediaType = isQuoted ? isQuoted.type : type;
  if (mediaType !== 'audio' && mediaType !== 'video') {
    return await reply(m, `⚠️ Reply audio/VN dengan perintah *${prefix}${command}*`);
  }

  let filter = 'atempo=1.0';
  if (command === 'tempo') {
    const speed = Math.min(2.0, Math.max(0.5, parseFloat(content) || 1.5));
    filter = `atempo=${speed}`;
  } else if (command === 'bass') {
    filter = 'equalizer=f=94:width_type=o:width=2:g=30';
  } else if (command === 'earrape') {
    filter = 'acrusher=.1:1:64:0:log';
  } else if (command === 'fast') {
    filter = 'atempo=1.63,asetrate=44100';
  } else if (command === 'fat') {
    filter = 'atempo=1.6,asetrate=22100';
  } else if (command === 'nightcore') {
    filter = 'asetrate=44100*1.25,atempo=1.06';
  } else if (command === 'reverse') {
    filter = 'areverse';
  } else if (command === 'robot') {
    filter = "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75";
  } else if (command === 'slow') {
    filter = 'atempo=0.7,asetrate=44100';
  } else if (command === 'tupai') {
    filter = 'atempo=0.5,asetrate=65100';
  }

  await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});

  let mediaPath;
  let outPath;
  try {
    const media = isQuoted ? await downloadQuotedMedia(message) : await downloadMedia(message);
    mediaPath = path.join('tmp', media);
    outPath = `${mediaPath}.${command}.mp3`;

    await execFileAsync('ffmpeg', ['-y', '-i', mediaPath, '-af', filter, '-f', 'mp3', outPath]);
    const buf = fs.readFileSync(outPath);
    await sock.sendMessage(
      remoteJid,
      { audio: buf, mimetype: 'audio/mpeg' },
      { quoted: message }
    );
  } catch (err) {
    await reply(m, `🍂 Gagal memproses efek audio: ${err.message}`);
  } finally {
    if (mediaPath && fs.existsSync(mediaPath)) fs.unlinkSync(mediaPath);
    if (outPath && fs.existsSync(outPath)) fs.unlinkSync(outPath);
  }
}

export default {
  handle,
  Commands: [
    'tempo', 'bass', 'earrape', 'nightcore', 'slow', 'tupai', 'robot', 'reverse', 'fast', 'fat',
  ],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
  limitDeduction: 1,
};
