import axios from 'axios';
import * as cheerio from 'cheerio';

const ZODIAK = [
  ['Capricorn', 1, 19, 'Ambisius, disiplin, dan pekerja keras.'],
  ['Aquarius', 2, 18, 'Kreatif, independen, dan berpikiran terbuka.'],
  ['Pisces', 3, 20, 'Peka, imajinatif, dan penuh empati.'],
  ['Aries', 4, 19, 'Berani, energik, dan suka tantangan.'],
  ['Taurus', 5, 20, 'Stabil, setia, dan menghargai kenyamanan.'],
  ['Gemini', 6, 20, 'Cerdas, komunikatif, dan mudah beradaptasi.'],
  ['Cancer', 7, 22, 'Penyayang, protektif, dan intuitif.'],
  ['Leo', 8, 22, 'Percaya diri, karismatik, dan dermawan.'],
  ['Virgo', 9, 22, 'Teliti, analitis, dan perfeksionis.'],
  ['Libra', 10, 22, 'Adil, diplomatis, dan menyukai keharmonisan.'],
  ['Scorpio', 11, 21, 'Fokus, misterius, dan bertekad kuat.'],
  ['Sagitarius', 12, 21, 'Optimis, jujur, dan berjiwa petualang.'],
  ['Capricorn', 12, 31, 'Ambisius, disiplin, dan pekerja keras.'],
];

const SHIO_LIST = [
  'Monyet', 'Ayam', 'Anjing', 'Babi', 'Tikus', 'Kerbau',
  'Macan', 'Kelinci', 'Naga', 'Ular', 'Kuda', 'Kambing',
];

const TAROT_CARDS = [
  ['The Fool', 'Awal baru, keberanian melangkah, spontanitas.'],
  ['The Magician', 'Kemampuan, kreativitas, dan peluang nyata di depan mata.'],
  ['The High Priestess', 'Intuisi kuat, rahasia, dan kebijaksanaan batin.'],
  ['The Empress', 'Kelimpahan, kenyamanan, dan pertumbuhan positif.'],
  ['The Emperor', 'Struktur, kepemimpinan, dan ketegasan keputusan.'],
  ['The Lovers', 'Pilihan hati, harmoni, dan ikatan yang kuat.'],
  ['The Chariot', 'Tekad bulat, kemenangan lewat kerja keras.'],
  ['Strength', 'Kesabaran, ketenangan, dan kekuatan batin.'],
  ['The Hermit', 'Waktu refleksi diri dan mencari jawaban dari dalam.'],
  ['Wheel of Fortune', 'Perubahan nasib, siklus baru, dan keberuntungan.'],
  ['Justice', 'Keadilan, keseimbangan, dan hasil sesuai perbuatan.'],
  ['The Star', 'Harapan baru, ketenangan, dan inspirasi.'],
  ['The Sun', 'Kebahagiaan, kejelasan, dan kesuksesan terang.'],
  ['The World', 'Penyelesaian siklus dengan hasil yang memuaskan.'],
];

function getZodiak(day, month) {
  for (const [name, m, d, trait] of ZODIAK) {
    if (month < m || (month === m && day <= d)) {
      return { name, trait };
    }
  }
  return { name: 'Capricorn', trait: ZODIAK[0][3] };
}

