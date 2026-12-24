const MIME_MAP = {
  js: 'application/javascript',
  mjs: 'application/javascript',
  json: 'application/json',
  html: 'text/html',
  css: 'text/css',
  py: 'text/x-python',
  ts: 'text/typescript',
  md: 'text/markdown',
  csv: 'text/csv',
  xml: 'application/xml',
  txt: 'text/plain',
};

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, isQuoted, prefix, command } = messageInfo;

  const quotedText =
    isQuoted?.text ||
    isQuoted?.content?.caption ||
    isQuoted?.content?.text ||
    (typeof isQuoted?.content === 'string' ? isQuoted.content : '');

  if (!quotedText) {
    return await sock.sendMessage(
      remoteJid,
      {
        text: `⚠️ Reply pesan teks/kode yang ingin dijadikan file.\nContoh: *${prefix}${command} script.js*`,
      },
      { quoted: message }
    );
  }

  const rawName = String(content || 'output.txt').trim().replace(/[\\/:*?"<>|]/g, '_');
  const fileName = rawName.includes('.') ? rawName : `${rawName}.txt`;
  const ext = fileName.split('.').pop().toLowerCase();
  const mimetype = MIME_MAP[ext] || 'text/plain';

  await sock.sendMessage(
    remoteJid,
    {
      document: Buffer.from(quotedText, 'utf-8'),
      fileName,
      mimetype,
    },
    { quoted: message }
  );
}

export default {
  handle,
  Commands: ['tofile'],
  OnlyPremium: false,
  OnlyOwner: false,
};
