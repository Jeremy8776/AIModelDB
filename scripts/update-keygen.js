#!/usr/bin/env node
/**
 * Generate the Ed25519 key pair used to sign app updates. Run it once.
 *
 *   node scripts/update-keygen.js C:\Users\you\keys\aimodeldb-update.pem
 *
 * - The PRIVATE key is written to the path you give. It must be outside this repository.
 *   It is never printed and never read back. Add its contents as the GitHub Actions secret
 *   UPDATE_SIGNING_KEY, then store the file somewhere safe and offline.
 * - The PUBLIC key is printed. Paste it into UPDATE_PUBLIC_KEY in electron/update-verify.js.
 *
 * The script refuses to overwrite an existing file, so it cannot destroy a key in use.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function fail(message) {
    console.error(`update-keygen: ${message}`);
    process.exit(1);
}

const target = process.argv[2];
if (!target) fail('give the output path for the private key, for example ..\\keys\\aimodeldb-update.pem');

const repoRoot = path.resolve(__dirname, '..');
const outPath = path.resolve(target);
const relative = path.relative(repoRoot, outPath);
if (!relative.startsWith('..') && !path.isAbsolute(relative)) {
    fail('the private key must be written outside the repository');
}
if (!fs.existsSync(path.dirname(outPath))) fail(`folder does not exist: ${path.dirname(outPath)}`);

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
try {
    // 'wx' fails if the file exists. Mode 600 keeps other users out on macOS and Linux.
    fs.writeFileSync(outPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { flag: 'wx', mode: 0o600 });
} catch (error) {
    fail(error.code === 'EEXIST' ? `refusing to overwrite ${outPath}` : `could not write the private key (${error.code})`);
}

console.log(`Private key written to: ${outPath}`);
console.log('Public key (paste into UPDATE_PUBLIC_KEY in electron/update-verify.js):');
console.log(publicKey.export({ type: 'spki', format: 'der' }).toString('base64'));
