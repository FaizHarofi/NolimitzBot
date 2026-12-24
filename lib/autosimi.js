import config from "../config.js";
import { danger, reply } from "./utils.js";

const ApiAutoresbot = await import("api-autoresbot").then(
  (mod) => mod.default || mod
);

const processingChats = {};

async function autoSimi(sock, messageInfo, content_old) {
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
    if (command === "simi" && fullText.length < 6) {
      return await reply(m, "_Apaan ?_");
    }

    let content_simi = "";
    if (content_old) {
      content_simi += `Konteks: ${content_old}\n`;
    }
    content_simi += `Pertanyaan: ${fullText}`;

    const api = new ApiAutoresbot(config.APIKEY);

    const response = await api.get("/api/simi", {
      text: content_simi,
      language: "id",
    });

    if (response?.data) {
      await reply(m, response.data);
    } else {
      throw new Error("Gagal mendapatkan respons dari API.");
    }
  } catch (error) {

    danger(command, `Kesalahan di lib/autosimi.js: ${error.message}`);
    await reply(m, `_Terjadi kesalahan: ${error.message}_`);
  } finally {

    delete processingChats[remoteJid];
  }
}

export default autoSimi;
