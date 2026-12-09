const express = require('express');
const multer = require('multer');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const blobs = require('../blob-store');
const { auth } = require('../middleware/auth');
const { fileFilter, MAX_FILE_SIZE } = require('../upload-policy');
const quota = require('../quota');
const { TTS_VOICES } = require('../ttsVoices');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_SIZE }, fileFilter });

const MATERIAL_KINDS = new Set(['photo', 'audio', 'video']);
const MATERIALS_LIMIT = 30;
const CHAT_PROVIDERS = new Set(['local', 'free', 'custom']);
const PHOTO_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.heic', '.bmp']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg']);
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.m4v', '.webm']);

function kindOf(fileType, fileName) {
  const type = String(fileType || '').toLowerCase();
  if (type.startsWith('image/')) return 'photo';
  if (type.startsWith('audio/')) return 'audio';
  if (type.startsWith('video/')) return 'video';
  const ext = path.extname(String(fileName || '')).toLowerCase();
  if (PHOTO_EXTS.has(ext)) return 'photo';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (VIDEO_EXTS.has(ext)) return 'video';
  return null;
}

function materialFileUrl(relativeId, materialId) {
  return `/api/relatives/${relativeId}/materials/${materialId}/file`;
}

function publicMaterial(relativeId, material) {
  const { key, ...rest } = material;
  return { ...rest, file_url: materialFileUrl(relativeId, material.id) };
}

function publicRelative(rel) {
  const { materials, ...rest } = rel;
  return {
    ...rest,
    materials: (Array.isArray(materials) ? materials : []).map((material) => publicMaterial(rel.id, material))
  };
}

async function loadOwnedRelative(req) {
  const raw = await db.get(`relative:${req.params.id}`);
  if (!raw) return null;
  const rel = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (rel.user_id !== req.user.id) return null;
  return rel;
}

function relativeFieldError(body, partial = false) {
  if (!partial || body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 600) return '亲人称呼过长';
  }
  if (!partial || body.relation !== undefined) {
    if (typeof body.relation !== 'string' || !body.relation.trim() || body.relation.trim().length > 600) return '关系描述过长';
  }
  if (!partial || body.personality !== undefined) {
    if (typeof body.personality !== 'string' || !body.personality.trim() || body.personality.trim().length > 30000) return '性格描述过长';
  }
  for (const key of ['memories', 'trained_assets']) {
    if (body[key] !== undefined) {
      if (!Array.isArray(body[key]) || body[key].length > 50) return '记忆或参考内容格式无效';
      if (JSON.stringify(body[key]).length > 700000) return '记忆或参考内容过长';
    }
  }
  return null;
}

function chatFieldError(body, isVoice) {
  if (!isVoice) {
    if (typeof body.message !== 'string' || !body.message.trim()) return '消息不能为空';
    if (body.message.trim().length > 50000) return '消息内容过长';
  }
  if (typeof body.reply !== 'string' || !body.reply.trim()) return '回复内容不能为空';
  if (body.reply.length > 20000) return '回复内容过长';
  if (body.file_type != null && (typeof body.file_type !== 'string' || body.file_type.length > 100)) return '文件类型无效';
  return null;
}

router.get('/', auth, async (req, res, next) => {
  try {
    const ids = await db.zrange(`relatives:${req.user.id}`, 0, -1);
    if (!ids || ids.length === 0) return res.json({ relatives: [] });

    const keys = ids.reverse().map(id => `relative:${id}`);
    const raws = await db.mget(...keys);
    const relatives = raws.filter(r => r).map(r => publicRelative(typeof r === 'string' ? JSON.parse(r) : r));
    res.json({ relatives });
  } catch (e) { next(e); }
});

router.post('/', auth, async (req, res, next) => {
  try {
    const error = relativeFieldError(req.body);
    if (error) return res.status(400).json({ error });
    const name = req.body.name.trim();
    const relation = req.body.relation.trim();
    const personality = req.body.personality.trim();
    const memories = req.body.memories || [];
    const trained_assets = req.body.trained_assets || [];

    const id = uuidv4();
    const rel = {
      id, user_id: req.user.id, name, relation, personality,
      memories, trained_assets,
      materials: [],
      avatar: null,
      created_at: new Date().toISOString()
    };

    await db.set(`relative:${id}`, JSON.stringify(rel));
    await db.zadd(`relatives:${req.user.id}`, Date.now(), id);

    res.status(201).json(publicRelative(rel));
  } catch (e) { next(e); }
});

