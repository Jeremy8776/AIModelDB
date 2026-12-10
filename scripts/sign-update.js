#!/usr/bin/env node
/**
 * Sign every installer in a folder for the in-app update check. Used by the release workflow.
 *
 *   UPDATE_SIGNING_KEY=<PEM private key> node scripts/sign-update.js dist-release [--tag v1.2.3]
 *
 * For each installer it writes `<installer>.sig` beside it (base64 Ed25519 signature, one line).
 * It then verifies each signature against the public key embedded in the app, so a release
 * fails here, not on users' machines, when:
 *   - the secret is missing or is not an Ed25519 private key,
 *   - the app still holds the placeholder public key,
 *   - the secret and the embedded public key are not a pair,
 *   - `--tag` does not match the version in package.json (the app looks for the signature
 *     under the tag `v<version>`).
 *
 * The private key is read from the environment only. It is never printed or written to disk.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
    UPDATE_PUBLIC_KEY,
    isKeyConfigured,
    buildSignedMessage,
    hashFile,
    verifyUpdateFile,
} = require('../electron/update-verify');

const INSTALLER_RE = /\.(exe|dmg|AppImage|deb)$/;

function loadPrivateKey(pem) {
    if (!pem || !pem.trim()) throw new Error('UPDATE_SIGNING_KEY is not set. Add it as a repository secret.');
    let key;
    try {
        key = crypto.createPrivateKey(pem);
    } catch {
        // Do not pass the original error on: keep anything derived from the secret out of logs.
        throw new Error('UPDATE_SIGNING_KEY is not a valid PEM private key.');
    }
    if (key.asymmetricKeyType !== 'ed25519') throw new Error('UPDATE_SIGNING_KEY is not an Ed25519 key.');
    return key;
}

/** Sign one file. Returns the base64 signature text. */
async function signFile({ filePath, version, privateKey }) {
    const sha512 = await hashFile(filePath);
    const message = buildSignedMessage({ version, fileName: path.basename(filePath), sha512 });
    return crypto.sign(null, message, privateKey).toString('base64');
}

async function signDirectory({ dir, version, privateKeyPem, publicKey = UPDATE_PUBLIC_KEY }) {
    const privateKey = loadPrivateKey(privateKeyPem);
    if (!isKeyConfigured(publicKey)) {
        throw new Error('UPDATE_PUBLIC_KEY in electron/update-verify.js is still the placeholder. Paste the real public key.');
    }
    const installers = fs.readdirSync(dir).filter((name) => INSTALLER_RE.test(name)).sort();
    if (!installers.length) throw new Error(`No installers found in ${dir}`);

    const written = [];
    for (const name of installers) {
        const filePath = path.join(dir, name);
        const signature = await signFile({ filePath, version, privateKey });
        const check = await verifyUpdateFile({ filePath, version, signature, publicKey });
        if (!check.ok) {
            throw new Error(`Signature for ${name} does not verify against the public key in the app (${check.reason}). `
                + 'UPDATE_SIGNING_KEY and UPDATE_PUBLIC_KEY are not a pair.');
        }
        fs.writeFileSync(`${filePath}.sig`, `${signature}\n`);
        written.push(`${name}.sig`);
    }
    return written;
}

async function main() {
    const args = process.argv.slice(2);
    const tagIndex = args.indexOf('--tag');
    const tag = tagIndex >= 0 ? args[tagIndex + 1] : null;
    const dir = args.find((arg, i) => !arg.startsWith('--') && (tagIndex < 0 || i !== tagIndex + 1));
    if (!dir) throw new Error('Usage: node scripts/sign-update.js <folder> [--tag vX.Y.Z]');

    const { version } = require('../package.json');
    if (tag && tag !== `v${version}`) {
        throw new Error(`Tag ${tag} does not match package.json version ${version} (expected v${version}).`);
    }
    const written = await signDirectory({ dir, version, privateKeyPem: process.env.UPDATE_SIGNING_KEY });
    for (const name of written) console.log(`signed: ${name}`);
}

if (require.main === module) {
    main().catch((error) => {
        console.error(`::error::sign-update: ${error.message}`);
        process.exit(1);
    });
}

module.exports = { signFile, signDirectory, loadPrivateKey };
