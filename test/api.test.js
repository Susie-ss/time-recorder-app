const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tr-api-test-'));
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
process.env.LOCAL_DB_FILE = path.join(tmp, 'db.json');
process.env.BLOB_DIR = path.join(tmp, 'uploads');
process.env.STORAGE = 'file';
process.env.AI_ALLOW_INSECURE = '1';

const http = require('node:http');
const app = require('../server/app');

test('API contract: auth, asset isolation, messages, demo cleanup', async (t) => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  t.after(() => {
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  async function call(url, { method = 'GET', token, body, form, raw } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    let payload;
    if (form) payload = form;
    else if (raw !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = raw;
    } else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(base + url, { method, headers, body: payload });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* binary or empty */ }
    return { status: res.status, json, text, headers: res.headers };
  }

  const stamp = Date.now();
  const alpha = await call('/api/auth/register', {
    method: 'POST',
    body: { name: 'Alpha', email: `alpha-${stamp}@test.local`, password: 'secret123' }
  });
  assert.equal(alpha.status, 200);
  const beta = await call('/api/auth/register', {
    method: 'POST',
    body: { name: 'Beta', email: `beta-${stamp}@test.local`, password: 'secret123' }
  });
  assert.equal(beta.status, 200);

  const aToken = alpha.json.token;
  const bToken = beta.json.token;

  await t.test('profile stores encrypted avatar and rejects oversized data', async () => {
    const avatar = `TRTXT1.abc.${'A'.repeat(64)}.${'B'.repeat(32)}`;
    const res = await call('/api/auth/profile', {
      method: 'PATCH',
      token: aToken,
      body: { name: 'Alpha', avatar, heartbeat_interval: 14 }
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.avatar, avatar);
    assert.equal(res.json.heartbeat_interval, 14);

    const me = await call('/api/auth/me', { token: aToken });
    assert.equal(me.json.avatar, avatar);

    const tooLong = await call('/api/auth/profile', {
      method: 'PATCH',
      token: aToken,
      body: { avatar: 'x'.repeat(400001) }
    });
    assert.equal(tooLong.status, 400);

    const wrongType = await call('/api/auth/profile', {
      method: 'PATCH',
      token: aToken,
      body: { avatar: 123 }
    });
    assert.equal(wrongType.status, 400);
  });

  await t.test('unknown API path returns JSON 404 with request id', async () => {
    const res = await call('/api/does-not-exist');
    assert.equal(res.status, 404);
    assert.equal(res.json.code, 'NOT_FOUND');
    assert.ok(res.json.requestId);
    assert.equal(res.headers.get('x-request-id'), res.json.requestId);
  });

  await t.test('malformed JSON returns INVALID_JSON', async () => {
    const res = await call('/api/auth/login', { method: 'POST', raw: '{bad' });
    assert.equal(res.status, 400);
    assert.equal(res.json.code, 'INVALID_JSON');
    assert.ok(res.json.requestId);
  });

  await t.test('asset file access is authenticated and owner-only', async () => {
    const created = await call('/api/assets', {
      method: 'POST',
      token: aToken,
      body: { type: 'text', title: '回忆', content: 'TRTXT1.test', tags: '["家"]' }
    });
    assert.equal(created.status, 201);
    assert.equal(created.json.file_url, null);

    const form = new FormData();
    form.append('type', 'document');
    form.append('title', 'a'.repeat(900));
    form.append('file', new Blob([Buffer.from('hello-blob')], { type: 'text/plain' }), 'letter.txt');
    const uploaded = await call('/api/assets', { method: 'POST', token: aToken, form });
    assert.equal(uploaded.status, 201);
    const assetId = uploaded.json.id;

    const fileUrl = `/api/assets/${assetId}/file`;
    const owner = await fetch(base + fileUrl, { headers: { Authorization: `Bearer ${aToken}` } });
    assert.equal(owner.status, 200);
    assert.equal(owner.headers.get('content-type'), 'application/octet-stream');
    assert.equal(Buffer.from(await owner.arrayBuffer()).toString(), 'hello-blob');

    const anonymous = await fetch(base + fileUrl);
    assert.equal(anonymous.status, 401);

    const other = await fetch(base + fileUrl, { headers: { Authorization: `Bearer ${bToken}` } });
    assert.equal(other.status, 404);

    const legacy = await fetch(base + `/api/assets/uploads/${assetId}`);
    assert.equal(legacy.status, 404);

    const listed = await call('/api/assets', { token: aToken });
    assert.equal(listed.status, 200);
    assert.equal(listed.json.assets.length, 2);

    const removed = await call(`/api/assets/${assetId}`, { method: 'DELETE', token: aToken });
    assert.equal(removed.status, 200);
    assert.equal(fs.existsSync(path.join(tmp, 'uploads')), true);
    assert.deepEqual(fs.readdirSync(path.join(tmp, 'uploads')), []);

    const afterDelete = await fetch(base + fileUrl, { headers: { Authorization: `Bearer ${aToken}` } });
    assert.equal(afterDelete.status, 404);
  });

  await t.test('message attachments are owner-only', async () => {
    const form = new FormData();
    form.append('type', 'audio');
    form.append('title', '给家人');
    form.append('content', 'TRTXT1.test');
    form.append('recipient', '女儿');
    form.append('send_type', 'fixed_date');
    // Simulates a v2 ciphertext envelope, which is longer than the plaintext it wraps.
    form.append('send_time', 'b'.repeat(130));
    form.append('contact', 'c'.repeat(180));
    form.append('file_type', 'audio/webm');
    form.append('file', new Blob([Buffer.from('voice-bytes')], { type: 'audio/webm' }), 'voice.webm');
    const created = await call('/api/messages', { method: 'POST', token: aToken, form });
    assert.equal(created.status, 201);
    assert.equal(created.json.file_data, undefined, 'list/create response must not echo file data');

    const owner = await call(`/api/messages/${created.json.id}/file`, { token: aToken });
    assert.equal(owner.status, 200);
    assert.equal(Buffer.from(owner.json.file_data, 'base64').toString(), 'voice-bytes');

    const other = await call(`/api/messages/${created.json.id}/file`, { token: bToken });
    assert.equal(other.status, 404);
  });

  await t.test('relative materials upload, import and owner-only access', async () => {
    const created = await call('/api/relatives', {
      method: 'POST',
      token: aToken,
      body: {
        name: `TRTXT1.${'a'.repeat(10)}`,
        relation: `TRTXT1.${'b'.repeat(10)}`,
        personality: `TRTXT1.${'c'.repeat(10)}`,
        memories: []
      }
    });
    assert.equal(created.status, 201);
    const relId = created.json.id;
    assert.deepEqual(created.json.materials, []);

    const photo = new FormData();
    photo.append('kind', 'photo');
    photo.append('file_type', 'image/png');
    photo.append('file', new Blob([Buffer.from('encrypted-photo')], { type: 'application/octet-stream' }), 'face.png');
    const uploaded = await call(`/api/relatives/${relId}/materials`, { method: 'POST', token: aToken, form: photo });
    assert.equal(uploaded.status, 201);
    assert.equal(uploaded.json.kind, 'photo');
    assert.equal(uploaded.json.file_url, `/api/relatives/${relId}/materials/${uploaded.json.id}/file`);

    const wrongKind = new FormData();
    wrongKind.append('kind', 'audio');
    wrongKind.append('file_type', 'image/png');
    wrongKind.append('file', new Blob([Buffer.from('x')], { type: 'application/octet-stream' }), 'face.png');
    const rejected = await call(`/api/relatives/${relId}/materials`, { method: 'POST', token: aToken, form: wrongKind });
    assert.equal(rejected.status, 400);

    const owner = await fetch(base + uploaded.json.file_url, { headers: { Authorization: `Bearer ${aToken}` } });
    assert.equal(owner.status, 200);
    assert.equal(Buffer.from(await owner.arrayBuffer()).toString(), 'encrypted-photo');

    const anonymous = await fetch(base + uploaded.json.file_url);
    assert.equal(anonymous.status, 401);
    const other = await fetch(base + uploaded.json.file_url, { headers: { Authorization: `Bearer ${bToken}` } });
    assert.equal(other.status, 404);

    const msgForm = new FormData();
    msgForm.append('type', 'audio');
    msgForm.append('title', 'TRTXT1.msg');
    msgForm.append('content', 'TRTXT1.body');
    msgForm.append('recipient', 'TRTXT1.who');
    msgForm.append('send_type', 'fixed_date');
    msgForm.append('file_type', 'audio/webm');
    msgForm.append('file', new Blob([Buffer.from('voice-for-import')], { type: 'audio/webm' }), 'voice.webm');
    const msg = await call('/api/messages', { method: 'POST', token: aToken, form: msgForm });
    assert.equal(msg.status, 201);

    const imported = await call(`/api/relatives/${relId}/materials/import`, {
      method: 'POST',
      token: aToken,
      body: { source: 'message', sourceId: msg.json.id }
    });
    assert.equal(imported.status, 201);
    assert.equal(imported.json.kind, 'audio');

    const importedFile = await fetch(base + imported.json.file_url, { headers: { Authorization: `Bearer ${aToken}` } });
    assert.equal(Buffer.from(await importedFile.arrayBuffer()).toString(), 'voice-for-import');

    const foreignImport = await call(`/api/relatives/${relId}/materials/import`, {
      method: 'POST',
      token: bToken,
      body: { source: 'message', sourceId: msg.json.id }
    });
    assert.equal(foreignImport.status, 404);

    const listed = await call('/api/relatives', { token: aToken });
    const rel = listed.json.relatives.find((item) => item.id === relId);
    assert.equal(rel.materials.length, 2);
    assert.ok(rel.materials.every((item) => !item.key));

    const removed = await call(`/api/relatives/${relId}/materials/${uploaded.json.id}`, { method: 'DELETE', token: aToken });
    assert.equal(removed.status, 200);
    const gonePhoto = await fetch(base + uploaded.json.file_url, { headers: { Authorization: `Bearer ${aToken}` } });
    assert.equal(gonePhoto.status, 404);

    const removedRelative = await call(`/api/relatives/${relId}`, { method: 'DELETE', token: aToken });
    assert.equal(removedRelative.status, 200);
    const goneVoice = await fetch(base + imported.json.file_url, { headers: { Authorization: `Bearer ${aToken}` } });
    assert.equal(goneVoice.status, 404);
  });

  await t.test('AI proxy forwards custom model replies and validates input', async () => {
    const mock = http.createServer((req, res) => {
      if (req.method === 'POST' && req.url === '/v1/chat/completions') {
        let body = '';
        req.on('data', (chunk) => { body += chunk; });
        req.on('end', () => {
          const parsed = JSON.parse(body);
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({
            choices: [{ message: { content: `收到：${parsed.messages.at(-1).content}` } }]
          }));
        });
        return;
      }
      if (req.method === 'POST' && req.url === '/animate') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ video_url: `${mockBase}/out.mp4` }));
        return;
      }
      if (req.method === 'GET' && req.url === '/out.mp4') {
        res.setHeader('Content-Type', 'video/mp4');
        res.end(Buffer.from('fake-video-bytes'));
        return;
      }
      res.statusCode = 404;
      res.end();
    });
    await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve));
    const mockBase = `http://127.0.0.1:${mock.address().port}`;

    const unauth = await call('/api/ai/chat', {
      method: 'POST',
      body: { provider: 'custom', baseUrl: `${mockBase}/v1`, apiKey: 'k', model: 'm', messages: [{ role: 'user', content: 'hi' }] }
    });
    assert.equal(unauth.status, 401);

    const ok = await call('/api/ai/chat', {
      method: 'POST',
      token: aToken,
      body: {
        provider: 'custom',
        baseUrl: `${mockBase}/v1`,
        apiKey: 'test-key',
        model: 'test-model',
        messages: [{ role: 'system', content: '你是家人' }, { role: 'user', content: '在吗' }]
      }
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.json.reply, '收到：在吗');

    const missingModel = await call('/api/ai/chat', {
      method: 'POST',
      token: aToken,
      body: { provider: 'custom', baseUrl: `${mockBase}/v1`, apiKey: 'k', messages: [{ role: 'user', content: 'hi' }] }
    });
    assert.equal(missingModel.status, 400);

    const emptyMessages = await call('/api/ai/chat', {
      method: 'POST',
      token: aToken,
      body: { provider: 'custom', baseUrl: `${mockBase}/v1`, apiKey: 'k', model: 'm', messages: [] }
    });
    assert.equal(emptyMessages.status, 400);

    const animate = await call('/api/ai/animate', {
      method: 'POST',
      token: aToken,
      body: {
        baseUrl: `${mockBase}/animate`,
        apiKey: 'test-key',
        model: 'video-model',
        image: `data:image/png;base64,${Buffer.from('img').toString('base64')}`,
        prompt: '轻轻点头'
      }
    });
    assert.equal(animate.status, 200);
    assert.equal(animate.text, 'fake-video-bytes');

    mock.close();
  });

  await t.test('demo logout removes the account and its data', async () => {
    const demo = await call('/api/auth/demo/login', { method: 'POST', body: { password: 'demo-pass-1' } });
    assert.equal(demo.status, 200);
    const demoToken = demo.json.token;

    const asset = await call('/api/assets', {
      method: 'POST',
      token: demoToken,
      body: { type: 'text', title: '演示资产', content: 'TRTXT1.demo' }
    });
    assert.equal(asset.status, 201);

    const out = await call('/api/auth/demo/logout', { method: 'POST', token: demoToken });
    assert.equal(out.status, 200);

    const me = await call('/api/auth/me', { token: demoToken });
    assert.equal(me.status, 401);
    const gone = await call(`/api/assets/${asset.json.id}/file`, { token: demoToken });
    assert.equal(gone.status, 401);
  });
});
