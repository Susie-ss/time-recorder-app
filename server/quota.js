const db = require('./db');

// Soft per-account cap on encrypted attachments so one account cannot fill
// the shared Redis/blob store. Counters may drift slightly upward for legacy
// records without file_size, which fails safe (quota hit earlier, never late).
const MAX_USER_STORAGE = 200 * 1024 * 1024;

async function getUsage(uid) {
  const raw = await db.get(`usage:${uid}`);
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

async function charge(uid, delta) {
  if (!delta) return;
  const next = Math.max(0, (await getUsage(uid)) + delta);
  await db.set(`usage:${uid}`, String(next));
}

async function assertQuota(uid, incoming) {
  if (!incoming) return;
  const usage = await getUsage(uid);
  if (usage + incoming > MAX_USER_STORAGE) {
    const err = new Error('附件空间已满：每个账号共 200MB，请先删除一些留声、资产或素材再试');
    err.status = 413;
    throw err;
  }
}

module.exports = { MAX_USER_STORAGE, getUsage, charge, assertQuota };
