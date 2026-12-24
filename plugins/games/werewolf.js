import {
  wwRooms,
  wwPlayerRoom,
  assignRoles,
  checkWinCondition,
  formatPlayerList,
} from '../../lib/werewolf.js';

const ROLE_DESC = {
  werewolf: '🐺 Kamu adalah *WEREWOLF*! Setiap malam, kirim *.ww kill <nomor>* di chat pribadi bot untuk memangsa warga.',
  seer: '🔮 Kamu adalah *SEER (Peramal)*! Setiap malam, kirim *.ww see <nomor>* di chat pribadi bot untuk melihat peran pemain.',
  guardian: '🛡️ Kamu adalah *GUARDIAN (Pelindung)*! Setiap malam, kirim *.ww protect <nomor>* di chat pribadi bot untuk melindungi 1 pemain.',
  villager: '🧑‍🌾 Kamu adalah *VILLAGER (Warga)*! Diskusikan di grup pada siang hari dan vote siapa Werewolf-nya.',
};

async function startNightPhase(sock, room) {
  room.phase = 'night';
  room.nightKillTarget = null;
  room.nightProtectTarget = null;
  room.votes.clear();

  const mentions = room.players.map((p) => p.jid);
  await sock.sendMessage(room.groupId, {
    text:
      `🌙 *MALAM TIBA (Hari ke-${room.day})*\n\n` +
      `Daftar Pemain:\n${formatPlayerList(room)}\n\n` +
      `Werewolf, Seer, dan Guardian silakan cek PM bot untuk menjalankan aksi malam (*35 detik*).`,
    mentions,
  });

  if (room.timer) clearTimeout(room.timer);
  room.timer = setTimeout(() => resolveNightPhase(sock, room), 35000);
}

async function resolveNightPhase(sock, room) {
  if (!wwRooms.has(room.groupId) || room.phase !== 'night') return;

  let killedPlayer = null;
  if (room.nightKillTarget !== null) {
    const victim = room.players[room.nightKillTarget];
    if (victim && victim.alive && room.nightKillTarget !== room.nightProtectTarget) {
      victim.alive = false;
      killedPlayer = victim;
    }
  }

  const winner = checkWinCondition(room);
  if (winner) return finishGame(sock, room, winner);

  room.phase = 'day';
  const mentions = room.players.map((p) => p.jid);
  const nightReport = killedPlayer
    ? `💀 Tadi malam *@${killedPlayer.jid.split('@')[0]}* telah dimangsa Werewolf!`
    : '🛡️ Tadi malam *tidak ada korban*!';

  await sock.sendMessage(room.groupId, {
    text:
      `☀️ *PAGI TIBA (Hari ke-${room.day})*\n\n` +
      `${nightReport}\n\n` +
      `Daftar Pemain:\n${formatPlayerList(room)}\n\n` +
      `Ketik *.ww vote <nomor>* di grup (*45 detik*) untuk menggantung tersangka!`,
    mentions,
  });

  if (room.timer) clearTimeout(room.timer);
  room.timer = setTimeout(() => resolveDayPhase(sock, room), 45000);
}

async function resolveDayPhase(sock, room) {
  if (!wwRooms.has(room.groupId) || room.phase !== 'day') return;

  const tally = new Map();
  for (const targetIdx of room.votes.values()) {
    tally.set(targetIdx, (tally.get(targetIdx) || 0) + 1);
  }

  let topIdx = null;
  let topVotes = 0;
  let tie = false;
  for (const [idx, count] of tally.entries()) {
    if (count > topVotes) {
      topVotes = count;
      topIdx = idx;
      tie = false;
    } else if (count === topVotes) {
      tie = true;
    }
  }

  let voteReport = '⚖️ Voting seri atau tidak ada yang memilih — tidak ada yang dieksekusi.';
  if (topIdx !== null && !tie) {
    const executed = room.players[topIdx];
    if (executed && executed.alive) {
      executed.alive = false;
      voteReport = `⚖️ *@${executed.jid.split('@')[0]}* dieksekusi oleh warga! (Peran: *${executed.role.toUpperCase()}*)`;
    }
  }

  const mentions = room.players.map((p) => p.jid);
  await sock.sendMessage(room.groupId, { text: voteReport, mentions });

  const winner = checkWinCondition(room);
  if (winner) return finishGame(sock, room, winner);

  room.day += 1;
  await startNightPhase(sock, room);
}

