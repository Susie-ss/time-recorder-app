const express = require('express');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const { auth } = require('../middleware/auth');
const { fileFilter, MAX_FILE_SIZE } = require('../upload-policy');
const quota = require('../quota');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_SIZE }, fileFilter });

const MESSAGE_TYPES = new Set(['text', 'audio', 'video']);
const SEND_TYPES = new Set(['death_immediate', 'fixed_date', 'death_delay']);

function publicMessage(msg) {
  const { file_data, ...rest } = msg;
  return rest;
}

function messageFieldError(body, partial = false) {
  if (!partial || body.type !== undefined) {
    if (!MESSAGE_TYPES.has(body.type)) return '留声类型无效';
  }
  if (!partial || body.title !== undefined) {
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 1000) return '留声标题过长';
  }
  if (!partial || body.content !== undefined) {
    if (typeof body.content !== 'string' || !body.content || body.content.length > 2100000) return '留声内容过长';
  }
  if (!partial || body.recipient !== undefined) {
    if (typeof body.recipient !== 'string' || !body.recipient.trim() || body.recipient.trim().length > 700) return '收件人称呼过长';
  }
  if (!partial || body.send_type !== undefined) {
    if (!SEND_TYPES.has(body.send_type)) return '分发时机无效';
  }
  if (body.contact != null && (typeof body.contact !== 'string' || body.contact.length > 500)) return '联系方式过长';
  if (body.send_time != null && (typeof body.send_time !== 'string' || body.send_time.length > 500)) return '发送时间无效';
  if (body.file_type != null && (typeof body.file_type !== 'string' || body.file_type.length > 100)) return '文件类型无效';
  return null;
}

router.get('/', auth, async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
    const key = `msgs:${req.user.id}`;
    const total = await db.zcard(key);
    if (!total) return res.json({ messages: [], total: 0, hasMore: false });

    const ids = await db.zrevrange(key, offset, offset + limit - 1);
    if (!ids || ids.length === 0) return res.json({ messages: [], total, hasMore: false });

    const raws = await db.mget(...ids.map(id => `msg:${id}`));
    const messages = raws.filter(r => r).map(r => {
      const msg = typeof r === 'string' ? JSON.parse(r) : r;
      const { file_data, ...rest } = msg;
      return rest;
    });
    res.json({ messages, total, hasMore: offset + messages.length < total });
  } catch (e) { next(e); }
});

router.get('/:id/file', auth, async (req, res, next) => {
  try {
    const raw = await db.get(`msg:${req.params.id}`);
    if (!raw) return res.status(404).json({ error: '留声舱不存在' });
    const msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (msg.user_id !== req.user.id) return res.status(404).json({ error: '留声舱不存在' });
    if (!msg.file_data) return res.status(404).json({ error: '该留声舱没有附件' });
    res.json({ id: msg.id, file_name: msg.file_name, file_type: msg.file_type, file_size: msg.file_size, file_data: msg.file_data });
  } catch (e) { next(e); }
});

router.post('/', auth, upload.single('file'), async (req, res, next) => {
  try {
    const error = messageFieldError(req.body);
    if (error) return res.status(400).json({ error });
    const { type, content, send_type } = req.body;
    const title = req.body.title.trim();
    const recipient = req.body.recipient.trim();
    const contact = req.body.contact ? req.body.contact.trim() : null;
    const send_time = req.body.send_time || null;
    const id = uuidv4();
    const msg = {
      id, user_id: req.user.id, type, title, content,
      recipient, contact, send_type, send_time,
      file_url: null, file_name: null,
      created_at: new Date().toISOString()
    };

    // Save uploaded file info if present (audio/video)
    if (req.file) {
      await quota.assertQuota(req.user.id, req.file.size);
      msg.file_name = req.file.originalname;
      msg.file_size = req.file.size;
      msg.file_type = req.body.file_type || req.file.mimetype;
      msg.file_data = req.file.buffer.toString('base64');
    }

    await db.set(`msg:${id}`, JSON.stringify(msg));
    await db.zadd(`msgs:${req.user.id}`, Date.now(), id);
    if (req.file) await quota.charge(req.user.id, req.file.size);

    res.status(201).json(publicMessage(msg));
  } catch (e) { next(e); }
});

router.patch('/:id', auth, upload.single('file'), async (req, res, next) => {
  try {
    const raw = await db.get(`msg:${req.params.id}`);
    if (!raw) return res.status(404).json({ error: '留声舱不存在' });
    const msg = JSON.parse(raw);
    if (msg.user_id !== req.user.id) return res.status(404).json({ error: '留声舱不存在' });

    const error = messageFieldError(req.body, true);
    if (error) return res.status(400).json({ error });
    ['title', 'content', 'recipient', 'contact', 'send_type', 'send_time'].forEach(k => {
      if (req.body[k] !== undefined) {
        if (k === 'title' || k === 'recipient') msg[k] = req.body[k].trim();
        else if (k === 'contact') msg[k] = req.body[k] ? req.body[k].trim() : null;
        else if (k === 'send_time') msg[k] = req.body[k] || null;
        else msg[k] = req.body[k];
      }
    });
    const fileDelta = req.file ? req.file.size - (msg.file_size || 0) : 0;
    if (fileDelta > 0) await quota.assertQuota(req.user.id, fileDelta);
    if (req.file) {
      msg.file_name = req.file.originalname;
      msg.file_size = req.file.size;
      msg.file_type = req.body.file_type || req.file.mimetype;
      msg.file_data = req.file.buffer.toString('base64');
    }

    await db.set(`msg:${req.params.id}`, JSON.stringify(msg));
    await quota.charge(req.user.id, fileDelta);
    res.json(publicMessage(msg));
  } catch (e) { next(e); }
});

router.delete('/:id', auth, async (req, res, next) => {
  try {
    const raw = await db.get(`msg:${req.params.id}`);
    if (!raw) return res.status(404).json({ error: '留声舱不存在' });
    const msg = JSON.parse(raw);
    if (msg.user_id !== req.user.id) return res.status(404).json({ error: '留声舱不存在' });

    await db.del(`msg:${req.params.id}`);
    await db.zrem(`msgs:${req.user.id}`, req.params.id);
    await quota.charge(req.user.id, -(msg.file_size || 0));
    res.json({ success: true });
  } catch (e) { next(e); }
});

module.exports = router;
