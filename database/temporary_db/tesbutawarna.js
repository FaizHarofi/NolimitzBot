const DB_tesbutawarna = {};

function addUser(remoteJid, data) {
  DB_tesbutawarna[remoteJid] = data;
}

function removeUser(remoteJid) {
  delete DB_tesbutawarna[remoteJid];
}

function getUser(remoteJid) {
  return DB_tesbutawarna[remoteJid] || null;
}

function isUserPlaying(remoteJid) {
  return Boolean(DB_tesbutawarna[remoteJid]);
}

export { DB_tesbutawarna, addUser, removeUser, getUser, isUserPlaying };
