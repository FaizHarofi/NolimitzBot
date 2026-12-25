import mess from "../../strings.js";
import { removeFiturFromBlock } from "../../lib/group.js";
import { getGroupMetadata } from "../../lib/cache.js";
import { sendMessageWithMention } from "../../lib/utils.js";

async function handle(sock, messageInfo) {
  const {
    remoteJid,
    isGroup,
    message,
    sender,
    content,
    prefix,
    command,
    senderType,
  } = messageInfo;

  if (!isGroup) return; // Only Grub

  // Mendapatkan metadata grup
  const groupMetadata = await getGroupMetadata(sock, remoteJid);
  const participants = groupMetadata.participants;
  const isAdmin = participants.some(
    (p) => (p.phoneNumber === sender || p.id === sender) && p.admin
  );
  if (!isAdmin) {
    await sock.sendMessage(
      remoteJid,
      { text: mess.general.isAdmin },
      { quoted: message }
    );
    return;
  }

  if (!content) {
    return await sock.sendMessage(
      remoteJid,
      {
        text: `_⚠️ Format Penggunaan:_ \n\n_💬 Contoh:_ _*${
          prefix + command
        } pin*_`,
      },
      { quoted: message }
    );
  }

  try {
    const target = content.trim().toLowerCase();
    const removedCat = await removeFiturFromBlock(remoteJid, `cat:${target}`);
    const removedCmd = removedCat ? false : await removeFiturFromBlock(remoteJid, target);
    const result = removedCat || removedCmd;
    if (result) {
      const label = removedCat ? `Kategori menu *${target}*` : `Fitur *${target}*`;
      await sendMessageWithMention(
        sock,
        remoteJid,
        `✅ _${label} berhasil diaktifkan kembali untuk grup ini_`,
        message,
        senderType
      );
    } else {
      await sendMessageWithMention(
        sock,
        remoteJid,
        `⚠️ _*${target}* tidak ditemukan di banfitur_`,
        message,
        senderType
      );
    }
  } catch (error) {
    console.log(error);
    await sendMessageWithMention(
      sock,
      remoteJid,
      `❌ _Ada masalah_`,
      message,
      senderType
    );
  }
}

export default {
  OnlyGroup: true,
  handle,
  Commands: ["unbanfitur"],
  OnlyPremium: false,
  OnlyOwner: false,
};
