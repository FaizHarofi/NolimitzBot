const STYLES = [
  ['Bold', 0x1d400, 0x1d41a, 0x1d7ce],
  ['Italic', 0x1d434, 0x1d44e, null],
  ['Bold Italic', 0x1d468, 0x1d482, null],
  ['Sans', 0x1d5a0, 0x1d5ba, 0x1d7e2],
  ['Sans Bold', 0x1d5d4, 0x1d5ee, 0x1d7ec],
  ['Sans Italic', 0x1d608, 0x1d622, null],
  ['Monospace', 0x1d670, 0x1d68a, 0x1d7f6],
  ['Script Bold', 0x1d4d0, 0x1d4ea, null],
  ['Fraktur', 0x1d56c, 0x1d586, null],
  ['Double Struck', 0x1d538, 0x1d552, 0x1d7d8],
];

function transformMathFont(text, upperBase, lowerBase, digitBase) {
  return Array.from(text)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      if (upperBase && code >= 65 && code <= 90) return String.fromCodePoint(upperBase + (code - 65));
      if (lowerBase && code >= 97 && code <= 122) return String.fromCodePoint(lowerBase + (code - 97));
      if (digitBase && code >= 48 && code <= 57) return String.fromCodePoint(digitBase + (code - 48));
      return ch;
    })
    .join('');
}

function toSmallCaps(text) {
  const map = {
    a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ғ', g: 'ɢ', h: 'ʜ', i: 'ɪ',
    j: 'ᴊ', k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ',
    s: 's', t: 'ᴛ', u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ',
  };
  return Array.from(text.toLowerCase()).map((c) => map[c] || c).join('');
}

function toCircled(text) {
  return Array.from(text)
    .map((ch) => {
      const c = ch.charCodeAt(0);
      if (c >= 65 && c <= 90) return String.fromCodePoint(0x24b6 + (c - 65));
      if (c >= 97 && c <= 122) return String.fromCodePoint(0x24d0 + (c - 97));
      if (c >= 49 && c <= 57) return String.fromCodePoint(0x2460 + (c - 49));
      if (c === 48) return '⓪';
      return ch;
    })
    .join('');
}

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, isQuoted, prefix, command } = messageInfo;
  const teks =
    String(content || '').trim() ||
    String(isQuoted?.text || isQuoted?.content?.caption || '').trim();

  if (!teks) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Masukkan teks!\nContoh: *${prefix}${command} Nolimitz Bot*` },
      { quoted: message }
    );
  }

  const lines = STYLES.map(
    ([label, u, l, d]) => `*${label}:* ${transformMathFont(teks, u, l, d)}`
  );
  lines.push(`*Small Caps:* ${toSmallCaps(teks)}`);
  lines.push(`*Circled:* ${toCircled(teks)}`);

  await sock.sendMessage(remoteJid, { text: lines.join('\n\n') }, { quoted: message });
}

export default {
  handle,
  Commands: ['styletext', 'font'],
  OnlyPremium: false,
  OnlyOwner: false,
};
