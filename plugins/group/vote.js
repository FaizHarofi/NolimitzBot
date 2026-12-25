const voteRooms = new Map();

async function handle(sock, messageInfo) {
  const { remoteJid, isGroup, message, sender, content, prefix, command } = messageInfo;

  if (!isGroup) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Fitur voting hanya bisa dipakai di dalam grup.' },
      { quoted: message }
    );
  }

  if (command === 'vote') {
    if (voteRooms.has(remoteJid)) {
      return await sock.sendMessage(
        remoteJid,
        { text: `⚠️ Masih ada sesi voting aktif! Ketik *${prefix}checkvote* atau *${prefix}delvote*.` },
        { quoted: message }
      );
    }
    const reason = String(content || '').trim();
    if (!reason) {
      return await sock.sendMessage(
        remoteJid,
        { text: `⚠️ Masukkan topik voting.\nContoh: *${prefix}vote Ganti nama grup?*` },
        { quoted: message }
      );
    }
    voteRooms.set(remoteJid, {
      reason,
      owner: sender,
      up: new Set(),
      down: new Set(),
    });
    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `🗳️ *VOTING DIMULAI*\n\n` +
          `• *Topik:* ${reason}\n` +
          `• *Setuju:* ${prefix}upvote\n` +
          `• *Tidak Setuju:* ${prefix}downvote\n` +
          `• *Cek Hasil:* ${prefix}checkvote\n` +
          `• *Hapus:* ${prefix}delvote`,
      },
      { quoted: message }
    );
  }

  const room = voteRooms.get(remoteJid);
  if (!room) {
    return await sock.sendMessage(
      remoteJid,
      { text: `ℹ️ Tidak ada sesi voting di grup ini. Mulai dengan *${prefix}vote <topik>*.` },
      { quoted: message }
    );
  }

  if (command === 'upvote') {
    room.down.delete(sender);
    room.up.add(sender);
    return await sock.sendMessage(
      remoteJid,
      { text: `👍 Vote *SETUJU* dicatat! (Setuju: ${room.up.size} | Tidak: ${room.down.size})` },
      { quoted: message }
    );
  }

  if (command === 'downvote') {
    room.up.delete(sender);
    room.down.add(sender);
    return await sock.sendMessage(
      remoteJid,
      { text: `👎 Vote *TIDAK SETUJU* dicatat! (Setuju: ${room.up.size} | Tidak: ${room.down.size})` },
      { quoted: message }
    );
  }

  if (command === 'checkvote') {
    const upList = Array.from(room.up).map((j, i) => `${i + 1}. @${j.split('@')[0]}`).join('\n') || '_Belum ada_';
    const downList = Array.from(room.down).map((j, i) => `${i + 1}. @${j.split('@')[0]}`).join('\n') || '_Belum ada_';
    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `📊 *HASIL VOTING*\n` +
          `• *Topik:* ${room.reason}\n\n` +
          `👍 *Setuju (${room.up.size}):*\n${upList}\n\n` +
          `👎 *Tidak Setuju (${room.down.size}):*\n${downList}`,
        mentions: [...room.up, ...room.down],
      },
      { quoted: message }
    );
  }

  if (command === 'delvote') {
    voteRooms.delete(remoteJid);
    return await sock.sendMessage(
      remoteJid,
      { text: '🗑️ Sesi voting telah dihapus.' },
      { quoted: message }
    );
  }
}

export default {
  OnlyGroup: true,
  handle,
  Commands: ['vote', 'upvote', 'downvote', 'checkvote', 'delvote'],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
};
