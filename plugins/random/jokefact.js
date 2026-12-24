import axios from 'axios';

async function handle(sock, messageInfo) {
  const { remoteJid, message, command } = messageInfo;

  try {
    if (command === 'joke') {
      const res = await axios.get('https://icanhazdadjoke.com/', {
        headers: { Accept: 'application/json', 'User-Agent': 'NolimitzBot/1.0' },
        timeout: 15000,
      });
      return await sock.sendMessage(
        remoteJid,
        { text: `😂 *Random Joke:*\n\n${res.data?.joke || '-'}` },
        { quoted: message }
      );
    }

    const res = await axios.get('https://uselessfacts.jsph.pl/api/v2/facts/random?language=en', {
      timeout: 15000,
    });
    return await sock.sendMessage(
      remoteJid,
      { text: `💡 *Random Fact:*\n\n${res.data?.text || '-'}` },
      { quoted: message }
    );
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal mengambil ${command}: ${err?.message || err}` },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: ['joke', 'fact'],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
};
