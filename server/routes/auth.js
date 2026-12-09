const express = require('express');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const { signToken, auth } = require('../middleware/auth');
const quota = require('../quota');
const {
  DEMO_USERS_KEY,
  pruneExpiredDemoUsers,
  removeDemoUser
} = require('../maintenance');

const router = express.Router();

const DEMO_EMAIL_DOMAIN = 'demo.timerecorder.local';
const DEMO_NAME = '演示用户';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const normEmail = (e) => (e || '').toLowerCase().trim();
const validEmail = (email) => email.length <= 254 && EMAIL_RE.test(email);
const validPassword = (password) => typeof password === 'string' && password.length >= 6 && password.length <= 128;
const validPasswordInput = (password) => typeof password === 'string' && password.length >= 1 && password.length <= 128;
const validName = (name) => typeof name === 'string' && name.trim().length > 0 && name.trim().length <= 50;
const toSafeUser = (user) => {
  const { password, ...safe } = user;
  return safe;
};

router.post('/register', async (req, res, next) => {
  try {
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const email = normEmail(req.body.email);
    const password = req.body.password;
    if (!validName(name) || !validEmail(email) || !validPassword(password)) {
      return res.status(400).json({ error: '请填写有效的姓名、邮箱和至少 6 位密码' });
    }

    const existingId = await db.get(`user:email:${email}`);
    if (existingId) return res.status(409).json({ error: '该邮箱已注册' });

    const id = uuidv4();
    const hash = bcrypt.hashSync(password, 10);
    const user = {
      id, name, email, password: hash,
      avatar: null, heartbeat_interval: 30, last_heartbeat: null,
      token_version: 0, created_at: new Date().toISOString()
    };

    await db.set(`user:${id}`, JSON.stringify(user));
    await db.set(`user:email:${email}`, id);
    res.json({ token: signToken({ id, email, tv: 0 }), user: toSafeUser(user) });
  } catch (e) { next(e); }
});

router.post('/login', async (req, res, next) => {
  try {
    const email = normEmail(req.body.email);
    const password = req.body.password;
    if (!validEmail(email) || !validPasswordInput(password)) {
      return res.status(401).json({ error: '邮箱或密码错误' });
    }

    const uid = await db.get(`user:email:${email}`);
    if (!uid) return res.status(401).json({ error: '邮箱或密码错误' });

    const raw = await db.get(`user:${uid}`);
    if (!raw) return res.status(401).json({ error: '邮箱或密码错误' });

    const user = JSON.parse(raw);
    if (!bcrypt.compareSync(password, user.password)) {
      return res.status(401).json({ error: '邮箱或密码错误' });
    }

    res.json({ token: signToken({ id: user.id, email: user.email, tv: user.token_version || 0 }), user: toSafeUser(user) });
  } catch (e) { next(e); }
});

router.get('/me', auth, async (req, res, next) => {
  try {
    const raw = await db.get(`user:${req.user.id}`);
    if (!raw) return res.status(404).json({ error: '用户不存在' });
    res.json(toSafeUser(JSON.parse(raw)));
  } catch (e) { next(e); }
});

router.patch('/profile', auth, async (req, res, next) => {
  try {
    const raw = await db.get(`user:${req.user.id}`);
    if (!raw) return res.status(404).json({ error: '用户不存在' });
    const user = JSON.parse(raw);

    if (req.body.name !== undefined) {
      if (!validName(req.body.name)) return res.status(400).json({ error: '昵称需在 1-50 个字以内' });
      user.name = req.body.name.trim();
    }
    if (req.body.avatar !== undefined) {
      const avatar = req.body.avatar;
      if (avatar !== null && (typeof avatar !== 'string' || avatar.length > 400000)) {
        return res.status(400).json({ error: '头像数据无效' });
      }
      user.avatar = avatar;
    }
    if (req.body.heartbeat_interval !== undefined) {
      const interval = Number(req.body.heartbeat_interval);
      if (!Number.isFinite(interval) || interval < 1 || interval > 365) {
        return res.status(400).json({ error: '报平安周期需在 1-365 天之间' });
      }
      user.heartbeat_interval = Math.round(interval);
    }
    if (req.body.password_hint !== undefined) {
      const hint = req.body.password_hint;
      if (hint !== null && (typeof hint !== 'string' || hint.length > 60)) {
        return res.status(400).json({ error: '密码提示最多 60 个字' });
      }
      user.password_hint = hint ? hint.trim() : null;
    }

    await db.set(`user:${req.user.id}`, JSON.stringify(user));
    res.json(toSafeUser(user));
  } catch (e) { next(e); }
});

// 附件空间用量，给「我的」页显示进度条。
router.get('/storage', auth, async (req, res, next) => {
  try {
    res.json({ used: await quota.getUsage(req.user.id), max: quota.MAX_USER_STORAGE });
  } catch (e) { next(e); }
});

// 忘记密码时给本人看的提示。只返回用户自己填的文字；邮箱不存在时同样
// 返回 null，不区分「没设置」和「没注册」以外的信息。
router.post('/hint', async (req, res, next) => {
  try {
    const email = normEmail(req.body.email);
    if (!validEmail(email)) return res.status(400).json({ error: '请输入注册时的邮箱' });
    const uid = await db.get(`user:email:${email}`);
    const raw = uid ? await db.get(`user:${uid}`) : null;
    const user = raw ? JSON.parse(raw) : null;
    res.json({ hint: user?.password_hint || null });
  } catch (e) { next(e); }
});

// Revokes the current session family: bumping token_version invalidates every
// token signed before it, including ones on other devices.
router.post('/logout', auth, async (req, res, next) => {
  try {
    const raw = await db.get(`user:${req.user.id}`);
    const user = raw ? JSON.parse(raw) : null;
    if (!user) return res.status(404).json({ error: '用户不存在' });
    user.token_version = (user.token_version || 0) + 1;
    await db.set(`user:${user.id}`, JSON.stringify(user));
    res.json({ success: true });
  } catch (e) { next(e); }
});

// Each demo login creates an isolated ephemeral account so concurrent visitors
// never share data. Logging out deletes the account and its data immediately.
router.post('/demo/login', async (req, res, next) => {
  try {
    const password = req.body.password;
    if (!validPassword(password)) {
      return res.status(400).json({ error: '演示会话密码无效' });
    }

    // Never block login on the sweep; it runs in the background.
    pruneExpiredDemoUsers().catch(() => {});

    const id = uuidv4();
    const email = `demo-${uuidv4()}@${DEMO_EMAIL_DOMAIN}`;
    const user = {
      id, name: DEMO_NAME, email, password: bcrypt.hashSync(password, 10),
      avatar: null, heartbeat_interval: 30, last_heartbeat: null,
      token_version: 0, created_at: new Date().toISOString(), is_demo: true
    };
    await db.set(`user:${id}`, JSON.stringify(user));
    await db.set(`user:email:${email}`, id);
    await db.sadd(DEMO_USERS_KEY, id);

    res.json({ token: signToken({ id, email, tv: 0, demo: true }), user: toSafeUser(user) });
  } catch (e) { next(e); }
});

router.post('/demo/logout', auth, async (req, res, next) => {
  try {
    const raw = await db.get(`user:${req.user.id}`);
    const user = raw ? JSON.parse(raw) : null;
    if (!user || !user.is_demo) {
      return res.status(403).json({ error: '仅演示账号支持此操作' });
    }
    await removeDemoUser(user.id, user.email);
    res.json({ success: true });
  } catch (e) { next(e); }
});

module.exports = router;
