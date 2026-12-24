import fetch from 'node-fetch';
import { reply } from '../../lib/utils.js';
import config from '../../config.js';

async function handle(sock, messageInfo) {
  const { m, content, isQuoted, prefix, command, remoteJid, message } = messageInfo;
  const q = (content || '').trim();

  try {
    if (command === 'myip' || command === 'ipbot') {
      const res = await fetch('https://api.ipify.org?format=json');
      const json = await res.json();
      return await reply(m, `🌐 *IP Server Bot:* \`${json.ip || 'Tidak diketahui'}\``);
    }

    if (command === 'source') {
      if (!/^https?:\/\//i.test(q)) {
        return await reply(m, `⚠️ Contoh: *${prefix}source https://example.com*`);
      }
      await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});
      const html = await (await fetch(q)).text();
      return await sock.sendMessage(
        remoteJid,
        {
          document: Buffer.from(html, 'utf8'),
          fileName: 'source.html',
          mimetype: 'text/html',
          caption: `📄 Source HTML dari \`${q}\``,
        },
        { quoted: message }
      );
    }

    if (command === 'checkhost') {
      if (!q) {
        return await reply(m, `⚠️ Contoh: *${prefix}checkhost google.com*`);
      }
      const res = await fetch(
        `https://check-host.net/check-ping?host=${encodeURIComponent(q)}&max_nodes=3`,
        { headers: { Accept: 'application/json' } }
      );
      const json = await res.json();
      return await reply(
        m,
        `📡 *CHECK HOST*\n• *Target:* \`${q}\`\n• *Request ID:* \`${json.request_id || '-'}\`\n• *Hasil:* ${json.permanent_link || '-'}`
      );
    }

    if (command === 'enc') {
      const code = q || (isQuoted?.text || '').trim();
      if (!code) {
        return await reply(m, `⚠️ Contoh: *${prefix}enc console.log('halo')*`);
      }
      const hexEscaped = Array.from(Buffer.from(code, 'utf8'))
        .map((b) => `\\x${b.toString(16).padStart(2, '0')}`)
        .join('');
      const botName = config.bot_name || config.owner_name || 'Nolimitz';
      const wrapped = `/* Obfuscated by ${botName} */\n(function(){eval("${hexEscaped}");})();`;
      return await reply(m, wrapped);
    }

    if (command === 'kodebahasa') {
      return await reply(
        m,
        `🌐 *DAFTAR KODE BAHASA (ISO 639-1)*\n\n` +
          `• \`id\` : Indonesia\n• \`en\` : English\n• \`ja\` : Jepang\n` +
          `• \`ko\` : Korea\n• \`ar\` : Arab\n• \`zh-CN\` : Mandarin\n` +
          `• \`fr\` : Prancis\n• \`de\` : Jerman\n• \`es\` : Spanyol\n` +
          `• \`ru\` : Rusia\n• \`ms\` : Melayu\n• \`jv\` : Jawa\n` +
          `• \`su\` : Sunda\n• \`th\` : Thailand\n• \`vi\` : Vietnam`
      );
    }
  } catch (err) {
    await reply(m, `🍂 Gagal memproses perintah: ${err.message}`);
  }
}

export default {
  handle,
  Commands: ['source', 'myip', 'ipbot', 'checkhost', 'enc', 'kodebahasa'],
  MenuCommands: ['source', 'myip', 'checkhost', 'enc', 'kodebahasa'],
  OnlyPremium: false,
  OnlyOwner: false,
};
