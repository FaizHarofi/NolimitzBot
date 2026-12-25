import { jidNormalizedUser } from 'baileys';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function handle(sock, messageInfo) {
  const { remoteJid, message } = messageInfo;

  try {
    await sock.sendMessage(remoteJid, { react: { text: '⏳', key: message.key } }).catch(() => {});

    const botJid = sock.user?.id ? jidNormalizedUser(sock.user.id) : '';
    const botLid = sock.user?.lid ? jidNormalizedUser(sock.user.lid) : '';
    const groups = await sock.groupFetchAllParticipating();

    const closedNonAdmin = Object.values(groups || {}).filter((g) => {
      if (!g.announce) return false;
      const botMember = (g.participants || []).find((p) => {
        const pid = p.id ? jidNormalizedUser(p.id) : '';
        const pnum = p.phoneNumber ? jidNormalizedUser(p.phoneNumber) : '';
        return (botJid && (pid === botJid || pnum === botJid)) || (botLid && pid === botLid);
      });
      return !botMember?.admin;
    });

    if (!closedNonAdmin.length) {
      return await sock.sendMessage(
        remoteJid,
        { text: 'ℹ️ Tidak ada grup tertutup (non-admin) yang perlu ditinggalkan.' },
        { quoted: message }
      );
    }

    let left = 0;
    for (const g of closedNonAdmin) {
      try {
        await sock.groupLeave(g.id);
        left++;
        await sleep(1200);
      } catch {}
    }

    await sock.sendMessage(
      remoteJid,
      { text: `✅ Berhasil keluar dari *${left}/${closedNonAdmin.length}* grup tertutup (bot bukan admin).` },
      { quoted: message }
    );
  } catch (err) {
    await sock.sendMessage(
      remoteJid,
      { text: `❌ Gagal memproses grup: ${err?.message || err}` },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: ['leaveclosed'],
  OnlyPremium: false,
  OnlyOwner: true,
};
