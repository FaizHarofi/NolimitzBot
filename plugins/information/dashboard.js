import { reply } from '../../lib/utils.js';
import { getDb, topCommandHits } from '../../lib/database.js';

async function handle(sock, messageInfo) {
  const { m } = messageInfo;
  const db = getDb();
  const usersCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get()?.cnt || 0;
  const groupsCount = db.prepare('SELECT COUNT(*) AS cnt FROM groups_data').get()?.cnt || 0;
  const top = topCommandHits(15);

  const upSecs = Math.floor(process.uptime());
  const hours = Math.floor(upSecs / 3600);
  const mins = Math.floor((upSecs % 3600) / 60);
  const secs = upSecs % 60;

  let text =
    `📊 *DASHBOARD STATISTIK BOT*\n\n` +
    `• *Total User:* ${usersCount}\n` +
    `• *Total Grup:* ${groupsCount}\n` +
    `• *Uptime:* ${hours}j ${mins}m ${secs}d\n\n` +
    `🔥 *Top Command Terpopuler:*\n`;

  if (top.length === 0) {
    text += '_Belum ada statistik pemakaian command._';
  } else {
    top.forEach((row, idx) => {
      text += `${idx + 1}. \`${row.command}\` — *${row.hits}* hit\n`;
    });
  }

  await reply(m, text.trimEnd());
}

export default {
  handle,
  Commands: ['dashboard', 'statcmd'],
  OnlyPremium: false,
  OnlyOwner: false,
};
