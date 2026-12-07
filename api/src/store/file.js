// Local development storage: a single JSON file implementing the Redis
// command subset used by the routes. Production uses Redis (store/redis.js).
const fs = require('fs');
const path = require('path');

const DB_FILE = process.env.LOCAL_DB_FILE
  ? path.resolve(process.env.LOCAL_DB_FILE)
  : path.resolve(__dirname, '../../../data/db.json');

const emptyState = () => ({ kv: {}, zsets: {}, sets: {}, expires: {} });

function toScore(iso, fallback) {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : fallback;
}

// Convert the old lowdb array layout into the key layout used by the Redis API.
function migrateLegacy(raw) {
  if (!raw || Array.isArray(raw.users) === false) return null;
  if (raw.kv) return null;
  const state = emptyState();
  const put = (key, value) => { state.kv[key] = JSON.stringify(value); };
  const add = (zkey, score, member) => {
    (state.zsets[zkey] = state.zsets[zkey] || []).push({ member, score, seq: state.zsets[zkey]?.length || 0 });
  };

  (raw.users || []).forEach((user, i) => {
    put(`user:${user.id}`, user);
    put(`user:email:${user.email}`, user.id);
    if (user.is_demo) {
      (state.sets['demo:users'] = state.sets['demo:users'] || []).push(user.id);
    }
  });
  (raw.assets || []).forEach((asset, i) => {
    put(`asset:${asset.id}`, asset);
    add(`assets:${asset.user_id}`, toScore(asset.created_at, i), asset.id);
  });
  (raw.messages || []).forEach((msg, i) => {
    put(`msg:${msg.id}`, msg);
    add(`msgs:${msg.user_id}`, toScore(msg.created_at, i), msg.id);
  });
  (raw.relatives || []).forEach((rel, i) => {
    put(`relative:${rel.id}`, rel);
    add(`relatives:${rel.user_id}`, toScore(rel.created_at, i), rel.id);
  });
  (raw.chat_messages || []).forEach((msg, i) => {
    put(`chat:${msg.id}`, msg);
    add(`chats:${msg.relative_id}`, toScore(msg.created_at, i), msg.id);
  });
  (raw.heartbeats || []).forEach((hb, i) => {
    put(`hb:${hb.id}`, hb);
    add(`hbs:${hb.user_id}`, toScore(hb.created_at, i), hb.id);
  });
  return state;
}

function load() {
  let parsed = null;
  try {
    parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch {
    return emptyState();
  }
  const migrated = migrateLegacy(parsed);
  if (migrated) return migrated;
  return { ...emptyState(), ...parsed };
}

let state = load();
let seq = 0;

function persist() {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  const tmp = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state));
  fs.renameSync(tmp, DB_FILE);
}

function sortedSet(key) {
  return state.zsets[key] || [];
}

function sliceMembers(list, start, stop) {
  const len = list.length;
  let from = start < 0 ? len + start : start;
  let to = stop < 0 ? len + stop : stop;
  from = Math.max(0, from);
  to = Math.min(len - 1, to);
  if (to < from) return [];
  return list.slice(from, to + 1).map((entry) => entry.member);
}

function purgeExpired(key, now) {
  const expiresAt = state.expires[key];
  if (expiresAt && expiresAt <= now) {
    delete state.kv[key];
    delete state.expires[key];
    return true;
  }
  return false;
}

const store = {
  kind: 'file',

  async get(key) {
    return Object.prototype.hasOwnProperty.call(state.kv, key) ? state.kv[key] : null;
  },

  async set(key, value) {
    state.kv[key] = String(value);
    persist();
  },

  async del(...keys) {
    let removed = 0;
    for (const key of keys.flat()) {
      if (key in state.kv) { delete state.kv[key]; removed += 1; }
      if (key in state.zsets) { delete state.zsets[key]; removed += 1; }
      if (key in state.sets) { delete state.sets[key]; removed += 1; }
      if (key in state.expires) { delete state.expires[key]; removed += 1; }
    }
    persist();
    return removed;
  },

  async mget(...keys) {
    return keys.flat().map((key) =>
      Object.prototype.hasOwnProperty.call(state.kv, key) ? state.kv[key] : null
    );
  },

  async zadd(key, score, member) {
    const list = (state.zsets[key] = state.zsets[key] || []);
    const numeric = Number(score);
    const existing = list.find((entry) => entry.member === member);
    if (existing) {
      existing.score = numeric;
    } else {
      seq += 1;
      list.push({ member, score: numeric, seq });
    }
    list.sort((a, b) => a.score - b.score || a.seq - b.seq);
    persist();
  },

  async zrange(key, start, stop) {
    return sliceMembers(sortedSet(key), start, stop);
  },

  async zrevrange(key, start, stop) {
    return sliceMembers([...sortedSet(key)].reverse(), start, stop);
  },

  async zrem(key, member) {
    const list = sortedSet(key);
    const next = list.filter((entry) => entry.member !== member);
    if (next.length !== list.length) {
      state.zsets[key] = next;
      persist();
    }
  },

  async zcard(key) {
    return sortedSet(key).length;
  },

  async sadd(key, ...members) {
    const set = (state.sets[key] = state.sets[key] || []);
    for (const member of members.flat()) {
      if (!set.includes(member)) set.push(member);
    }
    persist();
  },

  async srem(key, ...members) {
    const set = state.sets[key];
    if (!set) return;
    state.sets[key] = set.filter((member) => !members.flat().includes(member));
    persist();
  },

  async smembers(key) {
    return state.sets[key] || [];
  },

  async incr(key) {
    const now = Date.now();
    purgeExpired(key, now);
    const current = parseInt(state.kv[key], 10);
    const next = Number.isFinite(current) ? current + 1 : 1;
    state.kv[key] = String(next);
    persist();
    return next;
  },

  async expire(key, seconds) {
    state.expires[key] = Date.now() + Math.max(0, Number(seconds) || 0) * 1000;
    persist();
  },

  async ttl(key) {
    if (!Object.prototype.hasOwnProperty.call(state.kv, key)) return -2;
    const expiresAt = state.expires[key];
    if (!expiresAt) return -1;
    const remaining = Math.ceil((expiresAt - Date.now()) / 1000);
    return remaining > 0 ? remaining : -2;
  },

  async pingReady() {
    return 'PONG';
  }
};

persist();
module.exports = store;
