import fetch from 'node-fetch';
import { reply } from '../../lib/utils.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, command, remoteJid, message } = messageInfo;
  await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});

  try {
    if (command === 'cekmail') {
      const token = (content || '').trim();
      if (!token) {
        return await reply(m, `⚠️ Masukkan token email:\n*${prefix}cekmail <token>*`);
      }
      const res = await fetch(`https://tempail.top/api/messages/${encodeURIComponent(token)}/ApiTempail`);
      const json = await res.json();
      if (json.status !== 'success') {
        return await reply(m, '🍂 Gagal mengambil pesan atau token sudah expired.');
      }
      const msgs = json?.data?.messages || [];
      if (!msgs.length) {
        return await reply(m, '📭 Kotak masuk masih kosong.');
      }
      let out = `📬 *INBOX TEMPMAIL* (${msgs.length} pesan)\n`;
      msgs.slice(0, 10).forEach((item, i) => {
        const preview = String(item.content || '').slice(0, 180);
        out += `\n${i + 1}. *Dari:* ${item.from || '-'}\n   *Subjek:* ${item.subject || '-'}\n   ${preview}\n`;
      });
      return await reply(m, out);
    }

    const res = await fetch('https://tempail.top/api/email/create/ApiTempail', { method: 'POST' });
    const json = await res.json();
    const email = json?.data?.email;
    if (!email) {
      return await reply(m, '🍂 Gagal membuat email sementara.');
    }
    const token = json?.data?.email_token || '-';
    const deletedIn = json?.data?.deleted_in || '-';
    await reply(
      m,
      `📧 *TEMPMAIL BERHASIL DIBUAT*\n\n• *Email:* \`${email}\`\n• *Token:* \`${token}\`\n• *Aktif sampai:* ${deletedIn}\n\nCek inbox dengan:\n*${prefix}cekmail ${token}*`
    );
  } catch (err) {
    await reply(m, `🍂 Gagal menghubungi server TempMail: ${err.message}`);
  }
}

export default {
  handle,
  Commands: ['tempmail', 'cekmail'],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
  limitDeduction: 1,
};
