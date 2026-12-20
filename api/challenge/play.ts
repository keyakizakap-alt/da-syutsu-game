import { challengeEndpoint } from '../../server/challenge-api.js';

export default { fetch: challengeEndpoint('play', process.env) };
