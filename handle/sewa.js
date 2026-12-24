const ONLY_GC_SEWA = false;

import { findSewa } from "../lib/sewa.js";
import { logCustom } from "../lib/logger.js";
import { createBoundedSet } from "../lib/boundedStore.js";
import { prosesSewaHabis, kirimPeringatanSewa, statusSewa } from "../lib/sewaCek.js";

const nonSewaGroups = createBoundedSet({ max: 5000, ttl: 6 * 60 * 60 * 1000 });

async function process(sock, messageInfo) {
  const { remoteJid, isGroup, message } = messageInfo;

  if (!isGroup) {
    return true;
  }

  const dataSewa = await findSewa(remoteJid);

  if (dataSewa) {
    const status = statusSewa(dataSewa);

    if (status === "segera") {

      if (await kirimPeringatanSewa(sock, remoteJid, dataSewa, message)) return false;
    } else if (status === "habis") {

      await prosesSewaHabis(sock, remoteJid, dataSewa, message);
      return false;
    }
  } else {

    if (!nonSewaGroups.has(remoteJid)) {
      logCustom(
        "info",
        "GRUB INI BUKAN TERMASUK SEWABOT",
        `bukan-sewa-${remoteJid}.txt`
      );
      nonSewaGroups.add(remoteJid);
    }
    if (ONLY_GC_SEWA) {
      return false;
    }
  }
}

export default {
  name: "Sewa Handle",
  priority: 10,
  process,
};
