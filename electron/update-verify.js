/**
 * Update verification that needs no code signing certificate.
 *
 * electron-updater trusts `latest.yml` and its SHA-512, and both live on the GitHub release.
 * Anyone who can edit a release can swap both. This module adds a second check that the
 * release cannot satisfy on its own: an Ed25519 signature made by the release workflow with
 * a private key, checked here against the public key that ships inside the app.
 *
 * What is signed is not the bare file. It is a short message holding the version, the file
 * name and the file's SHA-512. That stops an old, validly signed installer being offered
 * again under a newer version number (a downgrade).
 *
 * Invariants:
 *  - Fail closed. A missing key, missing signature, network error or any exception means
 *    "do not install". Nothing here ever returns ok by default.
 *  - `checkDownloadedUpdate` never throws; it returns { ok, reason, discard }.
 *  - `discard` is true only when the file itself is proven bad (signature mismatch), so a
 *    network failure does not throw away a good download.
 *  - scripts/sign-update.js builds the message with `buildSignedMessage` from this file, so
 *    the signer and the verifier cannot drift apart.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { safeFetch, readCapped } = require('./safe-fetch');

// Public half of the update key: base64 of the SPKI DER that scripts/update-keygen.js prints.
// PLACEHOLDER STATE: while this still holds the placeholder text, the app REFUSES every
// update and the release workflow fails. That is deliberate. Never make an unset key mean
// "allow".
//
// shortcut: the private key is a GitHub Actions secret (UPDATE_SIGNING_KEY), so this check
// does not survive a full takeover of the GitHub account or of the release workflow. Upgrade
// to a key kept offline (or a real certificate, for example through SignPath Foundation) when
// releases can be signed by hand.
const KEY_PLACEHOLDER = 'REPLACE_WITH_UPDATE_PUBLIC_KEY';
const UPDATE_PUBLIC_KEY = 'MCowBQYDK2VwAyEAg2mXCvHffblWe0TFXp+a2K4/AeKOVv4zMD3KLINCaA8=';

const MESSAGE_PREFIX = 'aimodeldb-update-v1';
const RELEASE_BASE = 'https://github.com/Jeremy8776/AIModelDB/releases/download';
// GitHub serves release assets from github.com and redirects to one of these.
const SIGNATURE_HOSTS = new Set([
    'github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
]);
const MAX_SIGNATURE_BYTES = 4096;
const SIGNATURE_TIMEOUT_MS = 20000;

const VERSION_RE = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const FILE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const SHA512_RE = /^[0-9a-f]{128}$/;
// An Ed25519 signature is 64 bytes: 86 base64 characters plus "==".
const SIGNATURE_RE = /^[A-Za-z0-9+/]{86}==$/;

function isKeyConfigured(publicKey) {
    return typeof publicKey === 'string' && publicKey.length > 0 && publicKey !== KEY_PLACEHOLDER;
}

/** Parse a base64 SPKI public key. Returns null unless it is a valid Ed25519 key. */
function loadPublicKey(publicKey) {
    if (!isKeyConfigured(publicKey)) return null;
    try {
        const key = crypto.createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' });
        return key.asymmetricKeyType === 'ed25519' ? key : null;
    } catch {
        return null;
    }
}

/** The exact bytes that are signed. Throws on any field that is not in the expected shape. */
function buildSignedMessage({ version, fileName, sha512 }) {
    if (typeof version !== 'string' || !VERSION_RE.test(version)) throw new Error('Invalid update version');
    if (typeof fileName !== 'string' || !FILE_NAME_RE.test(fileName)) throw new Error('Invalid update file name');
    if (typeof sha512 !== 'string' || !SHA512_RE.test(sha512)) throw new Error('Invalid update digest');
    return Buffer.from(`${MESSAGE_PREFIX}\n${version}\n${fileName}\n${sha512}\n`, 'utf8');
}

/**
 * Pure check: does `signature` (base64 text) cover this version, file name and digest under
 * `publicKey`? Returns { ok: true } or { ok: false, reason }.
 */
function verifyUpdateSignature({ version, fileName, sha512, signature, publicKey = UPDATE_PUBLIC_KEY }) {
    if (!isKeyConfigured(publicKey)) return { ok: false, reason: 'no-key' };
    const key = loadPublicKey(publicKey);
    if (!key) return { ok: false, reason: 'bad-key' };
    const text = typeof signature === 'string' ? signature.trim() : '';
    if (!SIGNATURE_RE.test(text)) return { ok: false, reason: 'bad-signature-format' };
    try {
        const message = buildSignedMessage({ version, fileName, sha512 });
        const valid = crypto.verify(null, message, key, Buffer.from(text, 'base64'));
        return valid ? { ok: true } : { ok: false, reason: 'signature-mismatch' };
    } catch {
        return { ok: false, reason: 'bad-input' };
    }
}

