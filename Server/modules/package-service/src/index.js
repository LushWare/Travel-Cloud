// [monolith] env is loaded once per service by Server/src/env.js
import app from './app.js';

const PORT = globalThis.__monolithEnv["package-service"].PORT || 3003;

app.listen(PORT, () => console.log(`Package service running on port ${PORT}`));
