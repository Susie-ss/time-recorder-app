const express = require('express');
const { auth } = require('../middleware/auth');
const { MsEdgeTTS, OUTPUT_FORMAT } = require('msedge-tts');

const router = express.Router();

const FREE_CHAT_URL = 'https://text.pollinations.ai/openai';
const PRIVATE_HOST_RE = /^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/i;
const ALLOW_INSECURE = process.env.NODE_ENV === 'test' && process.env.AI_ALLOW_INSECURE === '1';
const TTS_VOICES = new Set(['zh-CN-XiaoxiaoNeural', 'zh-CN-YunxiNeural', 'zh-CN-YunjianNeural', 'zh-CN-XiaoyiNeural']);

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// The API proxies user-supplied endpoints, so block link-local/private targets
// (SSRF) and require TLS outside tests.
function safeUrl(raw) {
  let url;
  try {
    url = new URL(String(raw || '').trim());
  } catch {
    throw httpError(400, '接口地址无效');
  }
  if (!ALLOW_INSECURE) {
    if (url.protocol !== 'https:') throw httpError(400, '接口地址需要使用 https');
    const host = url.hostname.toLowerCase();
    if (PRIVATE_HOST_RE.test(host) || host === '::1' || host.endsWith('.local') || host.endsWith('.internal')) {
      throw httpError(400, '接口地址不能指向本机或内网');
    }
  } else if (!['https:', 'http:'].includes(url.protocol)) {
    throw httpError(400, '接口地址无效');
  }
  return url;
}

function chatCompletionsUrl(baseUrl) {
  const base = safeUrl(baseUrl);
  const href = base.href.replace(/\/+$/, '');
  return safeUrl(/\/chat\/completions$/.test(href) ? href : `${href}/chat/completions`);
}

function validateMessages(input) {
  if (!Array.isArray(input) || input.length === 0 || input.length > 60) {
    throw httpError(400, '对话内容无效');
  }
  let total = 0;
  const messages = input.map((item) => {
    const role = item?.role;
    const content = typeof item?.content === 'string' ? item.content : '';
    if (!['system', 'user', 'assistant'].includes(role) || !content.trim()) {
      throw httpError(400, '对话内容无效');
    }
    if (content.length > 8000) throw httpError(400, '单条对话内容过长');
    total += content.length;
    return { role, content };
  });
  if (total > 60000) throw httpError(400, '对话内容过长');
  return messages;
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// DNS/连接失败会以 TypeError("fetch failed") 抛出，转成可读的 502 而不是 500。
function isNetworkError(e) {
  return e instanceof TypeError && /fetch/i.test(e.message || '');
}

// Small connectivity probe so the settings screen can verify a custom model
// without sending a real chat message.
router.post('/test', auth, async (req, res, next) => {
  try {
    const provider = req.body.provider === 'custom' ? 'custom' : 'free';
    let target;
    let model;
    const headers = { 'Content-Type': 'application/json' };
    if (provider === 'custom') {
      target = chatCompletionsUrl(req.body.baseUrl);
      const apiKey = typeof req.body.apiKey === 'string' ? req.body.apiKey.trim() : '';
      if (!apiKey || apiKey.length > 500) throw httpError(400, '请填写模型 Key');
      model = typeof req.body.model === 'string' ? req.body.model.trim().slice(0, 100) : '';
      if (!model) throw httpError(400, '请填写模型名称');
      headers.Authorization = `Bearer ${apiKey}`;
    } else {
      target = safeUrl(FREE_CHAT_URL);
      model = 'openai';
    }

    const upstream = await fetchWithTimeout(target, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: '回复"连接成功"四个字' }],
        max_tokens: 16
      })
    }, 20000);

    const text = await upstream.text();
    if (!upstream.ok) {
      return res.status(502).json({ ok: false, error: `模型服务返回 ${upstream.status}，请检查接口地址、Key 和模型名` });
    }
    let data = null;
    try { data = JSON.parse(text); } catch { data = null; }
    const reply = data?.choices?.[0]?.message?.content;
    if (typeof reply !== 'string' || !reply.trim()) {
      return res.status(502).json({ ok: false, error: '模型没有返回文字内容' });
    }
    res.json({ ok: true, reply: reply.trim().slice(0, 100) });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ ok: false, error: e.message });
    if (e.name === 'AbortError') return res.status(504).json({ ok: false, error: '模型服务响应超时' });
    if (isNetworkError(e)) return res.status(502).json({ ok: false, error: '无法连接模型服务，请检查接口地址和端口是否正确' });
    next(e);
  }
});

