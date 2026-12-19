import pino from 'pino';

const isProduction = globalThis.__monolithEnv["assistant-service"].NODE_ENV === 'production';
const level = globalThis.__monolithEnv["assistant-service"].LOG_LEVEL || (isProduction ? 'info' : 'debug');

const logger = pino({
  level,
  redact: {
    paths: ['password', 'token', 'authorization', 'email', 'req.headers.cookie', 'req.headers.authorization', 'req.headers.x-internal-token'],
    censor: '[REDACTED]',
  },
  mixin() {
    return { service: 'assistant-service', env: globalThis.__monolithEnv["assistant-service"].NODE_ENV || 'development' };
  },
  ...(isProduction ? {} : {
    transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname,service,env' } },
  }),
});

export default logger;
