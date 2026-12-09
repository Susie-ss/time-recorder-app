const express = require('express');
const multer = require('multer');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const blobs = require('../blob-store');
const { auth } = require('../middleware/auth');
const { fileFilter, MAX_FILE_SIZE } = require('../upload-policy');
const quota = require('../quota');

const router = express.Router();

const ASSET_TYPES = new Set(['text', 'image', 'document']);

function parseTags(raw) {
  let parsed = [];
  if (typeof raw === 'string') {
    try {
      const arr = JSON.parse(raw);
      parsed = Array.isArray(arr) ? arr : [raw];
    } catch { parsed = [raw]; }
  } else if (Array.isArray(raw)) {
    parsed = raw;
  }
  return parsed.filter((v) => typeof v === 'string').map((v) => v.trim()).filter(Boolean).slice(0, 20);
}

function assetFieldError(body, partial = false) {
  if (!partial || body.type !== undefined) {
    if (!ASSET_TYPES.has(body.type)) return '资产类型无效';
  }
  if (!partial || body.title !== undefined) {
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 1000) return '标题过长';
  }
  if (body.content != null && (typeof body.content !== 'string' || body.content.length > 2100000)) return '资产内容过长';
  const tags = parseTags(body.tags);
  if (tags.some((tag) => tag.length > 600)) return '单个标签过长';
  return null;
}

// Assets are uploaded as encrypted bytes; keep them in memory so every blob
// goes through the storage adapter instead of a public static directory.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter
});

function fileUrl(id) {
  return `/api/assets/${id}/file`;
}

function blobKeyOf(asset) {
  if (asset.file_key) return asset.file_key;
  if (asset.file_url) return path.basename(asset.file_url);
  return null;
}

router.get('/', auth, async (req, res, next) => {
  try {
    const ids = await db.zrange(`assets:${req.user.id}`, 0, -1);
    if (!ids || ids.length === 0) return res.json({ assets: [] });

    const keys = ids.reverse().map(id => `asset:${id}`);
    const raws = await db.mget(...keys);
    const assets = raws.filter(r => r).map(r => (typeof r === 'string' ? JSON.parse(r) : r));
    res.json({ assets });
  } catch (e) { next(e); }
});

router.get('/:id/file', auth, async (req, res, next) => {
  try {
    const raw = await db.get(`asset:${req.params.id}`);
    if (!raw) return res.status(404).json({ error: '资产不存在' });
    const asset = JSON.parse(raw);
    if (asset.user_id !== req.user.id) return res.status(404).json({ error: '资产不存在' });

    const buffer = await blobs.read(blobKeyOf(asset));
    if (!buffer) return res.status(404).json({ error: '该资产没有附件' });

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  } catch (e) { next(e); }
});

router.post('/', auth, upload.single('file'), async (req, res, next) => {
  try {
    const error = assetFieldError(req.body);
    if (error) return res.status(400).json({ error });
    const { type, content } = req.body;
    const title = req.body.title.trim();
    const parsedTags = parseTags(req.body.tags);

    const id = uuidv4();
    if (req.file) await quota.assertQuota(req.user.id, req.file.size);
    const file_key = req.file ? await blobs.put(req.file.buffer, req.file.originalname) : null;
    const asset = {
      id, user_id: req.user.id, type, title,
      content: content || null,
      file_key,
      file_url: file_key ? fileUrl(id) : null,
      file_name: req.file ? req.file.originalname : null,
      file_size: req.file ? req.file.size : null,
      tags: parsedTags,
      created_at: new Date().toISOString()
    };

    await db.set(`asset:${id}`, JSON.stringify(asset));
    await db.zadd(`assets:${req.user.id}`, Date.now(), id);
    if (req.file) await quota.charge(req.user.id, req.file.size);

    res.status(201).json(asset);
  } catch (e) { next(e); }
});

router.patch('/:id', auth, upload.single('file'), async (req, res, next) => {
  try {
    const raw = await db.get(`asset:${req.params.id}`);
    if (!raw) return res.status(404).json({ error: '资产不存在' });
    const asset = JSON.parse(raw);
    if (asset.user_id !== req.user.id) return res.status(404).json({ error: '资产不存在' });

    const error = assetFieldError(req.body, true);
    if (error) return res.status(400).json({ error });
    if (req.body.title !== undefined) asset.title = req.body.title.trim();
    if (req.body.content !== undefined) asset.content = req.body.content;
    if (req.body.tags !== undefined) asset.tags = parseTags(req.body.tags);

    if (req.file) {
      const previousKey = blobKeyOf(asset);
      const delta = req.file.size - (asset.file_size || 0);
      if (delta > 0) await quota.assertQuota(req.user.id, delta);
      asset.file_key = await blobs.put(req.file.buffer, req.file.originalname);
      asset.file_url = fileUrl(asset.id);
      asset.file_name = req.file.originalname;
      asset.file_size = req.file.size;
      await db.set(`asset:${asset.id}`, JSON.stringify(asset));
      if (previousKey) await blobs.remove(previousKey);
      await quota.charge(req.user.id, delta);
    } else {
      await db.set(`asset:${asset.id}`, JSON.stringify(asset));
    }

    res.json(asset);
  } catch (e) { next(e); }
});

router.delete('/:id', auth, async (req, res, next) => {
  try {
    const raw = await db.get(`asset:${req.params.id}`);
    if (!raw) return res.status(404).json({ error: '资产不存在' });
    const asset = JSON.parse(raw);
    if (asset.user_id !== req.user.id) return res.status(404).json({ error: '资产不存在' });

    await db.del(`asset:${req.params.id}`);
    await db.zrem(`assets:${req.user.id}`, req.params.id);
    await blobs.remove(blobKeyOf(asset));
    await quota.charge(req.user.id, -(asset.file_size || 0));
    res.json({ success: true });
  } catch (e) { next(e); }
});

module.exports = router;
