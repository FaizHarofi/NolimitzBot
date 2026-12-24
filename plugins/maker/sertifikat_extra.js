import { createCanvas } from 'canvas';

const TITLES = {
  bucinsertifikat: {
    header: 'SERTIFIKAT BUCIN RESMI',
    subtitle: 'Diberikan dengan penuh rasa cinta kepada:',
    desc: 'Telah terbukti bucin tingkat maksimal tanpa syarat.',
    accent: '#e11d48',
  },
  tololsertifikat: {
    header: 'SERTIFIKAT KEUNIKAN',
    subtitle: 'Dengan ini menyatakan penghargaan kepada:',
    desc: 'Telah resmi lulus ujian kelakuan paling absurd minggu ini.',
    accent: '#d97706',
  },
  pacarsertifikat: {
    header: 'SERTIFIKAT PACAR TERBAIK',
    subtitle: 'Penghargaan kesetiaan & perhatian diberikan kepada:',
    desc: 'Terbukti sabar, perhatian, dan paling bisa diandalkan.',
    accent: '#2563eb',
  },
};

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, pushName, prefix, command } = messageInfo;
  const nama = String(content || pushName || '').trim();
  if (!nama) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Masukkan nama!\nContoh: *${prefix}${command} Budi*` },
      { quoted: message }
    );
  }

  const meta = TITLES[command] || TITLES.bucinsertifikat;
  const canvas = createCanvas(900, 600);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(0, 0, 900, 600);

  ctx.strokeStyle = meta.accent;
  ctx.lineWidth = 14;
  ctx.strokeRect(24, 24, 852, 552);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  ctx.strokeRect(44, 44, 812, 512);

  ctx.textAlign = 'center';
  ctx.fillStyle = meta.accent;
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText(meta.header, 450, 140);

  ctx.fillStyle = '#475569';
  ctx.font = '24px sans-serif';
  ctx.fillText(meta.subtitle, 450, 215);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 54px serif';
  ctx.fillText(nama.slice(0, 28), 450, 300, 760);

  ctx.strokeStyle = meta.accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(220, 325);
  ctx.lineTo(680, 325);
  ctx.stroke();

  ctx.fillStyle = '#334155';
  ctx.font = '22px sans-serif';
  ctx.fillText(meta.desc, 450, 395, 760);

  const tgl = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  ctx.fillStyle = '#64748b';
  ctx.font = '20px sans-serif';
  ctx.fillText(`Diterbitkan pada ${tgl}`, 450, 495);

  await sock.sendMessage(
    remoteJid,
    { image: canvas.toBuffer('image/png'), caption: `🏅 *${meta.header}* untuk *${nama}*` },
    { quoted: message }
  );
}

export default {
  handle,
  Commands: Object.keys(TITLES),
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
};
