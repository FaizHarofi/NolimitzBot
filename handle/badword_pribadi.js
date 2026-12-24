const on_fitur = false;

const badword = ["kontol", "memek", "puki", "babi", "bajingan", "anjing"];

const pesan_badword =
  "⚠️ Mohon Maaf Kamu Akan di blokir karena mengirim pesan badword";

async function process(sock, messageInfo) {
  const { sender, isGroup, fullText, message } = messageInfo;

  if (isGroup || !on_fitur) return true;

  try {

    if (badword.some((word) => fullText.toLowerCase().includes(word))) {
      await sock.sendMessage(
        sender,
        { text: pesan_badword },
        { quoted: message }
      );
      await sock.updateBlockStatus(sender, "block");
    }
  } catch (error) {
    console.error("Error in badword pribadi process:", error);
  }
}

export default {
  name: "Badword Pribadi",
  priority: 10,
  process,
};
