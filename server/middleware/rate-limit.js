const db = require('../db');

const WINDOW_SECONDS = 15 * 60;
const MAX_ATTEMPTS = 20;

function clientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return String(raw || '').split(',')[0].trim() || req.ip || 'unknown';
}

module.exports = async function authRateLimit(req, res, next) {
  if (req.method !== 'POST') return next();

  const account = String(req.body?.email || req.body?.account || '').toLowerCase().trim();
  const key = `rl:auth:${clientIp(req)}:${account}`;

  try {
    const count = await db.incr(key);
    if (count === 1) await db.expire(key, WINDOW_SECONDS);
    if (count > MAX_ATTEMPTS) {
      const ttl = await db.ttl(key);
      const retryAfter = ttl > 0 ? ttl : WINDOW_SECONDS;
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({ error: `尝试过于频繁，请在 ${Math.ceil(retryAfter / 60)} 分钟后重试` });
    }
    next();
  } catch (e) {
    next();
  }
};
