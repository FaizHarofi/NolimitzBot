export const wwRooms = new Map();
export const wwPlayerRoom = new Map();

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function assignRoles(players) {
  const total = players.length;
  const wwCount = total >= 7 ? 2 : 1;
  const roles = [];
  for (let i = 0; i < wwCount; i++) roles.push('werewolf');
  roles.push('seer');
  roles.push('guardian');
  while (roles.length < total) roles.push('villager');

  const mixed = shuffle(roles);
  players.forEach((p, idx) => {
    p.role = mixed[idx];
    p.alive = true;
  });
}

export function checkWinCondition(room) {
  const alive = room.players.filter((p) => p.alive);
  const wolves = alive.filter((p) => p.role === 'werewolf');
  const villagers = alive.filter((p) => p.role !== 'werewolf');

  if (wolves.length === 0) return 'villagers';
  if (wolves.length >= villagers.length) return 'werewolves';
  return null;
}

export function formatPlayerList(room, showRoles = false) {
  return room.players
    .map((p, idx) => {
      const status = p.alive ? '🟢' : '💀';
      const roleStr = showRoles ? ` [${p.role.toUpperCase()}]` : '';
      return `${idx + 1}. ${status} @${p.jid.split('@')[0]}${roleStr}`;
    })
    .join('\n');
}
