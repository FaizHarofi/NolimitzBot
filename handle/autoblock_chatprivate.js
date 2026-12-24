const respondedSenders = new Set();

const config = {
  enabled: false,
  text: 'Kata kata hari ini',
};

async function process(sock, messageInfo) {
  const { sender, remoteJid, isGroup, message } = messageInfo;

  if (!config.enabled) return true;

  if (isGroup) return true;
  if (remoteJid === 'status@broadcast') return true;

  if (respondedSenders.has(sender)) return true;

  try {

    await sock.sendMessage(sender, { text: config.text }, { quoted: message });

    respondedSenders.add(sender);
  } catch (error) {
    console.error('Error:', error);
  }

  return true;
}

export default {
  name: 'Autoreply Chat Pribadi',
  priority: 10,
  process,
};
