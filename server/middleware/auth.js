const jwt = require('jsonwebtoken');
const db = require('../db');
const { LEGACY_DEMO_EMAIL, isExpiredDemo, maybePruneDemoUsers } = require('../maintenance');

const isProduction = process.env.NODE_ENV === 'production' || !!process.env.VERCEL;
const JWT_SECRET = process.env.JWT_SECRET || (isProduction ? null : 'dev-only-insecure-secret');

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET environment variable is required in production');
}
if (!process.env.JWT_SECRET && !isProduction) {
  console.warn('[auth] JWT_SECRET 未设置，使用仅限本地开发的内置密钥');
}

function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

async function auth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: '未登录' });
  }
  try {
    const token = header.slice(7);
    const payload = jwt.verify(token, JWT_SECRET);

    // Every user record carries a token_version; bumping it revokes all
    // previously issued tokens (logout, future password changes).
    const raw = await db.get(`user:${payload.id}`);
    const user = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : null;
    if (!user || (user.token_version || 0) !== (payload.tv || 0)) {
      return res.status(401).json({ error: '会话已失效，请重新登录' });
    }
    if (payload.demo || payload.email === LEGACY_DEMO_EMAIL) {
      if (!user.is_demo) {
        return res.status(401).json({ error: '演示会话已结束，请重新进入' });
      }
      if (isExpiredDemo(user)) {
        maybePruneDemoUsers().catch(() => {});
        return res.status(401).json({ error: '演示会话已结束，请重新进入' });
      }
    }
    // Throttled sweep so expired demo data is also removed on serverless
    // deployments where a background interval is not guaranteed to run.
    // Fire-and-forget: pruning must never delay the actual request.
    maybePruneDemoUsers().catch(() => {});
    req.user = payload;
    next();
  } catch {
    return res.status(401).json({ error: 'Token 已过期，请重新登录' });
  }
}

module.exports = { signToken, auth };
