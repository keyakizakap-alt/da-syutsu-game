import { handleRoute } from '../server/handlers.js';
import { counterFromEnv } from '../server/counter.js';

export default {
  fetch(request: Request) {
    return handleRoute(request, {env: process.env, counter: counterFromEnv(process.env)});
  },
};
