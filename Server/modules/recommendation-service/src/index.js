// [monolith] env is loaded once per service by Server/src/env.js
import app from './app.js';

const PORT = globalThis.__monolithEnv["recommendation-service"].PORT || 3013;
app.listen(PORT, '0.0.0.0');