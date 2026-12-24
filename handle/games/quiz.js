import { handleQuizReply } from '../../lib/quizGame.js';

async function process(sock, messageInfo) {
  return await handleQuizReply(sock, messageInfo);
}

export const name = 'Quiz Game';

export default {
  name,
  priority: 10,
  process,
};
