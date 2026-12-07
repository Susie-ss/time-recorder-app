import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

function makeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key)
  };
}

globalThis.sessionStorage = makeStorage();
globalThis.localStorage = makeStorage();
globalThis.window = globalThis;

const bundlePath = new URL('../public/vendor/crypto-js.min.js', import.meta.url);
const sandbox = { crypto: webcrypto, console };
sandbox.window = sandbox;
sandbox.self = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(bundlePath, 'utf8'), sandbox);
const CryptoJS = sandbox.CryptoJS || sandbox.window.CryptoJS;
assert.ok(CryptoJS, 'CryptoJS bundle failed to load');
globalThis.CryptoJS = CryptoJS;

const {
  encryptContent,
  decryptContent,
  setEncryptionKeys,
  clearEncryptionKeys,
  encryptAttachmentBlob,
  decryptAttachmentBytes
} = await import('../src/lib/crypto.js');

const PRIMARY = 'a1'.repeat(32);
const LEGACY = 'b2'.repeat(32);

test('text envelope v2 round-trips and is authenticated', () => {
  setEncryptionKeys({ primary: PRIMARY, legacy: LEGACY });

  const cipher = encryptContent('奶奶的故事');
  assert.ok(cipher.startsWith('TRTXT1.'));
  assert.equal(cipher.split('.').length, 4, 'envelope must be magic.iv.cipher.mac');
  assert.equal(decryptContent(cipher), '奶奶的故事');

  const parts = cipher.split('.');
  const mac = parts[3];
  const flipped = (mac[0] === 'a' ? 'b' : 'a') + mac.slice(1);
  assert.equal(decryptContent([...parts.slice(0, 3), flipped].join('.')), '[无法解密]');

  assert.equal(encryptContent(''), '');
  assert.equal(decryptContent('plain text'), 'plain text');
});

test('keys are bound to the account', () => {
  setEncryptionKeys({ primary: PRIMARY, legacy: LEGACY });
  const cipher = encryptContent('只有我能读');
  setEncryptionKeys({ primary: 'c3'.repeat(32), legacy: LEGACY });
  assert.equal(decryptContent(cipher), '[无法解密]');
});

test('legacy OpenSSL payloads still decrypt', () => {
  setEncryptionKeys({ primary: PRIMARY, legacy: LEGACY });
  const legacyCipher = CryptoJS.AES.encrypt('旧版内容', LEGACY).toString();
  assert.ok(legacyCipher.startsWith('U2FsdGVkX1'));
  assert.equal(decryptContent(legacyCipher), '旧版内容');
});

test('attachments use AES-GCM with the TRVE1 header', async () => {
  setEncryptionKeys({ primary: PRIMARY, legacy: LEGACY });
  const blob = new Blob([Buffer.from('attachment-bytes')]);
  const encrypted = await encryptAttachmentBlob(blob);
  const bytes = new Uint8Array(await encrypted.arrayBuffer());
  assert.deepEqual(Array.from(bytes.slice(0, 5)), [0x54, 0x52, 0x56, 0x45, 0x31]);

  const plain = await decryptAttachmentBytes(bytes);
  assert.equal(Buffer.from(plain).toString(), 'attachment-bytes');

  bytes[bytes.length - 1] ^= 0xff;
  await assert.rejects(() => decryptAttachmentBytes(bytes));

  clearEncryptionKeys();
});