async function scrapePrimbonPost(endpoint, params) {
  const form = new URLSearchParams(params);
  const res = await axios.post(`https://primbon.com/${endpoint}`, form.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 15000,
  });
  const $ = cheerio.load(res.data);
  $('#body script, #body style').remove();
  const text = $('#body').text().replace(/\s+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return text;
}

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, prefix, command } = messageInfo;
  const arg = String(content || '').trim();

  if (command === 'artitarot') {
    const [card, meaning] = TAROT_CARDS[Math.floor(Math.random() * TAROT_CARDS.length)];
    const pos = Math.random() < 0.75 ? 'Upright (Tegak)' : 'Reversed (Terbalik)';
    return await sock.sendMessage(
      remoteJid,
      {
        text: `🔮 *RAMALAN TAROT*\n\n• *Kartu:* ${card}\n• *Posisi:* ${pos}\n• *Makna:* ${meaning}${arg ? `\n• *Pertanyaan:* _${arg}_` : ''}`,
      },
      { quoted: message }
    );
  }

  if (command === 'zodiak') {
    const m = arg.match(/^(\d{1,2})[-/](\d{1,2})$/);
    if (!m) {
      return await sock.sendMessage(
        remoteJid,
        { text: `⚠️ Format: *${prefix}zodiak DD-MM*\nContoh: *${prefix}zodiak 17-08*` },
        { quoted: message }
      );
    }
    const day = parseInt(m[1], 10);
    const month = parseInt(m[2], 10);
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      return await sock.sendMessage(remoteJid, { text: '⚠️ Tanggal tidak valid.' }, { quoted: message });
    }
    const z = getZodiak(day, month);
    return await sock.sendMessage(
      remoteJid,
      { text: `♈ *ZODIAK KAMU*\n\n• *Tanggal:* ${day}-${month}\n• *Zodiak:* *${z.name}*\n• *Karakter:* ${z.trait}` },
      { quoted: message }
    );
  }

  if (command === 'shio') {
    const year = parseInt(arg, 10);
    if (!year || year < 1900 || year > 2100) {
      return await sock.sendMessage(
        remoteJid,
        { text: `⚠️ Masukkan tahun lahir.\nContoh: *${prefix}shio 2002*` },
        { quoted: message }
      );
    }
    const shio = SHIO_LIST[year % 12];
    return await sock.sendMessage(
      remoteJid,
      { text: `🐉 *SHIO KELAHIRAN*\n\n• *Tahun:* ${year}\n• *Shio:* *${shio}*` },
      { quoted: message }
    );
  }

  if (command === 'masasubur') {
    const m = arg.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s+(\d{1,2}))?$/);
    if (!m) {
      return await sock.sendMessage(
        remoteJid,
        { text: `⚠️ Format: *${prefix}masasubur DD-MM-YYYY [siklus]*\nContoh: *${prefix}masasubur 01-12-2026 28*` },
        { quoted: message }
      );
    }
    const base = new Date(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10));
    const siklus = parseInt(m[4] || '28', 10);
    const ovulasi = new Date(base.getTime() + (siklus - 14) * 86400000);
    const suburMulai = new Date(ovulasi.getTime() - 4 * 86400000);
    const suburAkhir = new Date(ovulasi.getTime() + 1 * 86400000);
    const fmt = (d) => d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `📅 *PERKIRAAN MASA SUBUR*\n\n` +
          `• *HPHT:* ${fmt(base)}\n` +
          `• *Siklus:* ${siklus} hari\n` +
          `• *Masa Subur:* ${fmt(suburMulai)} – ${fmt(suburAkhir)}\n` +
          `• *Perkiraan Ovulasi:* ${fmt(ovulasi)}`,
      },
      { quoted: message }
    );
  }

  try {
    if (command === 'weton') {
      const m = arg.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
      if (!m) {
        return await sock.sendMessage(
          remoteJid,
          { text: `⚠️ Format: *${prefix}weton DD-MM-YYYY*\nContoh: *${prefix}weton 17-08-2002*` },
          { quoted: message }
        );
      }
      const text = await scrapePrimbonPost('weton_jawa.php', {
        tgl: m[1],
        bln: m[2],
        thn: m[3],
        submit: ' Submit! ',
      });
      return await sock.sendMessage(
        remoteJid,
        { text: `📜 *WETON JAWA*\n\n${text.slice(0, 2000)}` },
        { quoted: message }
      );
    }

    if (command === 'nomerhoki') {
      const num = arg.replace(/[^0-9]/g, '');
      if (!num) {
        return await sock.sendMessage(
          remoteJid,
          { text: `⚠️ Contoh: *${prefix}nomerhoki 628123456789*` },
          { quoted: message }
        );
      }
      const text = await scrapePrimbonPost('no_hoki_bagua_shuzi.php', {
        nomer: num,
        submit: ' Submit! ',
      });
      return await sock.sendMessage(
        remoteJid,
        { text: `🔢 *NOMOR HOKI*\n\n${text.slice(0, 2000)}` },
        { quoted: message }
      );
    }

    if (command === 'kecocokannama') {
      const parts = arg.split(/[|,]/).map((s) => s.trim());
      if (parts.length < 2) {
        return await sock.sendMessage(
          remoteJid,
          { text: `⚠️ Format: *${prefix}kecocokannama Nama1 | Nama2*` },
          { quoted: message }
        );
      }
      const text = await scrapePrimbonPost('kecocokan_nama_pasangan.php', {
        nama1: parts[0],
        nama2: parts[1],
        submit: ' Submit! ',
      });
      return await sock.sendMessage(
        remoteJid,
        { text: `💞 *KECOCOKAN NAMA*\n\n${text.slice(0, 2000)}` },
        { quoted: message }
      );
    }
  } catch (err) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Gagal mengambil data primbon: ${err?.message || err}` },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: [
    'weton',
    'nomerhoki',
    'kecocokannama',
    'zodiak',
    'shio',
    'masasubur',
    'artitarot',
  ],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
};
