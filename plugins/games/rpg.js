import {
  HOUSES,
  getRpgProfile,
  createRpgProfile,
  updateRpgProfile,
  getRpgLeaderboard,
  addUserMoney,
  applyExpAndLevelUp,
  checkCooldown,
  formatSeconds,
} from '../../lib/rpg.js';
import { findUser, updateUser } from '../../lib/users.js';

const randInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

async function handle(sock, messageInfo) {
  const { remoteJid, message, senderLid, pushName, content, prefix, command } = messageInfo;

  if (command === 'joinrp') {
    const existing = getRpgProfile(senderLid);
    if (existing) {
      return await sock.sendMessage(
        remoteJid,
        { text: `ℹ️ Kamu sudah terdaftar di RPG sebagai *${existing.name}* (Level ${existing.level}).` },
        { quoted: message }
      );
    }
    const name = String(content || pushName || 'Petualang').trim();
    const created = createRpgProfile(senderLid, name);
    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `⚔️ *SELAMAT DATANG DI RPG!*\n\n` +
          `• *Nama:* ${created.name}\n` +
          `• *Level:* ${created.level}\n` +
          `• *HP:* ${created.hp}/${created.max_hp}\n` +
          `• *Potion:* ${created.potion}\n\n` +
          `Mulai petualangan dengan *${prefix}adventure*, *${prefix}mining*, atau *${prefix}hunt*!`,
      },
      { quoted: message }
    );
  }

  if (command === 'rpgtop') {
    const top = getRpgLeaderboard(10);
    if (!top.length) {
      return await sock.sendMessage(
        remoteJid,
        { text: `ℹ️ Belum ada pemain RPG. Daftar dengan *${prefix}joinrp*.` },
        { quoted: message }
      );
    }
    const list = top
      .map(
        (p, i) =>
          `${i + 1}. *${p.name}* — Lv.${p.level} (EXP ${p.exp}) | 💎${p.diamond} 🔮${p.crystal}`
      )
      .join('\n');
    return await sock.sendMessage(
      remoteJid,
      { text: `🏆 *TOP 10 PETUALANG RPG*\n\n${list}` },
      { quoted: message }
    );
  }

  const profile = getRpgProfile(senderLid);
  if (!profile) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Kamu belum bergabung di RPG.\nKetik *${prefix}joinrp <nama>* untuk mendaftar.` },
      { quoted: message }
    );
  }

  if (command === 'inventori') {
    const user = await findUser(senderLid, 'rpg inventori');
    const money = user?.[1]?.money || 0;
    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `🎒 *INVENTORI RPG — ${profile.name}*\n\n` +
          `❤️ HP: *${profile.hp}/${profile.max_hp}*\n` +
          `⭐ Level: *${profile.level}* (EXP: ${profile.exp}/${profile.level * 100})\n` +
          `💰 Money: *${money}*\n` +
          `🏠 Rumah: *${profile.house}*\n\n` +
          `📦 *Resource:*\n` +
          `• 🪵 Kayu: *${profile.wood}*\n` +
          `• 🪨 Batu: *${profile.stone}*\n` +
          `• ⛓️ Besi: *${profile.iron}*\n` +
          `• 🪙 Emas: *${profile.gold}*\n` +
          `• 💎 Diamond: *${profile.diamond}*\n` +
          `• 🔮 Crystal: *${profile.crystal}*\n` +
          `• 🥩 Daging: *${profile.meat}*\n` +
          `• 🧪 Potion: *${profile.potion}*`,
      },
      { quoted: message }
    );
  }

  if (command === 'myhouse') {
    return await sock.sendMessage(
      remoteJid,
      { text: `🏠 *Rumah Kamu:* ${profile.house}\n❤️ *Max HP:* ${profile.max_hp}` },
      { quoted: message }
    );
  }

  if (command === 'heal') {
    if (profile.hp >= profile.max_hp) {
      return await sock.sendMessage(
        remoteJid,
        { text: `❤️ HP kamu sudah penuh (*${profile.hp}/${profile.max_hp}*).` },
        { quoted: message }
      );
    }
    if ((profile.potion || 0) <= 0) {
      return await sock.sendMessage(
        remoteJid,
        { text: `🧪 Potion habis! Beli dengan *${prefix}buypotion <jumlah>* (50 Money/potion).` },
        { quoted: message }
      );
    }
    const newHp = Math.min(profile.max_hp, profile.hp + 50);
    updateRpgProfile(senderLid, { hp: newHp, potion: profile.potion - 1 });
    return await sock.sendMessage(
      remoteJid,
      { text: `🧪 Memakai 1 Potion!\n❤️ HP sekarang: *${newHp}/${profile.max_hp}* (Sisa potion: ${profile.potion - 1})` },
      { quoted: message }
    );
  }

  if (command === 'buypotion') {
    const qty = Math.max(1, parseInt(String(content || '1').trim(), 10) || 1);
    const cost = qty * 50;
    const user = await findUser(senderLid, 'rpg buypotion');
    const money = user?.[1]?.money || 0;
    if (money < cost) {
      return await sock.sendMessage(
        remoteJid,
        { text: `❌ Money tidak cukup! Butuh *${cost} Money*, saldo kamu: *${money}*.` },
        { quoted: message }
      );
    }
    await updateUser(senderLid, { money: money - cost });
    updateRpgProfile(senderLid, { potion: (profile.potion || 0) + qty });
    return await sock.sendMessage(
      remoteJid,
      { text: `✅ Berhasil membeli *${qty} Potion* seharga *${cost} Money*!` },
      { quoted: message }
    );
  }

  if (command === 'buyhouse') {
    const key = String(content || '').trim().toLowerCase();
    const house = HOUSES[key];
    if (!house) {
      const daftar = Object.entries(HOUSES)
        .map(([k, h]) => `• *${k}* — ${h.name} (${h.price} Money, +${h.bonusHp} Max HP)`)
        .join('\n');
      return await sock.sendMessage(
        remoteJid,
        { text: `🏠 *DAFTAR RUMAH RPG*\n\n${daftar}\n\nContoh: *${prefix}buyhouse gubuk*` },
        { quoted: message }
      );
    }
    const user = await findUser(senderLid, 'rpg buyhouse');
    const money = user?.[1]?.money || 0;
    if (money < house.price) {
      return await sock.sendMessage(
        remoteJid,
        { text: `❌ Money tidak cukup! Harga *${house.name}*: *${house.price} Money*, saldo kamu: *${money}*.` },
        { quoted: message }
      );
    }
    await updateUser(senderLid, { money: money - house.price });
    const nextMaxHp = 100 + (profile.level - 1) * 15 + house.bonusHp;
    updateRpgProfile(senderLid, {
      house: house.name,
      max_hp: nextMaxHp,
      hp: nextMaxHp,
    });
    return await sock.sendMessage(
      remoteJid,
      { text: `🎉 Selamat! Kamu membeli *${house.name}*.\n❤️ Max HP meningkat menjadi *${nextMaxHp}*!` },
      { quoted: message }
    );
  }

  if (profile.hp < 20) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ HP kamu terlalu rendah (*${profile.hp}/${profile.max_hp}*). Ketik *${prefix}heal* dulu!` },
      { quoted: message }
    );
  }

  const now = Math.floor(Date.now() / 1000);

  if (command === 'adventure') {
    const wait = checkCooldown(profile.last_adventure, 120);
    if (wait > 0) {
      return await sock.sendMessage(
        remoteJid,
        { text: `⏳ Tunggu *${formatSeconds(wait)}* lagi sebelum berpetualang kembali.` },
        { quoted: message }
      );
    }
    const hpLost = randInt(10, 25);
    const moneyGain = randInt(40, 120);
    const expGain = randInt(25, 60);
    const crystalGain = Math.random() < 0.3 ? 1 : 0;
    const lv = applyExpAndLevelUp(profile, expGain);

    updateRpgProfile(senderLid, {
      hp: Math.max(1, profile.hp - hpLost),
      exp: lv.exp,
      level: lv.level,
      max_hp: lv.maxHp,
      crystal: (profile.crystal || 0) + crystalGain,
      last_adventure: now,
    });
    await addUserMoney(senderLid, moneyGain);

    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `🗺️ *PETUALANGAN SELESAI!*\n\n` +
          `• 💰 Money: *+${moneyGain}*\n` +
          `• ✨ EXP: *+${expGain}*${crystalGain ? `\n• 🔮 Crystal: *+${crystalGain}*` : ''}\n` +
          `• ❤️ HP berkurang: *-${hpLost}* (Sisa: ${Math.max(1, profile.hp - hpLost)}/${lv.maxHp})` +
          (lv.leveledUp ? `\n\n🎉 *LEVEL UP!* Sekarang Level *${lv.level}*!` : ''),
      },
      { quoted: message }
    );
  }

  if (command === 'mining') {
    const wait = checkCooldown(profile.last_mining, 120);
    if (wait > 0) {
      return await sock.sendMessage(
        remoteJid,
        { text: `⏳ Tunggu *${formatSeconds(wait)}* lagi sebelum menambang kembali.` },
        { quoted: message }
      );
    }
    const stone = randInt(3, 10);
    const iron = randInt(1, 5);
    const gold = randInt(0, 3);
    const diamond = Math.random() < 0.2 ? 1 : 0;
    const expGain = randInt(20, 45);
    const hpLost = randInt(5, 15);
    const lv = applyExpAndLevelUp(profile, expGain);

    updateRpgProfile(senderLid, {
      hp: Math.max(1, profile.hp - hpLost),
      stone: (profile.stone || 0) + stone,
      iron: (profile.iron || 0) + iron,
      gold: (profile.gold || 0) + gold,
      diamond: (profile.diamond || 0) + diamond,
      exp: lv.exp,
      level: lv.level,
      max_hp: lv.maxHp,
      last_mining: now,
    });

    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `⛏️ *HASIL MENAMBANG*\n\n` +
          `• 🪨 Batu: *+${stone}*\n` +
          `• ⛓️ Besi: *+${iron}*\n` +
          `• 🪙 Emas: *+${gold}*${diamond ? `\n• 💎 Diamond: *+${diamond}*` : ''}\n` +
          `• ✨ EXP: *+${expGain}*` +
          (lv.leveledUp ? `\n\n🎉 *LEVEL UP!* Sekarang Level *${lv.level}*!` : ''),
      },
      { quoted: message }
    );
  }

  if (command === 'hunt' || command === 'berburu') {
    const wait = checkCooldown(profile.last_hunt, 120);
    if (wait > 0) {
      return await sock.sendMessage(
        remoteJid,
        { text: `⏳ Tunggu *${formatSeconds(wait)}* lagi sebelum berburu kembali.` },
        { quoted: message }
      );
    }
    const meat = randInt(2, 6);
    const wood = randInt(2, 7);
    const moneyGain = randInt(25, 80);
    const expGain = randInt(20, 40);
    const hpLost = randInt(8, 20);
    const lv = applyExpAndLevelUp(profile, expGain);

    updateRpgProfile(senderLid, {
      hp: Math.max(1, profile.hp - hpLost),
      meat: (profile.meat || 0) + meat,
      wood: (profile.wood || 0) + wood,
      exp: lv.exp,
      level: lv.level,
      max_hp: lv.maxHp,
      last_hunt: now,
    });
    await addUserMoney(senderLid, moneyGain);

    return await sock.sendMessage(
      remoteJid,
      {
        text:
          `🏹 *HASIL BERBURU*\n\n` +
          `• 🥩 Daging: *+${meat}*\n` +
          `• 🪵 Kayu: *+${wood}*\n` +
          `• 💰 Money: *+${moneyGain}*\n` +
          `• ✨ EXP: *+${expGain}*` +
          (lv.leveledUp ? `\n\n🎉 *LEVEL UP!* Sekarang Level *${lv.level}*!` : ''),
      },
      { quoted: message }
    );
  }
}

export default {
  handle,
  Commands: [
    'joinrp',
    'inventori',
    'adventure',
    'mining',
    'hunt',
    'berburu',
    'heal',
    'buypotion',
    'buyhouse',
    'myhouse',
    'rpgtop',
  ],
  MenuCommands: [
    'joinrp',
    'inventori',
    'adventure',
    'mining',
    'hunt',
    'heal',
    'buypotion',
    'buyhouse',
    'myhouse',
    'rpgtop',
  ],
  OnlyPremium: false,
  OnlyOwner: false,
};
