/**
 * Text translation for the Electron main process.
 *
 * Uses Google Translate's keyless web endpoint. It is not an official API: it
 * can change or rate-limit without notice, so callers must treat a failure as
 * "keep the original text".
 *
 * Invariants:
 *  - The request goes through safeFetch, pinned to TRANSLATE_HOST. A redirect to
 *    any other host is refused.
 *  - Only the text and the two language codes leave the machine. No key or
 *    cookie is sent.
 *  - The reply is size-capped and must have the expected shape.
 */
const { safeFetch, readCapped } = require('./safe-fetch');

const TRANSLATE_HOST = 'translate.google.com';
const TRANSLATE_URL = `https://${TRANSLATE_HOST}/translate_a/single?client=at&dt=t&dt=rm&dj=1`;
const TIMEOUT_MS = 15000;
const MAX_REPLY_BYTES = 1024 * 1024;

function validateTranslateUrl(rawUrl) {
    const parsed = new URL(String(rawUrl || ''));
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== TRANSLATE_HOST || parsed.username || parsed.password) {
        throw new Error('URL host is not allowed');
    }
    return parsed.toString();
}

/**
 * @param {string} text - Text to translate (the caller checks type and length)
 * @param {string} targetLang - Language code, e.g. "en"
 * @param {{ fetchImpl?: typeof fetch }} [options] - Test seam
 * @returns {Promise<string>} The translated text
 */
async function translateText(text, targetLang = 'en', { fetchImpl } = {}) {
    const response = await safeFetch(TRANSLATE_URL, {
        validate: validateTranslateUrl,
        timeoutMs: TIMEOUT_MS,
        fetchImpl,
        init: {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
            body: new URLSearchParams({ sl: 'auto', tl: targetLang, q: text }).toString(),
        },
    });
    if (!response.ok) throw new Error(`Translation request failed (${response.status})`);

    const reply = JSON.parse((await readCapped(response, MAX_REPLY_BYTES)).toString('utf8'));
    if (!reply || !Array.isArray(reply.sentences)) throw new Error('Translation reply was not understood');
    return reply.sentences
        .filter((s) => s && typeof s.trans === 'string')
        .map((s) => s.trans)
        .join('');
}

module.exports = { translateText, validateTranslateUrl, TRANSLATE_HOST };
