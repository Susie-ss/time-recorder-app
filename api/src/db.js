// Storage facade. Production (Vercel) sets REDIS_URL; local dev uses a JSON
// file so no Redis server is required. Routes only see the shared command subset.
const useRedis = !!process.env.REDIS_URL || process.env.STORAGE === 'redis';
const db = useRedis ? require('./store/redis') : require('./store/file');

console.log(`[DB] storage=${db.kind}`);

module.exports = db;