async function finishGame(sock, room, winner) {
  if (room.timer) clearTimeout(room.timer);
  wwRooms.delete(room.groupId);
  for (const p of room.players) wwPlayerRoom.delete(p.jid);

  const title =
    winner === 'villagers'
      ? '🎉 *WARGA MENANG!* Semua Werewolf berhasil dieliminasi!'
      : '🐺 *WEREWOLF MENANG!* Jumlah Werewolf sudah menguasai desa!';
  const mentions = room.players.map((p) => p.jid);
  await sock.sendMessage(room.groupId, {
    text: `${title}\n\n*Daftar Peran:*\n${formatPlayerList(room, true)}`,
    mentions,
  });
}

async function handle(sock, messageInfo) {
  const { remoteJid, isGroup, message, sender, content, prefix, command } = messageInfo;
  const parts = String(content || '').trim().split(/\s+/).filter(Boolean);
  const sub = (parts[0] || '').toLowerCase();
  const arg = parts[1];

  // Aksi malam lewat PM (kill / see / protect)
  if (!isGroup || command === 'wwpc') {
    const groupId = wwPlayerRoom.get(sender);
    const room = groupId ? wwRooms.get(groupId) : null;
    if (!room || room.phase !== 'night') {
      return await sock.sendMessage(
        remoteJid,
        { text: 'ℹ️ Tidak ada sesi malam Werewolf aktif untukmu saat ini.' },
        { quoted: message }
      );
    }
    const me = room.players.find((p) => p.jid === sender && p.alive);
    if (!me) {
      return await sock.sendMessage(remoteJid, { text: '💀 Kamu sudah tereliminasi.' }, { quoted: message });
    }
    const idx = parseInt(arg, 10) - 1;
    const target = room.players[idx];
    if (!target || !target.alive) {
      return await sock.sendMessage(
        remoteJid,
        { text: `⚠️ Nomor pemain tidak valid atau sudah mati.\n${formatPlayerList(room)}` },
        { quoted: message }
      );
    }

    if (sub === 'kill' && me.role === 'werewolf') {
      room.nightKillTarget = idx;
      return await sock.sendMessage(remoteJid, { text: `🐺 Target malam ini dikunci ke nomor *${idx + 1}*.` }, { quoted: message });
    }
    if (sub === 'see' && me.role === 'seer') {
      return await sock.sendMessage(
        remoteJid,
        { text: `🔮 Penglihatan Seer: Nomor *${idx + 1}* adalah *${target.role.toUpperCase()}*.` },
        { quoted: message }
      );
    }
    if (sub === 'protect' && me.role === 'guardian') {
      room.nightProtectTarget = idx;
      return await sock.sendMessage(remoteJid, { text: `🛡️ Malam ini kamu melindungi nomor *${idx + 1}*.` }, { quoted: message });
    }
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Perintah tidak sesuai peranmu atau format salah.' },
      { quoted: message }
    );
  }

  if (!sub) {
    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `🐺 *WEREWOLF GAME*\n\n` +
          `• *${prefix}ww create* — Buat room\n` +
          `• *${prefix}ww join* — Gabung room\n` +
          `• *${prefix}ww start* — Mulai game (min 4 pemain)\n` +
          `• *${prefix}ww vote <nomor>* — Vote di siang hari\n` +
          `• *${prefix}ww status* — Cek pemain\n` +
          `• *${prefix}ww end* — Akhiri paksa room`,
      },
      { quoted: message }
    );
  }

  const room = wwRooms.get(remoteJid);

  if (sub === 'create') {
    if (room) {
      return await sock.sendMessage(remoteJid, { text: '⚠️ Sudah ada room Werewolf di grup ini.' }, { quoted: message });
    }
    wwRooms.set(remoteJid, {
      groupId: remoteJid,
      host: sender,
      phase: 'waiting',
      day: 1,
      players: [{ jid: sender, role: null, alive: true }],
      votes: new Map(),
      nightKillTarget: null,
      nightProtectTarget: null,
      timer: null,
    });
    wwPlayerRoom.set(sender, remoteJid);
    return await sock.sendMessage(
      remoteJid,
      { text: `🐺 Room Werewolf dibuat! Pemain lain ketik *${prefix}ww join* (minimal 4 pemain), lalu *${prefix}ww start*.` },
      { quoted: message }
    );
  }

  if (!room) {
    return await sock.sendMessage(
      remoteJid,
      { text: `ℹ️ Belum ada room Werewolf. Ketik *${prefix}ww create* untuk membuat.` },
      { quoted: message }
    );
  }

  if (sub === 'join') {
    if (room.phase !== 'waiting') {
      return await sock.sendMessage(remoteJid, { text: '⚠️ Game sudah dimulai.' }, { quoted: message });
    }
    if (room.players.some((p) => p.jid === sender)) {
      return await sock.sendMessage(remoteJid, { text: 'ℹ️ Kamu sudah bergabung di room ini.' }, { quoted: message });
    }
    room.players.push({ jid: sender, role: null, alive: true });
    wwPlayerRoom.set(sender, remoteJid);
    return await sock.sendMessage(
      remoteJid,
      { text: `✅ Bergabung! Total pemain saat ini: *${room.players.length}*` },
      { quoted: message }
    );
  }

  if (sub === 'status') {
    return await sock.sendMessage(
      remoteJid,
      {
        text: `🐺 *STATUS WEREWOLF* (${room.phase.toUpperCase()})\n\n${formatPlayerList(room)}`,
        mentions: room.players.map((p) => p.jid),
      },
      { quoted: message }
    );
  }

  if (sub === 'end') {
    if (room.timer) clearTimeout(room.timer);
    wwRooms.delete(remoteJid);
    for (const p of room.players) wwPlayerRoom.delete(p.jid);
    return await sock.sendMessage(remoteJid, { text: '🛑 Room Werewolf diakhiri.' }, { quoted: message });
  }

  if (sub === 'start') {
    if (room.phase !== 'waiting') {
      return await sock.sendMessage(remoteJid, { text: '⚠️ Game sudah berjalan.' }, { quoted: message });
    }
    if (room.players.length < 4) {
      return await sock.sendMessage(
        remoteJid,
        { text: `⚠️ Minimal *4 pemain* untuk mulai (saat ini: ${room.players.length}).` },
        { quoted: message }
      );
    }
    assignRoles(room.players);
    const listText = formatPlayerList(room);
    for (let i = 0; i < room.players.length; i++) {
      const p = room.players[i];
      await sock
        .sendMessage(p.jid, {
          text: `${ROLE_DESC[p.role]}\n\n*Daftar Pemain:*\n${listText}`,
          mentions: room.players.map((x) => x.jid),
        })
        .catch(() => {});
    }
    await startNightPhase(sock, room);
    return;
  }

  if (sub === 'vote') {
    if (room.phase !== 'day') {
      return await sock.sendMessage(remoteJid, { text: '⚠️ Voting hanya bisa dilakukan saat fase siang.' }, { quoted: message });
    }
    const me = room.players.find((p) => p.jid === sender && p.alive);
    if (!me) {
      return await sock.sendMessage(remoteJid, { text: '⚠️ Kamu tidak ikut bermain atau sudah mati.' }, { quoted: message });
    }
    const idx = parseInt(arg, 10) - 1;
    const target = room.players[idx];
    if (!target || !target.alive) {
      return await sock.sendMessage(remoteJid, { text: '⚠️ Nomor pemain tidak valid atau sudah mati.' }, { quoted: message });
    }
    room.votes.set(sender, idx);
    return await sock.sendMessage(
      remoteJid,
      { text: `🗳️ Vote dicatat untuk nomor *${idx + 1}*.` },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: ['werewolf', 'ww', 'wwpc'],
  OnlyPremium: false,
  OnlyOwner: false,
};
