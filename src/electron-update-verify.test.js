import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  UPDATE_PUBLIC_KEY,
  KEY_PLACEHOLDER,
  buildSignedMessage,
  checkDownloadedUpdate,
  hashFile,
  isKeyConfigured,
  signatureUrl,
  validateSignatureUrl,
  verifyUpdateFile,
  verifyUpdateSignature,
} from '../electron/update-verify.js';
import { signDirectory, signFile } from '../scripts/sign-update.js';

const newKeyPair = () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return {
    privateKey,
    privatePem: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
  };
};

const VERSION = '1.2.3';
const FILE_NAME = 'AI-Model-DB-Setup.exe';
const keys = newKeyPair();
const otherKeys = newKeyPair();
let dir;
let filePath;
let signature;

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'update-verify-'));
  filePath = path.join(dir, FILE_NAME);
  fs.writeFileSync(filePath, crypto.randomBytes(4096));
  signature = await signFile({ filePath, version: VERSION, privateKey: keys.privateKey });
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const sigResponse = (body, status = 200) => vi.fn().mockResolvedValue(new Response(body, { status }));
const lookupFree = { publicKey: keys.publicKey };

describe('update public key', () => {
  it('treats the placeholder and empty values as not configured', () => {
    expect(isKeyConfigured(KEY_PLACEHOLDER)).toBe(false);
    expect(isKeyConfigured('')).toBe(false);
    expect(isKeyConfigured(undefined)).toBe(false);
    expect(isKeyConfigured(keys.publicKey)).toBe(true);
  });

  it('refuses every update while the key is the placeholder', async () => {
    const file = await verifyUpdateFile({ filePath, version: VERSION, signature, publicKey: KEY_PLACEHOLDER });
    expect(file).toEqual({ ok: false, reason: 'no-key' });
    const fetchImpl = sigResponse(signature);
    const full = await checkDownloadedUpdate({ filePath, version: VERSION, publicKey: KEY_PLACEHOLDER, fetchImpl });
    expect(full.ok).toBe(false);
    expect(full.reason).toBe('no-key');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('uses the embedded key by default, which refuses when it is unset', async () => {
    const result = await verifyUpdateFile({ filePath, version: VERSION, signature });
    if (!isKeyConfigured(UPDATE_PUBLIC_KEY)) expect(result).toEqual({ ok: false, reason: 'no-key' });
    else expect(result.ok).toBe(false); // signed with a throwaway test key, never the real one
  });

  it('rejects a key that is not Ed25519', async () => {
    const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).publicKey
      .export({ type: 'spki', format: 'der' }).toString('base64');
    expect((await verifyUpdateFile({ filePath, version: VERSION, signature, publicKey: rsa })).reason).toBe('bad-key');
    expect((await verifyUpdateFile({ filePath, version: VERSION, signature, publicKey: 'not base64 !' })).reason).toBe('bad-key');
  });
});

describe('verifyUpdateFile', () => {
  it('accepts a valid signature', async () => {
    expect(await verifyUpdateFile({ filePath, version: VERSION, signature, ...lookupFree })).toEqual({ ok: true });
    expect(await verifyUpdateFile({ filePath, version: VERSION, signature: `${signature}\n`, ...lookupFree })).toEqual({ ok: true });
  });

  it('rejects a tampered file', async () => {
    const tampered = path.join(fs.mkdtempSync(path.join(dir, 't-')), FILE_NAME);
    const bytes = fs.readFileSync(filePath);
    bytes[10] ^= 0xff;
    fs.writeFileSync(tampered, bytes);
    expect(await verifyUpdateFile({ filePath: tampered, version: VERSION, signature, ...lookupFree }))
      .toEqual({ ok: false, reason: 'signature-mismatch' });
  });

  it('rejects the wrong key', async () => {
    expect(await verifyUpdateFile({ filePath, version: VERSION, signature, publicKey: otherKeys.publicKey }))
      .toEqual({ ok: false, reason: 'signature-mismatch' });
  });

  it('rejects a valid signature replayed under another version or file name', async () => {
    expect((await verifyUpdateFile({ filePath, version: '9.9.9', signature, ...lookupFree })).reason).toBe('signature-mismatch');
    const renamed = path.join(dir, 'Other-Setup.exe');
    fs.copyFileSync(filePath, renamed);
    expect((await verifyUpdateFile({ filePath: renamed, version: VERSION, signature, ...lookupFree })).reason).toBe('signature-mismatch');
  });

  it('rejects a missing or malformed signature', async () => {
    for (const bad of [undefined, null, '', 'abc', signature.slice(0, -4), `${signature}AAAA`, signature.replace(/.$/, '!'), 42]) {
      const result = await verifyUpdateFile({ filePath, version: VERSION, signature: bad, ...lookupFree });
      expect(result, String(bad)).toEqual({ ok: false, reason: 'bad-signature-format' });
    }
  });

  it('rejects a file that cannot be read and a malformed version', async () => {
    expect((await verifyUpdateFile({ filePath: path.join(dir, 'missing.exe'), version: VERSION, signature, ...lookupFree })).reason)
      .toBe('unreadable-file');
    expect((await verifyUpdateFile({ filePath, version: '../1.2.3', signature, ...lookupFree })).reason).toBe('bad-input');
  });
});

describe('verifyUpdateSignature', () => {
  it('is a pure check over version, file name and digest', async () => {
    const sha512 = await hashFile(filePath);
    expect(verifyUpdateSignature({ version: VERSION, fileName: FILE_NAME, sha512, signature, ...lookupFree })).toEqual({ ok: true });
    const other = crypto.createHash('sha512').update('other').digest('hex');
    expect(verifyUpdateSignature({ version: VERSION, fileName: FILE_NAME, sha512: other, signature, ...lookupFree }).ok).toBe(false);
  });

  it('refuses to build a message from fields in the wrong shape', () => {
    const sha512 = 'a'.repeat(128);
    expect(() => buildSignedMessage({ version: '1.2', fileName: FILE_NAME, sha512 })).toThrow();
    expect(() => buildSignedMessage({ version: VERSION, fileName: 'a\nb.exe', sha512 })).toThrow();
    expect(() => buildSignedMessage({ version: VERSION, fileName: FILE_NAME, sha512: 'abc' })).toThrow();
  });
});

describe('signature URL', () => {
  it('points at the release asset beside the installer', () => {
    expect(signatureUrl(VERSION, FILE_NAME))
      .toBe('https://github.com/Jeremy8776/AIModelDB/releases/download/v1.2.3/AI-Model-DB-Setup.exe.sig');
    expect(() => signatureUrl('1.2.3/../../x', FILE_NAME)).toThrow();
    expect(() => signatureUrl(VERSION, '../evil')).toThrow();
  });

  it('allows GitHub release hosts over HTTPS only', () => {
    expect(validateSignatureUrl('https://release-assets.githubusercontent.com/x?sig=1')).toContain('release-assets');
    for (const bad of ['http://github.com/x', 'https://evil.example/x', 'https://github.com.evil.example/x',
      'https://user@github.com/x', 'https://github.com:8443/x', 'https://127.0.0.1/x']) {
      expect(() => validateSignatureUrl(bad), bad).toThrow(/not allowed/);
    }
  });
});

describe('checkDownloadedUpdate', () => {
  it('fetches the .sig from GitHub and accepts a valid update', async () => {
    const fetchImpl = sigResponse(`${signature}\n`);
    expect(await checkDownloadedUpdate({ filePath, version: VERSION, fetchImpl, ...lookupFree })).toEqual({ ok: true });
    expect(fetchImpl.mock.calls[0][0]).toBe(signatureUrl(VERSION, FILE_NAME));
  });

  it('fails without discarding the file when the signature cannot be fetched', async () => {
    for (const fetchImpl of [sigResponse('Not Found', 404), vi.fn().mockRejectedValue(new Error('offline'))]) {
      const result = await checkDownloadedUpdate({ filePath, version: VERSION, fetchImpl, ...lookupFree });
      expect(result).toMatchObject({ ok: false, reason: 'signature-unavailable', discard: false });
      expect(result.message).toMatch(/not installed/i);
    }
  });

  it('refuses a redirect to a host outside GitHub', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(null, { status: 302, headers: { location: 'https://evil.example/x.sig' } }));
    const result = await checkDownloadedUpdate({ filePath, version: VERSION, fetchImpl, ...lookupFree });
    expect(result).toMatchObject({ ok: false, reason: 'signature-unavailable' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('fails and asks for the file to be discarded when the signature is wrong or malformed', async () => {
    const wrong = await signFile({ filePath, version: VERSION, privateKey: otherKeys.privateKey });
    expect(await checkDownloadedUpdate({ filePath, version: VERSION, fetchImpl: sigResponse(wrong), ...lookupFree }))
      .toMatchObject({ ok: false, reason: 'signature-mismatch', discard: true });
    expect(await checkDownloadedUpdate({ filePath, version: VERSION, fetchImpl: sigResponse('<html>'), ...lookupFree }))
      .toMatchObject({ ok: false, reason: 'bad-signature-format', discard: true });
    expect(await checkDownloadedUpdate({ filePath, version: VERSION, fetchImpl: sigResponse('A'.repeat(10000)), ...lookupFree }))
      .toMatchObject({ ok: false, reason: 'signature-unavailable' });
  });

  it('never throws on bad input', async () => {
    const fetchImpl = sigResponse(signature);
    expect((await checkDownloadedUpdate({ filePath: undefined, version: VERSION, fetchImpl, ...lookupFree })).ok).toBe(false);
    expect((await checkDownloadedUpdate({ filePath, version: undefined, fetchImpl, ...lookupFree })).reason).toBe('bad-input');
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('signDirectory (release workflow)', () => {
  const makeRelease = () => {
    const out = fs.mkdtempSync(path.join(dir, 'rel-'));
    fs.writeFileSync(path.join(out, 'AI-Model-DB-Setup.exe'), 'windows');
    fs.writeFileSync(path.join(out, 'AI-Model-DB.AppImage'), 'linux');
    fs.writeFileSync(path.join(out, 'latest.yml'), 'version: 1.2.3');
    return out;
  };

  it('writes a .sig per installer that the app accepts', async () => {
    const out = makeRelease();
    const written = await signDirectory({ dir: out, version: VERSION, privateKeyPem: keys.privatePem, publicKey: keys.publicKey });
    expect(written).toEqual(['AI-Model-DB-Setup.exe.sig', 'AI-Model-DB.AppImage.sig']);
    const sig = fs.readFileSync(path.join(out, 'AI-Model-DB.AppImage.sig'), 'utf8');
    expect(await verifyUpdateFile({ filePath: path.join(out, 'AI-Model-DB.AppImage'), version: VERSION, signature: sig, ...lookupFree }))
      .toEqual({ ok: true });
  });

  it('fails clearly when the secret is missing, invalid, or not the pair of the embedded key', async () => {
    const out = makeRelease();
    const base = { dir: out, version: VERSION, publicKey: keys.publicKey };
    await expect(signDirectory({ ...base, privateKeyPem: undefined })).rejects.toThrow(/UPDATE_SIGNING_KEY is not set/);
    await expect(signDirectory({ ...base, privateKeyPem: '  ' })).rejects.toThrow(/not set/);
    await expect(signDirectory({ ...base, privateKeyPem: 'garbage' })).rejects.toThrow(/not a valid PEM/);
    await expect(signDirectory({ ...base, privateKeyPem: otherKeys.privatePem })).rejects.toThrow(/not a pair/);
    await expect(signDirectory({ ...base, privateKeyPem: keys.privatePem, publicKey: KEY_PLACEHOLDER })).rejects.toThrow(/placeholder/);
    expect(fs.readdirSync(out).filter((name) => name.endsWith('.sig'))).toEqual([]);
  });
});
