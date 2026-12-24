import {
  removeUser,
  getUser,
  isUserPlaying,
  updateGame,
} from "../../database/temporary_db/tictactoe.js";
import { sendTextWithMentions } from "../../lib/utils.js";

const SYMBOLS = {
  X: "❌",
  O: "⭕",
  1: "1️⃣",
  2: "2️⃣",
  3: "3️⃣",
  4: "4️⃣",
  5: "5️⃣",
  6: "6️⃣",
  7: "7️⃣",
  8: "8️⃣",
  9: "9️⃣",
};

async function process(sock, messageInfo) {
  const { remoteJid, fullText, message, sender } = messageInfo;

  if (!isUserPlaying(remoteJid)) {
    return true;
  }

  const data = getUser(remoteJid);

  const lowerText = fullText.toLowerCase();

  if (lowerText.includes("nyerah")) {
    removeUser(remoteJid);
    await sock.sendMessage(
      remoteJid,
      {
        text: `Yahh menyerah 😢\nGame dibatalkan!\n\nIngin bermain? Ketik *.tictactoe*`,
      },
      { quoted: message }
    );
    return false;
  }

  if (lowerText.includes("ttc") || lowerText.includes("tictactoe")) {
    if (data.playerX === sender) return false;
    if (data.state === "PLAYING") return false;

    data.playerO = sender;
    data.game.playerO = sender;
    data.state = "PLAYING";
    updateGame(remoteJid, data);

    const board = data.game.render().map((v) => SYMBOLS[v] || v);
    const gameBoard = `
Room ID: ${data.id_room}

${board.slice(0, 3).join("")}
${board.slice(3, 6).join("")}
${board.slice(6).join("")}

Menunggu @${data.game.currentTurn.split("@")[0]}

Ketik *nyerah* untuk menyerah dan mengakui kekalahan
        `.trim();

    await sendTextWithMentions(
      sock,
      remoteJid,
      gameBoard,
      [data.game.currentTurn],
      message
    );
    return false;
  }

  const match = typeof fullText === 'string' ? fullText.match(/^\d$/) : null;
  if (match) {
    const move = parseInt(match[0], 10) - 1;
    const player = sender === data.playerX ? 0 : 1;

    const result = data.game.turn(player, move);

    if (result === -1) {
      return;
    } else if (result === 0) {
      return;
    } else if (result === -2) {
      return;
    } else if (result === -3) {
      removeUser(remoteJid);
      await sock.sendMessage(
        remoteJid,
        { text: `Game selesai! Tidak ada pemenang.` },
        { quoted: message }
      );
    } else {
      const board = data.game.render().map((v) => SYMBOLS[v] || v);
      const boardDisplay = `
Room ID: ${data.id_room}

${board.slice(0, 3).join("")}
${board.slice(3, 6).join("")}
${board.slice(6).join("")}

Giliran @${data.game.currentTurn.split("@")[0]}

Ketik angka 1-9 untuk bermain.
            `.trim();

      await sendTextWithMentions(
        sock,
        remoteJid,
        boardDisplay,
        [data.game.currentTurn],
        message
      );

      const winner = data.game.winner;
      if (winner) {
        removeUser(remoteJid);
        await sendTextWithMentions(
          sock,
          remoteJid,
          `Selamat! 🎉 @${winner.split("@")[0]} memenangkan permainan.`,
          [winner],
          message
        );
      }
    }

    return false;
  }

  return true;
}

export const name = "Tictactoe";
export const priority = 10;
export { process };
