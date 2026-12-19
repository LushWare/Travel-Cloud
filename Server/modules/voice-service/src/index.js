// [monolith] env is loaded once per service by Server/src/env.js
import app from './app.js';
import logger from './config/logger.js';

const PORT = globalThis.__monolithEnv["voice-service"].PORT || 3012;

app.listen(PORT, '0.0.0.0', () => logger.info({ port: PORT }, 'voice-service started'));
