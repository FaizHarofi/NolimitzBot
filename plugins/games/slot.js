import { findUser, updateUser } from '../../lib/users.js';

const SYMBOLS = ['🍒', '🍋', '🍉', '🍇', '🔔', '💎', '7️⃣'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = () => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];

function renderGrid(grid) {
  return [
    `╔═════════════╗`,
    `║ ${grid[0].join(' │ ')} ║`,
    `║ ${grid[1].join(' │ ')} ║  ◀`,
    `║ ${grid[2].join(' │ ')} ║`,
    `╚═════════════╝`,
  ].join('\n');
}

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, prefix, command, senderLid } = messageInfo;
  const bet = parseInt(String(content || '10').trim(), 10);

  if (Number.isNaN(bet) || bet < 5) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Minimal taruhan *5 Money*.\nContoh: *${prefix}${command} 20*` },
      { quoted: message }
    );
  }

  const user = await findUser(senderLid, 'slot');
  if (!user) {
    return await sock.sendMessage(
      remoteJid,
      { text: '⚠️ Akun belum terdaftar di database.' },
      { quoted: message }
    );
  }

  const [, userData] = user;
  const money = userData.money || 0;
  if (money < bet) {
    return await sock.sendMessage(
      remoteJid,
      { text: `❌ Money tidak cukup! Money kamu: *${money}*, taruhan: *${bet}*.` },
      { quoted: message }
    );
  }

  const sent = await sock.sendMessage(
    remoteJid,
    { text: `🎰 *SLOT MACHINE*\n\n${renderGrid([[pick(), pick(), pick()], [pick(), pick(), pick()], [pick(), pick(), pick()]])}\n\n_Memutar..._` },
    { quoted: message }
  );

  await sleep(700);
  const finalGrid = [
    [pick(), pick(), pick()],
    [pick(), pick(), pick()],
    [pick(), pick(), pick()],
  ];

  const [a, b, c] = finalGrid[1];
  let multiplier = 0;
  let statusText = '😢 *Kalah!* Coba lagi.';

  if (a === b && b === c) {
    multiplier = a === '7️⃣' || a === '💎' ? 5 : 3;
    statusText = `🎉 *JACKPOT ${multiplier}x!*`;
  } else if (a === b || b === c || a === c) {
    multiplier = 1.5;
    statusText = '✨ *Menang Tipis (1.5x)!*';
  }

  const winAmount = Math.floor(bet * multiplier);
  const netDelta = winAmount - bet;
  const newMoney = Math.max(0, money + netDelta);
  await updateUser(senderLid, { money: newMoney });

  const hasilBaris =
    netDelta >= 0
      ? `🎁 Menang: *+${winAmount} Money* (Bersih: *+${netDelta}*)`
      : `💸 Kalah: *-${bet} Money*`;

  await sock.sendMessage(remoteJid, {
    text: `🎰 *SLOT MACHINE*\n\n${renderGrid(finalGrid)}\n\n${statusText}\n${hasilBaris}\n💰 Saldo: *${newMoney} Money*`,
    edit: sent.key,
  });
}

export default {
  handle,
  Commands: ['slot', 'jackpot'],
  OnlyPremium: false,
  OnlyOwner: false,
};