router.patch('/:id', auth, async (req, res, next) => {
  try {
    const raw = await db.get(`relative:${req.params.id}`);
    if (!raw) return res.status(404).json({ error: '亲人记录不存在' });
    const rel = JSON.parse(raw);
    if (rel.user_id !== req.user.id) return res.status(404).json({ error: '亲人记录不存在' });

    const error = relativeFieldError(req.body, true);
    if (error) return res.status(400).json({ error });
    ['name', 'relation', 'personality', 'memories', 'trained_assets'].forEach(k => {
      if (req.body[k] !== undefined) rel[k] = ['name', 'relation', 'personality'].includes(k) ? req.body[k].trim() : req.body[k];
    });
    if (req.body.chat_provider !== undefined) {
      if (req.body.chat_provider === null || req.body.chat_provider === '') {
        rel.chat_provider = null;
      } else if (CHAT_PROVIDERS.has(req.body.chat_provider)) {
        rel.chat_provider = req.body.chat_provider;
      } else {
        return res.status(400).json({ error: '模型偏好无效' });
      }
    }
    if (req.body.tts_voice !== undefined) {
      if (req.body.tts_voice === null || req.body.tts_voice === '') {
        rel.tts_voice = null;
      } else if (TTS_VOICES.has(req.body.tts_voice)) {
        rel.tts_voice = req.body.tts_voice;
      } else {
        return res.status(400).json({ error: '朗读音色无效' });
      }
    }

    await db.set(`relative:${req.params.id}`, JSON.stringify(rel));
    res.json(publicRelative(rel));
  } catch (e) { next(e); }
});

router.post('/:id/materials', auth, upload.single('file'), async (req, res, next) => {
  try {
    const rel = await loadOwnedRelative(req);
    if (!rel) return res.status(404).json({ error: '亲人记录不存在' });
    if (!req.file) return res.status(400).json({ error: '请选择要上传的文件' });

    const kind = req.body.kind;
    const originalType = req.body.file_type || req.file.mimetype;
    if (!MATERIAL_KINDS.has(kind) || kindOf(originalType, req.file.originalname) !== kind) {
      return res.status(400).json({ error: '只支持照片、音频或视频素材' });
    }
    if (!Array.isArray(rel.materials)) rel.materials = [];
    if (rel.materials.length >= MATERIALS_LIMIT) {
      return res.status(400).json({ error: `每位最多保存 ${MATERIALS_LIMIT} 份素材` });
    }
    await quota.assertQuota(req.user.id, req.file.size);

    const key = await blobs.put(req.file.buffer, req.file.originalname);
    const material = {
      id: uuidv4(), kind,
      file_name: req.file.originalname,
      file_type: originalType,
      file_size: req.file.size,
      key,
      created_at: new Date().toISOString()
    };
    rel.materials.push(material);
    await db.set(`relative:${rel.id}`, JSON.stringify(rel));
    await quota.charge(req.user.id, req.file.size);
    res.status(201).json(publicMaterial(rel.id, material));
  } catch (e) { next(e); }
});

