import btch from 'btch-downloader';

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, prefix, command } = messageInfo;
  const url = String(content || '').trim();

  if (!url || !/capcut\.com/i.test(url)) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Masukkan link template/video CapCut.\nContoh: *${prefix}${command} https://www.capcut.com/t/...*` },
      { quoted: message }
    );
  }

  try {
    await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});
    const res = await btch.capcut(url);
    const videoUrl = res?.video || res?.url || res?.result?.video;
    if (!videoUrl) {
      return await sock.sendMessage(
        remoteJid,
        { text: '❌ Video CapCut tidak ditemukan.' },
        { quoted: message }
      );
    }

    await sock.sendMessage(
      remoteJid,
      {
        video: { url: videoUrl },
        caption: `🎬 *CapCut Downloader*${res?.title ? `\n• Judul: ${res.title}` : ''}`,
      },
      { quoted: message }
    );
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal mengunduh CapCut: ${err?.message || err}` },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: ['capcut', 'capcutdl'],
  OnlyPremium: false,
  OnlyOwner: false,
};
