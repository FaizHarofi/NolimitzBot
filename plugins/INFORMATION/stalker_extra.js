import fetch from 'node-fetch';
import { reply } from '../../lib/utils.js';
import { callFeatureEndpoint } from '../../lib/apiRegistry.js';

async function handle(sock, messageInfo) {
  const { m, content, prefix, command, remoteJid, message } = messageInfo;
  const q = (content || '').trim().replace(/^@/, '');
  if (!q) {
    return await reply(m, `⚠️ Contoh: *${prefix}${command} nolimitz*`);
  }

  try {
    if (command === 'ghstalk') {
      const res = await fetch(`https://api.github.com/users/${encodeURIComponent(q)}`, {
        headers: { 'User-Agent': 'Nolimitz-MD' },
      });
      const json = await res.json();
      if (json.message === 'Not Found') {
        return await reply(m, '🍂 Akun GitHub tidak ditemukan.');
      }
      const text =
        `🐙 *GITHUB STALK*\n\n` +
        `• *Username:* ${json.login || q}\n` +
        `• *Nama:* ${json.name || '-'}\n` +
        `• *Bio:* ${json.bio || '-'}\n` +
        `• *Public Repo:* ${json.public_repos ?? 0}\n` +
        `• *Followers:* ${json.followers ?? 0}\n` +
        `• *Following:* ${json.following ?? 0}\n` +
        `• *URL:* ${json.html_url || '-'}`;

      if (json.avatar_url) {
        const img = Buffer.from(await (await fetch(json.avatar_url)).arrayBuffer());
        return await sock.sendMessage(remoteJid, { image: img, caption: text }, { quoted: message });
      }
      return await reply(m, text);
    }

    if (command === 'npmstalk') {
      const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(q)}`);
      const json = await res.json();
      if (json.error) {
        return await reply(m, '🍂 Package NPM tidak ditemukan.');
      }
      const name = json.name || q;
      const latest = json['dist-tags']?.latest || '-';
      const text =
        `📦 *NPM PACKAGE STALK*\n\n` +
        `• *Package:* \`${name}\`\n` +
        `• *Versi Terbaru:* \`${latest}\`\n` +
        `• *Lisensi:* ${json.license || '-'}\n` +
        `• *Deskripsi:* ${json.description || '-'}\n` +
        `• *URL:* https://www.npmjs.com/package/${name}`;
      return await reply(m, text);
    }

    if (command === 'igstalk') {
      const res = await callFeatureEndpoint('igstalk', { username: q });
      const json = res.data || {};
      const r = json.result || json;
      const text =
        `📸 *INSTAGRAM STALK*\n\n` +
        `• *Username:* @${r.username || q}\n` +
        `• *Nama:* ${r.fullName || '-'}\n` +
        `• *Followers:* ${r.followers ?? 0}\n` +
        `• *Following:* ${r.following ?? 0}\n` +
        `• *Posts:* ${r.posts ?? 0}\n` +
        `• *Bio:* ${r.bio || '-'}`;
      return await reply(m, text);
    }
  } catch (err) {
    await reply(m, `🍂 Gagal mengambil data: ${err.message}`);
  }
}

export default {
  handle,
  Commands: ['ghstalk', 'npmstalk', 'igstalk'],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
  limitDeduction: 1,
};