// Copy an attachment that already exists (a 留声 message or an asset) into the
// relative's material list. The bytes are already client-encrypted.
router.post('/:id/materials/import', auth, async (req, res, next) => {
  try {
    const rel = await loadOwnedRelative(req);
    if (!rel) return res.status(404).json({ error: '亲人记录不存在' });

    const { source, sourceId } = req.body;
    if (!sourceId || typeof sourceId !== 'string') return res.status(400).json({ error: '来源无效' });

    let buffer = null;
    let fileName = '';
    let fileType = '';
    if (source === 'message') {
      const raw = await db.get(`msg:${sourceId}`);
      const msg = raw ? JSON.parse(raw) : null;
      if (!msg || msg.user_id !== req.user.id || !msg.file_data) {
        return res.status(404).json({ error: '找不到这条留声的附件' });
      }
      buffer = Buffer.from(msg.file_data, 'base64');
      fileName = msg.file_name || '留声附件';
      fileType = msg.file_type || '';
    } else if (source === 'asset') {
      const raw = await db.get(`asset:${sourceId}`);
      const asset = raw ? JSON.parse(raw) : null;
      if (!asset || asset.user_id !== req.user.id) {
        return res.status(404).json({ error: '找不到这项资产' });
      }
      const key = asset.file_key || (asset.file_url ? path.basename(asset.file_url) : null);
      buffer = key ? await blobs.read(key) : null;
      if (!buffer) return res.status(404).json({ error: '该资产没有附件' });
      fileName = asset.file_name || '资产附件';
      fileType = '';
    } else {
      return res.status(400).json({ error: '来源无效' });
    }

    const kind = kindOf(fileType, fileName);
    if (!kind) return res.status(400).json({ error: '只能引用照片、音频或视频' });
    if (!Array.isArray(rel.materials)) rel.materials = [];
    if (rel.materials.length >= MATERIALS_LIMIT) {
      return res.status(400).json({ error: `每位最多保存 ${MATERIALS_LIMIT} 份素材` });
    }
    await quota.assertQuota(req.user.id, buffer.length);

    const key = await blobs.put(buffer, fileName);
    const material = {
      id: uuidv4(), kind,
      file_name: fileName,
      file_type: fileType || null,
      file_size: buffer.length,
      key,
      created_at: new Date().toISOString()
    };
    rel.materials.push(material);
    await db.set(`relative:${rel.id}`, JSON.stringify(rel));
    await quota.charge(req.user.id, buffer.length);
    res.status(201).json(publicMaterial(rel.id, material));
  } catch (e) { next(e); }
});

router.get('/:id/materials/:mid/file', auth, async (req, res, next) => {
  try {
    const rel = await loadOwnedRelative(req);
    if (!rel) return res.status(404).json({ error: '亲人记录不存在' });
    const material = (rel.materials || []).find((item) => item.id === req.params.mid);
    if (!material) return res.status(404).json({ error: '素材不存在' });

    const buffer = await blobs.read(material.key);
    if (!buffer) return res.status(404).json({ error: '素材不存在' });

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(buffer);
  } catch (e) { next(e); }
});

router.delete('/:id/materials/:mid', auth, async (req, res, next) => {
  try {
    const rel = await loadOwnedRelative(req);
    if (!rel) return res.status(404).json({ error: '亲人记录不存在' });
    const materials = Array.isArray(rel.materials) ? rel.materials : [];
    const material = materials.find((item) => item.id === req.params.mid);
    if (!material) return res.status(404).json({ error: '素材不存在' });

    rel.materials = materials.filter((item) => item.id !== req.params.mid);
    await db.set(`relative:${rel.id}`, JSON.stringify(rel));
    await blobs.remove(material.key);
    await quota.charge(req.user.id, -(material.file_size || 0));
    res.json({ success: true });
  } catch (e) { next(e); }
});

router.delete('/:id', auth, async (req, res, next) => {
  try {
    const raw = await db.get(`relative:${req.params.id}`);
    if (!raw) return res.status(404).json({ error: '亲人记录不存在' });
    const rel = JSON.parse(raw);
    if (rel.user_id !== req.user.id) return res.status(404).json({ error: '亲人记录不存在' });

    await db.del(`relative:${req.params.id}`);
    await db.zrem(`relatives:${req.user.id}`, req.params.id);

    for (const material of rel.materials || []) {
      await blobs.remove(material.key);
    }

    let freedBytes = (rel.materials || []).reduce((sum, item) => sum + (item.file_size || 0), 0);

    // Clean up chat messages
    const chatIds = await db.zrange(`chats:${req.params.id}`, 0, -1);
    if (chatIds && chatIds.length > 0) {
      const chatKeys = chatIds.map(cid => `chat:${cid}`);
      const chatRaws = await db.mget(...chatKeys);
      freedBytes += chatRaws.filter(Boolean).reduce((sum, raw) => {
        const chat = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return sum + (chat?.file_size || 0);
      }, 0);
      await db.del(...chatKeys);
      await db.del(`chats:${req.params.id}`);
    }
    await quota.charge(req.user.id, -freedBytes);

    res.json({ success: true });
  } catch (e) { next(e); }
});