/** SHA-512 of a file as lowercase hex, streamed so a large installer is not held in memory. */
function hashFile(filePath) {
    return new Promise((resolve, reject) => {
        const hash = crypto.createHash('sha512');
        fs.createReadStream(filePath)
            .on('error', reject)
            .on('data', (chunk) => hash.update(chunk))
            .on('end', () => resolve(hash.digest('hex')));
    });
}

/** Verify a file on disk against a signature. Never throws. */
async function verifyUpdateFile({ filePath, version, signature, publicKey = UPDATE_PUBLIC_KEY }) {
    if (!isKeyConfigured(publicKey)) return { ok: false, reason: 'no-key' };
    let sha512;
    try {
        sha512 = await hashFile(filePath);
    } catch {
        return { ok: false, reason: 'unreadable-file' };
    }
    return verifyUpdateSignature({ version, fileName: path.basename(filePath), sha512, signature, publicKey });
}

function signatureUrl(version, fileName) {
    if (!VERSION_RE.test(String(version))) throw new Error('Invalid update version');
    if (!FILE_NAME_RE.test(String(fileName))) throw new Error('Invalid update file name');
    return `${RELEASE_BASE}/v${version}/${fileName}.sig`;
}

/** `validate` for safeFetch: HTTPS to GitHub's release hosts only, on every redirect hop. */
function validateSignatureUrl(url) {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.port || parsed.username || parsed.password
        || !SIGNATURE_HOSTS.has(parsed.hostname)) {
        throw new Error('URL host is not allowed');
    }
    return parsed.toString();
}

const FAILURE_TEXT = {
    'no-key': 'This build has no update key, so updates cannot be verified.',
    'bad-key': 'The update key in this build is not valid.',
    'signature-unavailable': 'The update signature could not be downloaded. Try again later.',
    'bad-signature-format': 'The update signature is malformed.',
    'signature-mismatch': 'The update did not match its signature.',
    'unreadable-file': 'The downloaded update could not be read.',
    'bad-input': 'The update details are not valid.',
};

/**
 * Full check for a file electron-updater has just downloaded: fetch `<file>.sig` from the
 * GitHub release for `version` and verify it. Never throws.
 * Returns { ok: true } or { ok: false, reason, message, discard }.
 */
async function checkDownloadedUpdate({ filePath, version, publicKey = UPDATE_PUBLIC_KEY, fetchImpl }) {
    const fail = (reason, discard = false) => ({
        ok: false,
        reason,
        discard,
        message: `Update not installed. ${FAILURE_TEXT[reason] || 'Verification failed.'}`,
    });
    try {
        if (!isKeyConfigured(publicKey)) return fail('no-key');
        if (typeof filePath !== 'string' || !filePath) return fail('bad-input');

        let signature;
        try {
            const url = signatureUrl(version, path.basename(filePath));
            const options = { validate: validateSignatureUrl, timeoutMs: SIGNATURE_TIMEOUT_MS };
            if (fetchImpl) options.fetchImpl = fetchImpl;
            const response = await safeFetch(url, options);
            if (!response.ok) return fail('signature-unavailable');
            signature = (await readCapped(response, MAX_SIGNATURE_BYTES)).toString('utf8');
        } catch (error) {
            return fail(/^Invalid update/.test(error && error.message) ? 'bad-input' : 'signature-unavailable');
        }

        const result = await verifyUpdateFile({ filePath, version, signature, publicKey });
        if (result.ok) return { ok: true };
        // A wrong or malformed signature means the file or the release was tampered with.
        return fail(result.reason, result.reason === 'signature-mismatch' || result.reason === 'bad-signature-format');
    } catch {
        return fail('bad-input');
    }
}

module.exports = {
    UPDATE_PUBLIC_KEY,
    KEY_PLACEHOLDER,
    isKeyConfigured,
    loadPublicKey,
    buildSignedMessage,
    verifyUpdateSignature,
    verifyUpdateFile,
    hashFile,
    signatureUrl,
    validateSignatureUrl,
    checkDownloadedUpdate,
};
