/** User-approved AI hosts: what may be asked for, how it is asked, stored, matched and removed. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { approvableOrigin, redirectValidator, validateImageUrl, validateImportUrl, validateProxyRequest } from '../electron/security.js';
import { isNeverApprovableAddress } from '../electron/net-guard.js';
import { createCustomOrigins, registerCustomOriginHandlers } from '../electron/custom-origins.js';

const LM_STUDIO = 'http://localhost:1234';
const approvedOnly = (...origins) => ({ isApproved: (origin) => origins.includes(origin) });

// Link-local and metadata addresses, written in the ways a URL can carry them.
const NEVER = [
    'http://169.254.169.254/latest/meta-data', 'https://169.254.1.1/', 'http://2852039166/', 'http://0xa9fea9fe/',
    'http://[fe80::1]/', 'http://[fd00:ec2::254]/', 'http://[fd20:ce::254]/', 'http://[::ffff:169.254.169.254]/',
    'http://[::ffff:a9fe:a9fe]/', 'http://[64:ff9b::a9fe:a9fe]/', 'http://[2002:a9fe:a9fe::]/', 'http://[::a9fe:a9fe]/',
    'http://metadata.google.internal/', 'http://metadata.google.internal./', 'http://100.100.100.200/',
    'http://168.63.129.16/', 'http://0.0.0.0:11434/', 'http://[::]:11434/', 'http://224.0.0.1/', 'http://255.255.255.255/',
    'http://[ff02::1]/',
];

describe('approvableOrigin', () => {
    it('gives the exact origin, for private and plain http addresses too', () => {
        expect(approvableOrigin('https://llm.example.com/v1')).toBe('https://llm.example.com');
        expect(approvableOrigin('http://LOCALHOST:1234/v1/models?x=1')).toBe(LM_STUDIO);
        expect(approvableOrigin('http://192.168.1.20:11434')).toBe('http://192.168.1.20:11434');
        expect(approvableOrigin('http://[::1]:8080/')).toBe('http://[::1]:8080');
    });

    it('never accepts link-local or cloud metadata addresses, in any spelling', () => {
        for (const url of NEVER) expect(() => approvableOrigin(url), url).toThrow(/not allowed/);
    });

    it('refuses other schemes, credentials and text that is not a URL', () => {
        for (const url of ['file:///etc/passwd', 'ftp://host/', 'javascript:alert(1)', 'http://user:pw@host:1/', 'llm.example.com', '', null, undefined, {}]) {
            expect(() => approvableOrigin(url), String(url)).toThrow();
        }
    });

    it('judges resolved addresses by the same rule', () => {
        for (const address of ['127.0.0.1', '10.0.0.4', '192.168.1.20', '::1', 'fd12:3456::1', '8.8.8.8']) expect(isNeverApprovableAddress(address), address).toBe(false);
        for (const address of ['169.254.169.254', 'fe80::1', 'fd00:ec2::254', 'nonsense']) expect(isNeverApprovableAddress(address), address).toBe(true);
    });
});

describe('proxy validation with approved origins', () => {
    const rule = approvedOnly(LM_STUDIO, 'https://llm.example.com');
    const sent = (url, headers) => validateProxyRequest({ url, headers }, rule).headers;

    it('sends extra headers to an approved origin only', () => {
        const headers = { Authorization: 'Bearer x', 'X-Custom-Auth': ' secret ', Organization: 'my-org' };
        expect(sent(`${LM_STUDIO}/v1/models`, headers)).toEqual({ Authorization: 'Bearer x', 'X-Custom-Auth': 'secret', Organization: 'my-org' });
        for (const url of ['https://api.openai.com/v1/models', 'http://localhost:11434/api/tags']) {
            expect(sent(url, headers), url).toEqual({ Authorization: 'Bearer x' });
        }
    });

    it('never sends headers that control the connection or the identity of the request', () => {
        const blocked = [
            'Host', 'Content-Length', 'Connection', 'Transfer-Encoding', 'Upgrade', 'TE', 'Trailer', 'Keep-Alive', 'Expect',
            'Cookie', 'Origin', 'Referer', 'Proxy-Authorization', 'proxy-x', 'Sec-Fetch-Site', 'SEC-X', 'X-HTTP-Method-Override',
        ];
        const headers = Object.fromEntries(blocked.map((name) => [name, 'x']));
        for (const url of [LM_STUDIO, 'https://api.openai.com/', 'http://localhost:11434/']) expect(sent(url, headers), url).toEqual({});
    });

    it('leaves out bad names, bad values and headers over the limit', () => {
        const bad = {
            '': 'x', 'X Space': 'x', 'X:Colon': 'x', 'X-Line\r\nHost': 'x', ['X'.repeat(101)]: 'x',
            'X-Break': 'a\r\nHost: evil', 'X-Newline': 'a\nb', 'X-Null': 'a\0b', 'X-Wide': 'a\u2026', 'X-Long': 'a'.repeat(8193),
            'X-Number': 1, 'X-List': ['a'], 'X-None': null, Authorization: 'Bearer a\nb',
        };
        expect(sent(LM_STUDIO, { ...bad, 'X-Good': 'yes' })).toEqual({ 'X-Good': 'yes' });
        const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`X-${i}`, 'x']));
        expect(Object.keys(sent(LM_STUDIO, { ...many, Authorization: 'Bearer x' }))).toHaveLength(21);
    });

    it('allows only the exact approved origin', () => {
        expect(validateProxyRequest({ url: `${LM_STUDIO}/v1/models` }, rule)).toMatchObject({ url: `${LM_STUDIO}/v1/models`, scope: 'custom' });
        for (const url of [
            'http://localhost:1235/', 'https://localhost:1234/', 'http://127.0.0.1:1234/', 'http://llm.example.com/',
            'https://llm.example.com:8443/', 'https://evil.llm.example.com/', 'https://llm.example.com.evil.net/', 'https://example.com/',
            'http://user:pw@localhost:1234/',
        ]) {
            expect(() => validateProxyRequest({ url }, rule), url).toThrow(/not allowed/);
        }
    });

    it('refuses the same address with no approval', () => {
        expect(() => validateProxyRequest({ url: `${LM_STUDIO}/v1/models` })).toThrow(/not allowed/);
    });

    it('refuses a metadata address even if the approved list claims it', () => {
        expect(() => validateProxyRequest({ url: 'http://169.254.169.254/latest' }, { isApproved: () => true })).toThrow(/not allowed/);
    });

    it('does not open the image and import routes', () => {
        for (const check of [validateImageUrl, validateImportUrl]) expect(() => check(`${LM_STUDIO}/x`)).toThrow(/not allowed/);
        expect(() => validateImageUrl('https://llm.example.com/x.png')).toThrow(/not allowed/);
    });

    it('keeps redirects inside the approved origin, and fixed hosts away from approved ones', () => {
        const custom = redirectValidator(validateProxyRequest({ url: `${LM_STUDIO}/a` }, rule), rule);
        expect(custom(`${LM_STUDIO}/b`)).toBe(`${LM_STUDIO}/b`);
        for (const url of ['https://llm.example.com/', 'https://huggingface.co/', 'http://localhost:11434/', 'http://localhost:9/']) {
            expect(() => custom(url), url).toThrow(/not allowed/);
        }
        const fixed = redirectValidator(validateProxyRequest({ url: 'https://github.com/a' }, rule), rule);
        expect(fixed('https://huggingface.co/b')).toBe('https://huggingface.co/b');
        for (const url of [`${LM_STUDIO}/b`, 'http://localhost:11434/api/tags']) expect(() => fixed(url), url).toThrow(/not allowed/);
    });
});

describe('approved origin list', () => {
    let dir;
    beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aimdb-origins-')); });
    afterEach(() => { vi.restoreAllMocks(); fs.rmSync(dir, { recursive: true, force: true }); });

    const file = () => path.join(dir, 'custom-origins.json');
    const make = ({ response = 1, win = { isDestroyed: () => false } } = {}) => {
        const dialog = { showMessageBox: vi.fn(async () => ({ response })) };
        return { dialog, origins: createCustomOrigins({ app: { getPath: () => dir }, dialog, getMainWindow: () => win }) };
    };

    it('asks in a native dialog that names the origin, with Deny as the default', async () => {
        const { dialog, origins } = make();
        expect(await origins.approve(`${LM_STUDIO}/v1`)).toEqual({ approved: true, origin: LM_STUDIO });
        const options = dialog.showMessageBox.mock.calls[0][1];
        expect(options.message).toContain(LM_STUDIO);
        expect(options.buttons[options.defaultId]).toBe('Deny');
        expect(options.buttons[options.cancelId]).toBe('Deny');
        expect(options.detail).toContain('not encrypted');
        expect(origins.isApproved(LM_STUDIO)).toBe(true);
        expect(make().origins.list()).toEqual([LM_STUDIO]); // survives a restart
    });

    it('adds nothing on Deny, or with no window to ask in', async () => {
        for (const setup of [make({ response: 0 }), make({ win: null })]) {
            expect(await setup.origins.approve(LM_STUDIO)).toMatchObject({ approved: false });
            expect(setup.origins.list()).toEqual([]);
        }
        expect(fs.existsSync(file())).toBe(false);
    });

    it('never shows a dialog for an address that cannot be approved', async () => {
        const { dialog, origins } = make();
        for (const url of [...NEVER, 'file:///x', 'nope']) expect(await origins.approve(url), url).toMatchObject({ approved: false });
        expect(dialog.showMessageBox).not.toHaveBeenCalled();
    });

    it('does not ask again for an address that already works, and stores no fixed host', async () => {
        const { dialog, origins } = make();
        await origins.approve(LM_STUDIO);
        await origins.approve(`${LM_STUDIO}/other`);
        expect(await origins.approve('https://api.openai.com/v1')).toMatchObject({ approved: true });
        expect(dialog.showMessageBox).toHaveBeenCalledTimes(1);
        expect(origins.list()).toEqual([LM_STUDIO]);
    });

    it('asks one question at a time', async () => {
        const { dialog, origins } = make();
        let answer;
        dialog.showMessageBox.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
        const first = origins.approve(LM_STUDIO);
        expect(await origins.approve('https://llm.example.com')).toMatchObject({ approved: false, error: expect.stringMatching(/waiting/) });
        answer({ response: 1 });
        expect(await first).toMatchObject({ approved: true });
        expect(dialog.showMessageBox).toHaveBeenCalledTimes(1);
    });

    it('removes an address at once', async () => {
        const { origins } = make();
        await origins.approve(LM_STUDIO);
        expect(origins.remove(LM_STUDIO)).toEqual([]);
        expect(origins.isApproved(LM_STUDIO)).toBe(false);
        expect(make().origins.list()).toEqual([]);
    });

    it('drops saved entries that are not plain, allowed origins, and treats a damaged file as empty', () => {
        fs.writeFileSync(file(), JSON.stringify({ origins: [LM_STUDIO, `${LM_STUDIO}/v1`, 'http://169.254.169.254', '*', 7, 'https://ok.example'] }));
        expect(make().origins.list()).toEqual([LM_STUDIO, 'https://ok.example']);
        fs.writeFileSync(file(), '{"origins": ["http://loc');
        expect(make().origins.list()).toEqual([]);
        expect(fs.existsSync(`${file()}.corrupt`)).toBe(true);
    });

    it('answers only our own page over IPC', async () => {
        const handlers = new Map();
        const { dialog, origins } = make();
        let trusted = false;
        registerCustomOriginHandlers({ ipcMain: { handle: (name, fn) => handlers.set(name, fn) }, isTrusted: () => trusted, customOrigins: origins });
        expect(await handlers.get('custom-origins-approve')({}, LM_STUDIO)).toMatchObject({ approved: false });
        expect(dialog.showMessageBox).not.toHaveBeenCalled();
        trusted = true;
        await handlers.get('custom-origins-approve')({}, LM_STUDIO);
        expect(handlers.get('custom-origins-list')({})).toEqual([LM_STUDIO]);
        trusted = false;
        expect(handlers.get('custom-origins-list')({})).toEqual([]);
        expect(handlers.get('custom-origins-remove')({}, LM_STUDIO)).toEqual([]);
        expect(origins.list()).toEqual([LM_STUDIO]);
    });
});
