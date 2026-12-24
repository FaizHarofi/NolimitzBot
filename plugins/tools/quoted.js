import { getContentType } from 'baileys';

async function handle(sock, messageInfo) {
  const { remoteJid, message, prefix, command } = messageInfo;

  const rawMsg = message?.message || {};
  const mainType = getContentType(rawMsg);
  const contextInfo = rawMsg?.[mainType]?.contextInfo;
  const repliedMsg = contextInfo?.quotedMessage;

  if (!repliedMsg) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Reply sebuah pesan yang berisi balasan/quote untuk diambil isinya.\nContoh: *${prefix}${command}*` },
      { quoted: message }
    );
  }

  const innerType = getContentType(repliedMsg);
  const nestedQuoted = repliedMsg?.[innerType]?.contextInfo?.quotedMessage;
  const targetMsg = nestedQuoted || repliedMsg;
  const targetType = getContentType(targetMsg);

  if (targetType === 'conversation') {
    return await sock.sendMessage(
      remoteJid,
      { text: targetMsg.conversation },
      { quoted: message }
    );
  }
  if (targetType === 'extendedTextMessage') {
    return await sock.sendMessage(
      remoteJid,
      { text: targetMsg.extendedTextMessage?.text || '' },
      { quoted: message }
    );
  }

  await sock.sendMessage(
    remoteJid,
    {
      forward: {
        key: {
          remoteJid,
          fromMe: false,
          id: contextInfo.stanzaId || message.key.id,
          participant: contextInfo.participant,
        },
        message: targetMsg,
      },
    },
    { quoted: message }
  );
}

export default {
  handle,
  Commands: ['quoted', 'q'],
  OnlyPremium: false,
  OnlyOwner: false,
};