router.get('/:id/chat', auth, async (req, res, next) => {
  try {
    const raw = await db.get(`relative:${req.params.id}`);
    if (!raw) return res.status(404).json({ error: '亲人记录不存在' });
    const rel = JSON.parse(raw);
    if (rel.user_id !== req.user.id) return res.status(404).json({ error: '亲人记录不存在' });

    const ids = await db.zrange(`chats:${req.params.id}`, 0, 99);
    if (!ids || ids.length === 0) return res.json({ messages: [] });

    const keys = ids.map(id => `chat:${id}`);
    const raws = await db.mget(...keys);
    const messages = raws.filter(r => r)
      .map(r => (typeof r === 'string' ? JSON.parse(r) : r))
      .map(({ file_data, ...rest }) => rest);
    res.json({ messages });
  } catch (e) { next(e); }
});

router.get('/:id/chat/:chatId/file', auth, async (req, res, next) => {
  try {
    const raw = await db.get(`relative:${req.params.id}`);
    if (!raw) return res.status(404).json({ error: '亲人记录不存在' });
    const rel = JSON.parse(raw);
    if (rel.user_id !== req.user.id) return res.status(404).json({ error: '亲人记录不存在' });

    const chatRaw = await db.get(`chat:${req.params.chatId}`);
    if (!chatRaw) return res.status(404).json({ error: '该消息没有语音附件' });
    const msg = JSON.parse(chatRaw);
    if (msg.relative_id !== req.params.id || !msg.file_data)
      return res.status(404).json({ error: '该消息没有语音附件' });

    res.json({ id: msg.id, file_name: msg.file_name, file_type: msg.file_type, file_size: msg.file_size, duration: msg.duration, file_data: msg.file_data });
  } catch (e) { next(e); }
});

router.post('/:id/chat', auth, upload.single('file'), async (req, res, next) => {
  try {
    const raw = await db.get(`relative:${req.params.id}`);
    if (!raw) return res.status(404).json({ error: '亲人记录不存在' });
    const rel = JSON.parse(raw);
    if (rel.user_id !== req.user.id) return res.status(404).json({ error: '亲人记录不存在' });

    const isVoice = !!req.file;
    const error = chatFieldError(req.body, isVoice);
    if (error) return res.status(400).json({ error });
    const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';
    const reply = req.body.reply.trim();

    if (isVoice) await quota.assertQuota(req.user.id, req.file.size);

    const uid = uuidv4();
    const userMsg = {
      id: uid, relative_id: req.params.id, role: 'user',
      type: isVoice ? 'voice' : 'text', content: isVoice ? '' : message,
      created_at: new Date().toISOString()
    };
    if (isVoice) {
      userMsg.file_name = req.file.originalname;
      userMsg.file_size = req.file.size;
      userMsg.file_type = req.body.file_type || req.file.mimetype;
      userMsg.duration = Math.max(0, Math.min(3600, Number(req.body.duration) || 0));
      userMsg.file_data = req.file.buffer.toString('base64');
    }
    await db.set(`chat:${uid}`, JSON.stringify(userMsg));
    await db.zadd(`chats:${req.params.id}`, Date.now(), uid);
    if (isVoice) await quota.charge(req.user.id, req.file.size);

    const aid = uuidv4();
    const aiMsg = {
      id: aid, relative_id: req.params.id, role: 'assistant',
      type: 'voice', content: reply,
      created_at: new Date().toISOString()
    };
    await db.set(`chat:${aid}`, JSON.stringify(aiMsg));
    await db.zadd(`chats:${req.params.id}`, Date.now(), aid);

    res.json({ userMsg, aiMsg });
  } catch (e) { next(e); }
});

module.exports = router;
