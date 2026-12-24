import os from 'os';
import axios from 'axios';

async function handle(sock, messageInfo) {
  const { remoteJid, message } = messageInfo;

  const totalMem = (os.totalmem() / 1024 / 1024 / 1024).toFixed(2);
  const freeMem = (os.freemem() / 1024 / 1024 / 1024).toFixed(2);
  const usedMem = ((os.totalmem() - os.freemem()) / 1024 / 1024 / 1024).toFixed(2);
  const cpus = os.cpus();
  const cpuModel = cpus[0]?.model || 'Unknown';
  const uptimeHours = (os.uptime() / 3600).toFixed(2);

  let geoText = '';
  try {
    const res = await axios.get('http://ip-api.com/json', { timeout: 8000 });
    if (res.data?.status === 'success') {
      geoText =
        `\n🌐 *Lokasi & Jaringan:*\n` +
        `• Negara: *${res.data.country} (${res.data.countryCode})*\n` +
        `• Kota: *${res.data.city}, ${res.data.regionName}*\n` +
        `• ISP: *${res.data.isp}*\n` +
        `• IP: \`${res.data.query}\``;
    }
  } catch {}

  await sock.sendMessage(
    remoteJid,
    {
      text:
        `🖥️ *SERVER & NETWORK INFO*\n\n` +
        `• OS: *${os.type()} ${os.release()} (${os.arch()})*\n` +
        `• CPU: *${cpuModel}* (${cpus.length} core)\n` +
        `• RAM: *${usedMem} / ${totalMem} GB* (Free: ${freeMem} GB)\n` +
        `• Uptime OS: *${uptimeHours} jam*` +
        geoText,
    },
    { quoted: message }
  );
}

export default {
  handle,
  Commands: ['server'],
  OnlyPremium: false,
  OnlyOwner: false,
};
