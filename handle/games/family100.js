import { removeUser, getUser, isUserPlaying } from '../../database/temporary_db/family100.js';
import { sendTextWithMentions } from '../../lib/utils.js';
import { addUser, updateUser, deleteUser, findUser } from '../../lib/users.js';

async function process(sock, messageInfo) {
  const { remoteJid, fullText, message, senderLid } = messageInfo;

  if (!isUserPlaying(remoteJid)) {
    return true;
  }

  const data = getUser(remoteJid);

  if (!data || !data.answer || !Array.isArray(data.answer)) {
    console.error('Data pengguna tidak valid atau jawaban tidak ditemukan:', data);
    return true;
  }

  let isSurrender = fullText.toLowerCase().includes('nyerah');
  let isWin = false;

  if (isSurrender) {

    data.terjawab = data.terjawab.map((item) => item || '');
  } else {

    const normalizedAnswer = fullText.toLowerCase().replace(/[^\w\s\-]+/, '');
    const index = data.answer.findIndex(
      (answer) => answer.toLowerCase().replace(/[^\w\s\-]+/, '') === normalizedAnswer,
    );

    if (index === -1 || data.terjawab[index]) {
      return true;
    }

    data.terjawab[index] = senderLid;

    isWin = data.terjawab.every(Boolean);
  }

  const hasSpacedAnswer = data.answer.some((answer) => answer.includes(' '));
  const caption = `
*Jawablah Pertanyaan Berikut :*
${data.soal}

Terdapat ${data.answer.length} Jawaban ${hasSpacedAnswer ? `(beberapa jawaban terdapat spasi)` : ''}
${
  isWin
    ? `Semua jawaban telah terjawab! 🎉`
    : isSurrender
      ? 'Menyerah! Berikut semua jawabannya:'
      : ''
}
${data.answer
  .map((jawaban, index) =>

    isSurrender || data.terjawab[index]
      ? `(${index + 1}) ${jawaban} ${
          data.terjawab[index] ? `@${data.terjawab[index].split('@')[0]}` : ''
        }`
      : null,
  )
  .filter(Boolean)
  .join('\n')}`.trim();

  const hadiahPerJawabanBenar = data.hadiahPerJawabanBenar;
  const hadiahJikaMenang = data.hadiahJikaMenang;
  let MoneyClaim;

  if (!isSurrender) {

    const user = await findUser(senderLid, 'family100 plugins');

    if (isWin) {
      MoneyClaim = hadiahJikaMenang;
    } else {

      MoneyClaim = hadiahPerJawabanBenar;
    }

    if (user) {
      const [docId, userData] = user;
      const moneyAdd = (userData.money || 0) + MoneyClaim;
      await updateUser(senderLid, { money: moneyAdd });
    } else {
    }
  }

  const answerers = data.terjawab.filter(Boolean);

  if (isWin) {

    await sendTextWithMentions(
      sock,
      remoteJid,
      `🎉 Selamat! Semua Jawaban telah terjawab. Anda mendapatkan ${MoneyClaim} Money.`,
      [senderLid],
      message,
    );
  } else {
    if (!isSurrender) {
      const captionNew = `Jawaban Benar anda dapat ${MoneyClaim} Money\n\n${caption}`;

      await sendTextWithMentions(sock, remoteJid, captionNew, answerers, message);
      return true;
    }

    await sendTextWithMentions(sock, remoteJid, caption, answerers, message);
  }

  if (isWin || isSurrender) {

    removeUser(remoteJid);
  }

  return true;
}

export const name = 'Family 100';
export const priority = 10;
export { process };
