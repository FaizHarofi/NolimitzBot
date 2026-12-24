import axios from 'axios';
import * as cheerio from 'cheerio';

async function handle(sock, messageInfo) {
  const { remoteJid, message, content } = messageInfo;
  const kategori = String(content || 'remaja').trim().toLowerCase().replace(/\s+/g, '-');

  try {
    const listRes = await axios.get(`https://cerpenmu.com/category/cerpen-${encodeURIComponent(kategori)}`, {
      timeout: 15000,
    });
    const $ = cheerio.load(listRes.data);
    const links = [];
    $('article h2 a').each((_, el) => {
      const href = $(el).attr('href');
      if (href) links.push(href);
    });

    if (!links.length) {
      return await sock.sendMessage(
        remoteJid,
        { text: `ℹ️ Cerpen kategori *${kategori}* tidak ditemukan. Coba: *remaja*, *cinta*, *horor*, *persahabatan*, *lucu*.` },
        { quoted: message }
      );
    }

    const pickedUrl = links[Math.floor(Math.random() * links.length)];
    const storyRes = await axios.get(pickedUrl, { timeout: 15000 });
    const $$ = cheerio.load(storyRes.data);
    const title = $$('article h1').first().text().trim() || 'Cerpen';
    const paragraphs = [];
    $$('article p').each((_, el) => {
      const t = $$(el).text().trim();
      if (t) paragraphs.push(t);
    });

    const body = paragraphs.join('\n\n').slice(0, 3500);
    await sock.sendMessage(
      remoteJid,
      { text: `📚 *${title}*\n\n${body}` },
      { quoted: message }
    );
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal mengambil cerpen: ${err?.message || err}` },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: ['cerpen'],
  OnlyPremium: false,
  OnlyOwner: false,
};
