import { reply } from "../../lib/utils.js";
import { createRequire } from "module";

const require = createRequire(import.meta.url);

async function handle(sock, messageInfo) {
  const { m } = messageInfo;
  let baileysVersion = "Tidak ditemukan";

  try {
    baileysVersion = require("baileys/package.json").version;
  } catch (error) {
    console.warn("[!] Gagal membaca versi baileys:", error.message);
  }

  const responseText = [
    `◧ ᴠᴇʀꜱɪ ꜱᴄ : ${global.version}`,
    `◧ ʙᴀɪʟᴇʏꜱ  : v${baileysVersion}`,
  ].join("\n");

  await reply(m, responseText);
}

export default {
  handle,
  Commands: ["version", "versi"],
  OnlyPremium: false,
  OnlyOwner: false,
};
