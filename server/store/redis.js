// Production storage: ioredis. Routes use the same Redis command subset as
// the local file store, so both environments share one route implementation.
const Redis = require('ioredis');

const REDIS_URL = process.env.REDIS_URL;

const redis = new Redis(REDIS_URL, {
  connectTimeout: 10000,
  commandTimeout: 8000,
  maxRetriesPerRequest: 2,
  retryStrategy(times) {
    if (times > 2) return null;
    return Math.min(times * 400, 2000);
  },
  lazyConnect: true,
  tls: undefined,
});

redis.kind = 'redis';

let ready = false;
redis.on('connect', () => { ready = true; console.log('[DB] Redis TCP connected'); });
redis.on('ready', () => { ready = true; });
redis.on('error', (err) => console.error('[DB] Redis error:', err.message));
redis.on('close', () => { ready = false; });

redis.pingReady = () => (ready ? redis.ping() : Promise.reject(new Error('not connected')));

module.exports = redis;
