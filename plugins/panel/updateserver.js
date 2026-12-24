import axios from 'axios';
import config from '../../config.js';
import { panelReady } from '../../lib/panel.js';

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, prefix, command } = messageInfo;

  const isConfigReady = await panelReady();
  if (!isConfigReady) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ _Konfigurasi panel belum lengkap di `config.js`._' },
      { quoted: message }
    );
  }

  const parts = String(content || '').trim().split(/[|,]/).map((s) => s.trim());
  const serverId = Number(parts[0]);
  const memory = Number(parts[1]);
  const disk = Number(parts[2] ?? parts[1]);
  const cpu = Number(parts[3] ?? 100);

  if (!serverId || !memory || memory < 0) {
    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `⚙️ *UPDATE SERVER PTERODACTYL*\n\n` +
          `Format: *${prefix}${command} id_server | ram_mb | disk_mb | cpu_%*\n` +
          `Contoh: *${prefix}${command} 5 | 2048 | 2048 | 100*\n` +
          `_(Isi 0 untuk unlimited)_`,
      },
      { quoted: message }
    );
  }

  const baseUrl = config.PANEL.URL.replace(/\/$/, '');
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Bearer ${config.PANEL.KEY_APPLICATION}`,
  };

  try {
    await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});

    const infoRes = await axios.get(`${baseUrl}/api/application/servers/${serverId}`, {
      headers,
      timeout: 15000,
    });
    const attr = infoRes.data?.attributes || {};

    await axios.patch(
      `${baseUrl}/api/application/servers/${serverId}/build`,
      {
        allocation: attr.allocation,
        memory,
        swap: attr.limits?.swap ?? 0,
        disk,
        io: attr.limits?.io ?? 500,
        cpu,
        threads: attr.limits?.threads ?? null,
        feature_limits: attr.feature_limits || { databases: 1, allocations: 1, backups: 1 },
      },
      { headers, timeout: 15000 }
    );

    await sock.sendMessage(
      remoteJid,
      {
        text:
          `✅ *Server ID ${serverId} berhasil di-update!*\n` +
          `• *RAM:* ${memory === 0 ? 'Unlimited' : `${memory} MB`}\n` +
          `• *Disk:* ${disk === 0 ? 'Unlimited' : `${disk} MB`}\n` +
          `• *CPU:* ${cpu === 0 ? 'Unlimited' : `${cpu}%`}`,
      },
      { quoted: message }
    );
  } catch (error) {
    const detail = error?.response?.data?.errors?.[0]?.detail || error?.message || 'Gagal update server';
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal update server ${serverId}: ${detail}` },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: ['updatesrv'],
  OnlyPremium: false,
  OnlyOwner: true,
};
