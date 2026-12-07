const express = require('express');
const cors = require('cors');
const { randomUUID } = require('crypto');

const app = express();
app.disable('x-powered-by');

const DEFAULT_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://[::1]:5173',
  'http://localhost:4173',
  'http://localhost:3002',
  'http://localhost',
  'https://localhost',
  'capacitor://localhost',
  'https://time-recorder-app.vercel.app'
];
if (process.env.VERCEL_URL) DEFAULT_ORIGINS.push(`https://${process.env.VERCEL_URL}`);
const ALLOWED_ORIGINS = (process.env.CORS_ORIGINS || DEFAULT_ORIGINS.join(','))
  .split(',').map(s => s.trim()).filter(Boolean);

app.use(cors({
  origin(origin, cb) {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
    return cb(null, false);
  },
  credentials: true
}));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
});

app.use((req, res, next) => {
  req.id = randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
});

// Robust body parser for Vercel serverless environment
// Vercel's Node runtime may pre-consume the stream, so we handle both cases
app.use((req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next();
  }
  // If Vercel already parsed body into a plain object, skip
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body) && Object.keys(req.body).length > 0) {
    return next();
  }
  // Otherwise parse with express
  express.json({ limit: '2mb' })(req, res, (err) => {
    if (err) {
      if (err.type === 'entity.too.large' || err.type === 'entity.parse.failed') return next(err);
      // Stream already consumed — body might be empty or pre-parsed as {}
      req.body = req.body || {};
      return next();
    }
    next();
  });
});

// Log request metadata only — never log bodies (they can contain credentials or plaintext)
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] [${req.id}] ${req.method} ${req.path}`);
  next();
});

app.use('/api/auth', require('./middleware/rate-limit'), require('./routes/auth'));
app.use('/api/assets', require('./routes/assets'));
app.use('/api/messages', require('./routes/messages'));
app.use('/api/relatives', require('./routes/relatives'));
app.use('/api/ai', require('./routes/ai'));
app.use('/api/heartbeat', require('./routes/heartbeat'));

app.get('/api/health', async (req, res) => {
  const db = require('./db');
  let reachable = true;
  try {
    await db.pingReady();
  } catch {
    reachable = false;
  }
  res.json({ ok: true, storage: db.kind, reachable, time: new Date().toISOString() });
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: '接口不存在', code: 'NOT_FOUND', requestId: req.id });
});

// Global error handler — always return JSON, never HTML.
// 5xx details stay in server logs; clients only get a stable code + request id.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const isFileTooLarge = err.code === 'LIMIT_FILE_SIZE';
  const isBodyTooLarge = err.type === 'entity.too.large';
  const isInvalidJson = err.type === 'entity.parse.failed';
  const status = err.status || err.statusCode || (isFileTooLarge || isBodyTooLarge ? 413 : 500);
  const clientStatus = status >= 500 ? 500 : status;
  const message = clientStatus >= 500 ? '服务器内部错误'
    : isFileTooLarge ? '文件超出大小限制'
    : isBodyTooLarge ? '提交内容过大，请缩短后重试'
    : isInvalidJson ? '请求体不是有效的 JSON'
    : (err.message || '请求无效');
  const code = clientStatus >= 500 ? 'INTERNAL_ERROR'
    : clientStatus === 413 ? 'PAYLOAD_TOO_LARGE'
    : isInvalidJson ? 'INVALID_JSON'
    : 'BAD_REQUEST';
  if (clientStatus >= 500) console.error(`[Error][${req.id}]`, err.message, err.stack);
  res.status(clientStatus).json({ error: message, code, requestId: req.id });
});

module.exports = app;
