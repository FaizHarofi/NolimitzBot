import btch from 'btch-downloader';
import config from '../config.js';
import { getSetting } from '../lib/database.js';

const cooldowns = new Map();

function isCommandText(text) {
  const prefixes = Array.isArray(config.prefix) ? config.prefix : ['.'];
  return prefixes.some((p) => text.startsWith(p));
}

async function process(sock, messageInfo) {
  const { remoteJid, fullText, message, isBot } = messageInfo;
  if (isBot) return true;
  if (getSetting('autodl', 'off') !== 'on') return true;

  const text = String(fullText || '').trim();
  if (!text || isCommandText(text)) return true;

  const urlMatch = text.match(/https?:\/\/[^\s]+/i);
  if (!urlMatch) return true;
  const url = urlMatch[0];

  const isTikTok = /(?:tiktok\.com|vt\.tiktok\.com)/i.test(url);
  const isIg = /instagram\.com/i.test(url);
  const isFb = /(?:facebook\.com|fb\.watch)/i.test(url);
  if (!isTikTok && !isIg && !isFb) return true;

  const now = Date.now();
  if (now - (cooldowns.get(remoteJid) || 0) < 10000) return true;
  cooldowns.set(remoteJid, now);

  try {
    await sock.sendMessage(remoteJid, { react: { text: '⬇️', key: message.key } }).catch(() => {});

    if (isTikTok) {
      const res = await btch.ttdl(url);
      const vid = res?.video?.[0] || res?.video;
      if (vid) {
        await sock.sendMessage(remoteJid, { video: { url: vid }, caption: res?.title || '✅ TikTok Auto-DL' }, { quoted: message });
        return false;
      }
    } else if (isIg) {
      const res = await btch.igdl(url);
      const first = Array.isArray(res) ? res[0] : res?.result?.[0] || res;
      const mediaUrl = first?.url || first;
      if (typeof mediaUrl === 'string' && mediaUrl.startsWith('http')) {
        const isImg = /\.(jpe?g|png|webp)(\?|$)/i.test(mediaUrl);
        await sock.sendMessage(
          remoteJid,
          isImg ? { image: { url: mediaUrl }, caption: '✅ Instagram Auto-DL' } : { video: { url: mediaUrl }, caption: '✅ Instagram Auto-DL' },
          { quoted: message }
        );
        return false;
      }
    } else if (isFb) {
      const res = await btch.fbdown(url);
      const vid = res?.HD || res?.Normal_video || res?.url;
      if (vid) {
        await sock.sendMessage(remoteJid, { video: { url: vid }, caption: '✅ Facebook Auto-DL' }, { quoted: message });
        return false;
      }
    }
  } catch {}

  return true;
}

export const name = 'Auto Downloader';

export default {
  name,
  priority: 15,
  process,
};
