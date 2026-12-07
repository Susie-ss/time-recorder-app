// Demo accounts are ephemeral. Expired ones must be removed even when nobody
// logs in again, so the server runs this sweep periodically and the auth
// middleware also triggers it lazily for an expired demo token.
const path = require('path');
const db = require('./db');
const blobs = require('./blob-store');

const LEGACY_DEMO_EMAIL = 'demo@timerecorder.com';
const DEMO_USERS_KEY = 'demo:users';
const DEMO_TTL_MS = 2 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 15 * 60 * 1000;
const SWEEP_THROTTLE_KEY = 'maintenance:demo-prune';

function blobKeyOf(asset) {
  if (asset.file_key) return asset.file_key;
  if (asset.file_url) return path.basename(asset.file_url);
  return null;
}

async function clearIndexedRecords(prefix, zkey) {
  const ids = await db.zrange(zkey, 0, -1);
  if (ids && ids.length > 0) {
    await db.del(...ids.map((id) => `${prefix}${id}`));
  }
  await db.del(zkey);
}

async function clearAssetData(userId) {
  const ids = await db.zrange(`assets:${userId}`, 0, -1);
  if (!ids || ids.length === 0) {
    await db.del(`assets:${userId}`);
    return;
  }
  const raws = await db.mget(...ids.map((id) => `asset:${id}`));
  for (const raw of raws) {
    if (!raw) continue;
    try {
      await blobs.remove(blobKeyOf(JSON.parse(raw)));
    } catch {
      // a broken record should not block the rest of the cleanup
    }
  }
  await db.del(...ids.map((id) => `asset:${id}`));
  await db.del(`assets:${userId}`);
}

async function clearDemoData(userId) {
  const relativeIds = await db.zrange(`relatives:${userId}`, 0, -1);
  for (const relativeId of relativeIds || []) {
    const raw = await db.get(`relative:${relativeId}`);
    if (raw) {
      try {
        const rel = JSON.parse(raw);
        for (const material of rel.materials || []) {
          await blobs.remove(material.key);
        }
      } catch {
        // a broken record should not block the rest of the cleanup
      }
    }
    const chatIds = await db.zrange(`chats:${relativeId}`, 0, -1);
    if (chatIds && chatIds.length > 0) {
      await db.del(...chatIds.map((id) => `chat:${id}`));
    }
    await db.del(`chats:${relativeId}`, `relative:${relativeId}`);
  }
  await db.del(`relatives:${userId}`);
  await clearAssetData(userId);
  await clearIndexedRecords('msg:', `msgs:${userId}`);
  await clearIndexedRecords('hb:', `hbs:${userId}`);
}

async function removeDemoUser(id, email) {
  await clearDemoData(id);
  if (email) await db.del(`user:email:${email}`);
  await db.del(`user:${id}`);
  await db.srem(DEMO_USERS_KEY, id);
}

async function pruneExpiredDemoUsers() {
  const legacyId = await db.get(`user:email:${LEGACY_DEMO_EMAIL}`);
  if (legacyId) {
    const raw = await db.get(`user:${legacyId}`);
    const legacyEmail = raw ? JSON.parse(raw).email : LEGACY_DEMO_EMAIL;
    await removeDemoUser(legacyId, legacyEmail);
  }

  const ids = (await db.smembers(DEMO_USERS_KEY)) || [];
  const cutoff = Date.now() - DEMO_TTL_MS;
  // Cap per sweep so a large backlog cannot turn one login into hundreds of
  // sequential round-trips; the rest is handled by the next sweep.
  for (const id of ids.slice(0, 100)) {
    const raw = await db.get(`user:${id}`);
    const user = raw ? JSON.parse(raw) : null;
    if (!user || !user.is_demo || Date.parse(user.created_at) < cutoff) {
      await removeDemoUser(id, user?.email);
    }
  }
}

function isExpiredDemo(user) {
  return !!user && user.is_demo && Date.parse(user.created_at) < Date.now() - DEMO_TTL_MS;
}

// Cheap guard so request-triggered pruning does not scan on every call.
async function maybePruneDemoUsers() {
  const last = Number(await db.get(SWEEP_THROTTLE_KEY)) || 0;
  if (Date.now() - last < SWEEP_INTERVAL_MS) return;
  await db.set(SWEEP_THROTTLE_KEY, String(Date.now()));
  await pruneExpiredDemoUsers();
}

function startMaintenance() {
  pruneExpiredDemoUsers().catch((err) => console.error('[maintenance] prune failed:', err.message));
  const timer = setInterval(() => {
    pruneExpiredDemoUsers().catch((err) => console.error('[maintenance] prune failed:', err.message));
  }, SWEEP_INTERVAL_MS);
  timer.unref?.();
  return timer;
}

module.exports = {
  DEMO_TTL_MS,
  DEMO_USERS_KEY,
  LEGACY_DEMO_EMAIL,
  clearDemoData,
  removeDemoUser,
  pruneExpiredDemoUsers,
  maybePruneDemoUsers,
  isExpiredDemo,
  startMaintenance
};
