import axios from 'axios';

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, prefix, command } = messageInfo;
  const term = String(content || '').trim();
  if (!term) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Masukkan istilah yang ingin dicari.\nContoh: *${prefix}${command} no cap*` },
      { quoted: message }
    );
  }

  try {
    const res = await axios.get('https://api.urbandictionary.com/v0/define', {
      params: { term },
      timeout: 15000,
    });
    const list = res.data?.list || [];
    if (!list.length) {
      return await sock.sendMessage(
        remoteJid,
        { text: `ℹ️ Definisi untuk *${term}* tidak ditemukan.` },
        { quoted: message }
      );
    }
    const top = list[0];
    const def = String(top.definition || '').replace(/[[\]]/g, '');
    const ex = String(top.example || '').replace(/[[\]]/g, '');
    await sock.sendMessage(
      remoteJid,
      {
        text:
          `📖 *URBAN DICTIONARY: ${top.word}*\n\n` +
          `*Definisi:*\n${def}\n` +
          (ex ? `\n*Contoh:*\n_${ex}_` : '') +
          `\n\n👍 ${top.thumbs_up || 0} | 👎 ${top.thumbs_down || 0}`,
      },
      { quoted: message }
    );
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal mencari definisi: ${err?.message || err}` },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: ['define', 'urban'],
  OnlyPremium: false,
  OnlyOwner: false,
};