// 陪伴聊天朗读：Edge 神经语音合成（真人音色），失败时客户端回退本机 TTS。
router.post('/tts', auth, async (req, res, next) => {
  try {
    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
    if (!text) throw httpError(400, '朗读内容不能为空');
    if (text.length > 800) throw httpError(400, '朗读内容过长');
    const voice = TTS_VOICES.has(req.body.voice) ? req.body.voice : 'zh-CN-XiaoxiaoNeural';

    const synth = (async () => {
      const tts = new MsEdgeTTS();
      try {
        await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
        const { audioStream } = await tts.toStream(text);
        const chunks = [];
        await new Promise((resolve, reject) => {
          audioStream.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
          audioStream.on('end', resolve);
          audioStream.on('error', reject);
        });
        return Buffer.concat(chunks);
      } finally {
        try { await tts.close(); } catch { /* already closed */ }
      }
    })();

    const buffer = await Promise.race([
      synth,
      new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('语音合成超时'), { name: 'AbortError' })), 20000))
    ]);
    if (!buffer || !buffer.length) return res.status(502).json({ error: '语音服务没有返回音频' });

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    if (e.name === 'AbortError') return res.status(504).json({ error: '语音合成超时，请稍后再试' });
    if (isNetworkError(e)) return res.status(502).json({ error: '无法连接语音服务，请稍后再试' });
    next(e);
  }
});

router.post('/chat', auth, async (req, res, next) => {
  try {
    const provider = req.body.provider === 'custom' ? 'custom' : 'free';
    const messages = validateMessages(req.body.messages);

    let target;
    let model;
    const headers = { 'Content-Type': 'application/json' };
    if (provider === 'custom') {
      target = chatCompletionsUrl(req.body.baseUrl);
      const apiKey = typeof req.body.apiKey === 'string' ? req.body.apiKey.trim() : '';
      if (!apiKey || apiKey.length > 500) throw httpError(400, '请填写模型 Key');
      model = typeof req.body.model === 'string' ? req.body.model.trim().slice(0, 100) : '';
      if (!model) throw httpError(400, '请填写模型名称');
      headers.Authorization = `Bearer ${apiKey}`;
    } else {
      target = safeUrl(FREE_CHAT_URL);
      model = 'openai';
    }

    const upstream = await fetchWithTimeout(target, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, messages, temperature: 0.8, max_tokens: 400 })
    }, 45000);

    const text = await upstream.text();
    if (!upstream.ok) {
      return res.status(502).json({ error: `模型服务返回 ${upstream.status}，请检查接口地址、Key 和模型名` });
    }

    let data = null;
    try { data = JSON.parse(text); } catch { data = null; }
    const reply = data?.choices?.[0]?.message?.content;
    if (typeof reply !== 'string' || !reply.trim()) {
      return res.status(502).json({ error: '模型没有返回文字内容' });
    }
    res.json({ reply: reply.trim().slice(0, 4000) });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    if (e.name === 'AbortError') return res.status(504).json({ error: '模型服务响应超时' });
    if (isNetworkError(e)) return res.status(502).json({ error: '无法连接模型服务，请检查接口地址和端口是否正确' });
    next(e);
  }
});

function findVideoUrl(data) {
  const candidates = [
    data?.video_url,
    data?.url,
    data?.video?.url,
    data?.data?.[0]?.url,
    data?.data?.video?.url,
    data?.output?.video_url,
    Array.isArray(data?.output) ? data.output[0] : data?.output
  ];
  return candidates.find((value) => typeof value === 'string' && /^https?:\/\//i.test(value)) || null;
}

// Photo animation is only enabled when the user configures a paid service.
// Contract: POST the user's endpoint with { model, image, prompt } as JSON; the
// service must return JSON containing a video URL. We fetch that video here so
// the client can encrypt it before storing.
router.post('/animate', auth, async (req, res, next) => {
  try {
    const endpoint = safeUrl(req.body.baseUrl);
    const apiKey = typeof req.body.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const model = typeof req.body.model === 'string' ? req.body.model.trim().slice(0, 100) : '';
    const image = typeof req.body.image === 'string' ? req.body.image : '';
    const prompt = typeof req.body.prompt === 'string' ? req.body.prompt.slice(0, 500) : '';
    if (!image.startsWith('data:image/') || image.length > 1900000) {
      throw httpError(400, '照片数据无效');
    }

    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const upstream = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, image, prompt })
    }, 90000);

    const text = await upstream.text();
    if (!upstream.ok) {
      return res.status(502).json({ error: `动效服务返回 ${upstream.status}` });
    }
    let data = null;
    try { data = JSON.parse(text); } catch { data = null; }
    const videoUrl = findVideoUrl(data);
    if (!videoUrl) return res.status(502).json({ error: '动效服务没有返回视频地址' });

    const video = await fetchWithTimeout(safeUrl(videoUrl), { method: 'GET' }, 60000);
    if (!video.ok) return res.status(502).json({ error: `视频下载失败（${video.status}）` });
    const length = Number(video.headers.get('content-length') || 0);
    if (length > 40 * 1024 * 1024) return res.status(502).json({ error: '生成的视频过大' });
    const buffer = Buffer.from(await video.arrayBuffer());
    if (buffer.length === 0) return res.status(502).json({ error: '生成的视频为空' });

    res.setHeader('Content-Type', video.headers.get('content-type') || 'video/mp4');
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    if (e.name === 'AbortError') return res.status(504).json({ error: '动效服务响应超时' });
    next(e);
  }
});

module.exports = router;
