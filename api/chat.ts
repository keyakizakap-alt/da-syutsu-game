import { handleChat } from '../server/chat.js';
import { counterFromEnv } from '../server/counter.js';

export default {
  fetch(request:Request) {
    return handleChat(request,{env:process.env,counter:counterFromEnv(process.env)});
  },
};
