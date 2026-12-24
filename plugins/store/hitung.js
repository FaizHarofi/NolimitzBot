function evalSimpleExpr(expr) {
  const cleaned = String(expr || '').replace(/x/gi, '*').replace(/:/g, '/').replace(/,/g, '.');
  if (!/^[0-9+\-*/().\s]+$/.test(cleaned)) return null;
  try {
    const val = Function(`"use strict"; return (${cleaned});`)();
    return typeof val === 'number' && Number.isFinite(val) ? val : null;
  } catch {
    return null;
  }
}

async function handle(sock, messageInfo) {
  const { remoteJid, message, content, prefix, command } = messageInfo;
  const raw = String(content || '').trim();

  if (command === 'hitung') {
    const res = evalSimpleExpr(raw);
    if (res === null) {
      return await sock.sendMessage(
        remoteJid,
        { text: `⚠️ Contoh: *${prefix}hitung (15000 * 3) + 5000*` },
        { quoted: message }
      );
    }
    return await sock.sendMessage(
      remoteJid,
      { text: `🧮 *Hasil:* \`${raw}\` = *${res.toLocaleString('id-ID')}*` },
      { quoted: message }
    );
  }

  const nums = raw
    .split(/\s+/)
    .map((n) => Number(n.replace(/,/g, '.')))
    .filter((n) => Number.isFinite(n));

  if (nums.length < 2) {
    return await sock.sendMessage(
      remoteJid,
      { text: `⚠️ Masukkan minimal 2 angka.\nContoh: *${prefix}${command} 15000 25000*` },
      { quoted: message }
    );
  }

  let result;
  if (command === 'tambah') result = nums.reduce((a, b) => a + b, 0);
  else if (command === 'kurang') result = nums.reduce((a, b) => a - b);
  else if (command === 'kali') result = nums.reduce((a, b) => a * b, 1);
  else if (command === 'bagi') {
    if (nums.slice(1).some((n) => n === 0)) {
      return await sock.sendMessage(remoteJid, { text: '❌ Tidak bisa membagi dengan 0.' }, { quoted: message });
    }
    result = nums.reduce((a, b) => a / b);
  }

  await sock.sendMessage(
    remoteJid,
    { text: `🧮 *Hasil ${command}:* *${Number(result).toLocaleString('id-ID')}*` },
    { quoted: message }
  );
}

export default {
  handle,
  Commands: ['hitung', 'tambah', 'kurang', 'kali', 'bagi'],
  MenuCommands: 'all',
  OnlyPremium: false,
  OnlyOwner: false,
};
