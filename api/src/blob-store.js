// Encrypted attachment storage. When the DB is Redis (production/Vercel),
// blobs live in Redis so they survive instance recycling; locally they stay on
// disk. Either way access goes through authenticated routes, never static files.
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const db = require('./db');

const useKv = db.kind === 'redis' || process.env.BLOB_STORE === 'kv';
const BLOB_DIR = process.env.BLOB_DIR
  ? path.resolve(process.env.BLOB_DIR)
  : path.resolve(__dirname, '../../uploads');

const KV_PREFIX = 'file:';

function safeName(key) {
  return path.basename(String(key));
}

function diskPath(key) {
  return path.join(BLOB_DIR, safeName(key));
}

async function put(buffer, originalName) {
  const ext = path.extname(originalName || '').toLowerCase();
  if (useKv) {
    const key = `${KV_PREFIX}${uuidv4()}`;
    await db.set(key, buffer.toString('base64'));
    return key;
  }
  fs.mkdirSync(BLOB_DIR, { recursive: true });
  const key = `${uuidv4()}${ext}`;
  fs.writeFileSync(diskPath(key), buffer);
  return key;
}

async function read(key) {
  if (!key) return null;
  if (key.startsWith(KV_PREFIX)) {
    const encoded = await db.get(key);
    return encoded ? Buffer.from(encoded, 'base64') : null;
  }
  const file = diskPath(key);
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file);
}

async function remove(key) {
  if (!key) return;
  if (key.startsWith(KV_PREFIX)) {
    await db.del(key);
    return;
  }
  const file = diskPath(key);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

module.exports = { put, read, remove, useKv };
