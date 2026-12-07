const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-maint-test-'));
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
process.env.LOCAL_DB_FILE = path.join(tmp, 'db.json');
process.env.BLOB_DIR = path.join(tmp, 'uploads');
process.env.STORAGE = 'file';

const db = require('../server/db');
const blobs = require('../server/blob-store');
const {
  DEMO_USERS_KEY,
  DEMO_TTL_MS,
  pruneExpiredDemoUsers,
  isExpiredDemo
} = require('../server/maintenance');

test('expired demo users are pruned with their assets and blobs', async (t) => {
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const expiredId = 'demo-expired';
  const expiredEmail = 'demo-expired@demo.timerecorder.local';
  const expiredUser = {
    id: expiredId,
    name: '过期演示',
    email: expiredEmail,
    is_demo: true,
    created_at: new Date(Date.now() - DEMO_TTL_MS - 60 * 1000).toISOString()
  };
  assert.equal(isExpiredDemo(expiredUser), true);

  await db.set(`user:${expiredId}`, JSON.stringify(expiredUser));
  await db.set(`user:email:${expiredEmail}`, expiredId);
  await db.sadd(DEMO_USERS_KEY, expiredId);

  const blobKey = await blobs.put(Buffer.from('encrypted-bytes'), 'note.txt');
  const assetId = 'asset-expired';
  await db.set(`asset:${assetId}`, JSON.stringify({
    id: assetId,
    user_id: expiredId,
    file_key: blobKey,
    file_url: `/api/assets/${assetId}/file`
  }));
  await db.zadd(`assets:${expiredId}`, Date.now(), assetId);

  const freshId = 'demo-fresh';
  const freshUser = {
    id: freshId,
    name: '新演示',
    email: 'demo-fresh@demo.timerecorder.local',
    is_demo: true,
    created_at: new Date().toISOString()
  };
  await db.set(`user:${freshId}`, JSON.stringify(freshUser));
  await db.sadd(DEMO_USERS_KEY, freshId);

  await pruneExpiredDemoUsers();

  assert.equal(await db.get(`user:${expiredId}`), null);
  assert.equal(await db.get(`user:email:${expiredEmail}`), null);
  assert.equal(await db.get(`asset:${assetId}`), null);
  assert.deepEqual(await db.zrange(`assets:${expiredId}`, 0, -1), []);
  assert.equal(await blobs.read(blobKey), null);
  assert.deepEqual(await db.smembers(DEMO_USERS_KEY), [freshId]);
  assert.ok(await db.get(`user:${freshId}`));
});
