const ApiAutoresbot = await import("api-autoresbot").then(
  (mod) => mod.default || mod
);

import config from "../config.js";
import { danger, downloadQuotedMedia, downloadMedia, reply } from "./utils.js";
import { uploadImageFile } from "./uploader.js";
import fs from "fs";
import path from "path";

const processingChats = {};

async function autoAi(sock, messageInfo, content_old) {
  const {
    m,
    remoteJid,
    id,
    command,
    isQuoted,
    content,
    message,
    sender,
    pushName,
    type,
    fullText,
  } = messageInfo;

  if (processingChats[remoteJid]) {
    return;
  }

  processingChats[remoteJid] = true;

  try {

    if (command === "ai" && fullText.length < 4) {
      return await reply(m, "_Halo, ada yang bisa dibantu?_");
    }

    let content_ai = "";
    if (content_old) {
      content_ai += `Konteks: ${content_old}\n`;
    }
    content_ai += `Pertanyaan: ${fullText}`;

    const api = new ApiAutoresbot(config.APIKEY);

    const mediaType = isQuoted ? isQuoted.type : type;
    if (mediaType === "image") {
      const media = isQuoted
        ? await downloadQuotedMedia(message)
        : await downloadMedia(message);
      const mediaPath = path.join("tmp", media);

      if (!fs.existsSync(mediaPath)) {
        throw new Error("File media tidak ditemukan setelah diunduh.");
      }

      const url = await uploadImageFile(mediaPath, {
        convert: true,
        label: "AUTOAI",
      });

      const response2 = await api.get("/api/tools/imagerecognition", { url });
      if (!response2 || response2.code !== 200) {
        throw new Error("Gagal mendeteksi gambar.");
      }

      return await reply(m, response2.data);
    }

    const response = await api.get("/api/gemini", { text: content_ai });

    if (response?.data) {
      await reply(m, response.data);
    } else {
      throw new Error("Gagal mendapatkan respons dari API.");
    }
  } catch (error) {

    danger(command, `Kesalahan di lib/autoai.js: ${error.message}`);
    await reply(m, `_Terjadi kesalahan: ${error.message}_`);
  } finally {

    delete processingChats[remoteJid];
  }
}

export default autoAi;
