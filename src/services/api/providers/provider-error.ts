/**
 * One error type for every failed AI provider call, so callers act on `kind` and never on
 * the wording of a message.
 *
 * `message` is English, for logs. The UI translates `providerErrors.<kind>` and uses
 * PROVIDER_ERROR_TEXT as the default text.
 */
export const PROVIDER_ERROR_TEXT = {
    'no-key': 'No API key is saved for {{provider}}. Add one in Settings, API configuration.',
    'no-model': 'No model is chosen for {{provider}}. Choose one in Settings, API configuration.',
    'no-base-url': 'No base URL is saved for {{provider}}. Add one in Settings, API configuration.',
    'model-missing': '{{provider}} does not offer the model "{{model}}". Choose another one in Settings, API configuration.',
    'blocked-host': 'The address of {{provider}} is not approved yet. Approve it in Settings, API configuration.',
    auth: '{{provider}} did not accept the API key. Check it in Settings, API configuration.',
    forbidden: 'This API key may not use the chosen {{provider}} model.',
    payment: 'The {{provider}} account has no credit left. Check its billing page.',
    'rate-limit': '{{provider}} is limiting requests. Wait a while, then try again.',
    timeout: '{{provider}} did not answer in time.',
    network: '{{provider}} could not be reached.',
    server: '{{provider}} had a problem on its side. Try again later.',
    refused: '{{provider}} declined to answer.',
    truncated: 'The answer from {{provider}} was cut off.',
    'bad-reply': '{{provider}} sent an answer that could not be read.',
    http: '{{provider}} refused the request.',
} as const;

export type ProviderErrorKind = keyof typeof PROVIDER_ERROR_TEXT;

/** Trying again, with this or any other record, cannot help until the user changes something. */
const NEEDS_USER = new Set<ProviderErrorKind>([
    'no-key', 'no-model', 'no-base-url', 'model-missing', 'blocked-host', 'auth', 'forbidden', 'payment',
]);
const TEMPORARY = new Set<ProviderErrorKind>(['rate-limit', 'timeout', 'network', 'server']);

interface ProviderErrorInfo {
    provider: string;
    model?: string;
    status?: number;
    /** Seconds the provider asked us to wait. */
    retryAfter?: number;
    /** Short text from the provider. The main process has already removed secrets from it. */
    detail?: string;
}

export class ProviderError extends Error {
    readonly kind: ProviderErrorKind;
    readonly info: ProviderErrorInfo;

    constructor(kind: ProviderErrorKind, info: ProviderErrorInfo) {
        const text = PROVIDER_ERROR_TEXT[kind]
            .replace('{{provider}}', info.provider)
            .replace('{{model}}', info.model ?? '');
        super([text, info.status && `(HTTP ${info.status})`, info.detail].filter(Boolean).join(' '));
        this.name = 'ProviderError';
        this.kind = kind;
        this.info = info;
    }

    get needsUser(): boolean { return NEEDS_USER.has(this.kind); }
    get temporary(): boolean { return TEMPORARY.has(this.kind); }
}

const MODEL_GONE = /(not.?found|not exist|invalid model|unknown model|decommission|removed|retired|no longer)/i;
const OUT_OF_CREDIT = /insufficient[_ ](quota|balance|credit)|credit balance|billing/i;

/** The kind for an HTTP error status. `body` is the start of the provider's error text. */
export function kindFromStatus(status: number, body = ''): ProviderErrorKind {
    if (OUT_OF_CREDIT.test(body) && [400, 402, 403, 429].includes(status)) return 'payment';
    if ((status === 400 || status === 404) && /model/i.test(body) && MODEL_GONE.test(body)) return 'model-missing';
    if (status === 400 && /api[ _]key/i.test(body)) return 'auth'; // Google answers 400 for a bad key
    if (status === 401) return 'auth';
    if (status === 402) return 'payment';
    if (status === 403) return 'forbidden';
    if (status === 429) return 'rate-limit';
    if (status === 408) return 'timeout';
    return status >= 500 ? 'server' : 'http';
}

/** The kind for a call that never got an HTTP answer, from the main process's error text. */
export function kindFromMessage(message: string): ProviderErrorKind {
    if (/tim(ed|e)[ -]?out/i.test(message)) return 'timeout'; // "timed out", "timeout", "time out"
    if (/host is not allowed|protocol is not allowed|not a valid URL|invalid url|redirect to another address/i.test(message)) return 'blocked-host';
    return 'network';
}
