import { findUser, updateUser } from '../../lib/users.js';

const FRUITS = ['🍓', '🍌', '🍇', '🍉', '🍏', '🍭', '💎'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = () => FRUITS[Math.floor(Math.random() * FRUITS.length)];

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, prefix, command, senderLid } = messageInfo;
  const bet = parseInt(String(content || '10').trim(), 10);

  if (Number.isNaN(bet) || bet < 5) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Minimal taruhan *5 Money*.\nContoh: *${prefix}${command} 25*` },
      { quoted: message }
    );
  }

  const user = await findUser(senderLid, 'bonanza');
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
    { text: `🍬 *SWEET BONANZA*\n\n[ ${pick()} | ${pick()} | ${pick()} | ${pick()} ]\n_Sedang spin..._` },
    { quoted: message }
  );

  await sleep(700);
  const row = [pick(), pick(), pick(), pick()];
  const counts = {};
  for (const s of row) counts[s] = (counts[s] || 0) + 1;
  const maxMatch = Math.max(...Object.values(counts));

  let mult = 0;
  if (maxMatch === 4) mult = 5;
  else if (maxMatch === 3) mult = 2.5;
  else if (maxMatch === 2 && row.includes('🍭')) mult = 1.5;

  const win = Math.floor(bet * mult);
  const net = win - bet;
  const newMoney = Math.max(0, money + net);
  await updateUser(senderLid, { money: newMoney });

  const info =
    net >= 0
      ? `🎉 *Menang ${mult}x!* (+${win} Money)`
      : `😢 *Zonk!* (-${bet} Money)`;

  await sock.sendMessage(remoteJid, {
    text: `🍬 *SWEET BONANZA*\n\n[ ${row.join(' | ')} ]\n\n${info}\n💰 Saldo: *${newMoney} Money*`,
    edit: sent.key,
  });
}

export default {
  handle,
  Commands: ['bonanza'],
  OnlyPremium: false,
  OnlyOwner: false,
};
