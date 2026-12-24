import axios from 'axios';
import config from '../../config.js';
import { panelReady } from '../../lib/panel.js';

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, prefix, command } = messageInfo;

  const isConfigReady = await panelReady();
  if (!isConfigReady) {
    return await sock.sendMessage(
      remoteJid,
      {
        text: '⚠️ _Konfigurasi panel belum selesai._ Lengkapi *PANEL_URL*, *PANEL_PLTA*, dan *PANEL_ID_EGG* di `config.js`.',
      },
      { quoted: message }
    );
  }

  const serverId = Number(String(content || '').trim());
  if (!serverId || serverId <= 0) {
    return await sock.sendMessage(
      remoteJid,
      { text: `_Contoh: *${prefix}${command} 1*_ (gunakan ID server)` },
      { quoted: message }
    );
  }

  const action = command === 'unsuspend' ? 'unsuspend' : 'suspend';
  const apiUrl = `${config.PANEL.URL.replace(/\/$/, '')}/api/application/servers/${serverId}/${action}`;

  try {
    await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } });

    await axios.post(
      apiUrl,
      {},
      {
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.PANEL.KEY_APPLICATION}`,
        },
        timeout: 15000,
      }
    );

    await sock.sendMessage(
      remoteJid,
      {
        text: `✅ Server ID *${serverId}* berhasil di-*${action}*.`,
      },
      { quoted: message }
    );
  } catch (error) {
    const detail = error?.response?.data?.errors?.[0]?.detail || error?.message || 'Gagal memproses';
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal *${action}* server ${serverId}: ${detail}` },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: ['suspend', 'unsuspend'],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: true,
};
