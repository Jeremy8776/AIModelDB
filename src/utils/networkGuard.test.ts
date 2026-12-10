import { describe, expect, it, vi } from 'vitest';
import { HostedNetworkError, installHostedNetworkGuard, isAllowedInHostedBuild } from './networkGuard';

const PAGE = 'https://jeremy8776.github.io/AIModelDB/';

describe('isAllowedInHostedBuild', () => {
    it('allows data, blob and same-origin URLs', () => {
        expect(isAllowedInHostedBuild('data:application/json;base64,e30=', PAGE)).toBe(true);
        expect(isAllowedInHostedBuild('blob:https://jeremy8776.github.io/1234', PAGE)).toBe(true);
        expect(isAllowedInHostedBuild('./assets/index.js', PAGE)).toBe(true);
        expect(isAllowedInHostedBuild('https://jeremy8776.github.io/AIModelDB/site.webmanifest', PAGE)).toBe(true);
    });

    it('refuses every other host, including local services', () => {
        expect(isAllowedInHostedBuild('https://api.openai.com/v1/models', PAGE)).toBe(false);
        expect(isAllowedInHostedBuild('https://huggingface.co/api/models', PAGE)).toBe(false);
        expect(isAllowedInHostedBuild('https://api.github.com/repos/a/b', PAGE)).toBe(false);
        expect(isAllowedInHostedBuild('http://127.0.0.1:11434/api/tags', PAGE)).toBe(false);
        expect(isAllowedInHostedBuild('http://localhost:11434/v1/models', PAGE)).toBe(false);
        expect(isAllowedInHostedBuild('wss://example.com/socket', PAGE)).toBe(false);
        expect(isAllowedInHostedBuild('//evil.example/x', PAGE)).toBe(false);
    });

    it('refuses a URL it cannot parse', () => {
        expect(isAllowedInHostedBuild('http://', PAGE)).toBe(false);
    });
});

function makeTarget() {
    const realFetch = vi.fn(async () => new Response('ok'));
    const xhrOpen = vi.fn();
    class FakeXhr { open(..._args: unknown[]) { xhrOpen(..._args); } }
    const socketOpened = vi.fn();
    class FakeSocket { constructor(url: string) { socketOpened(url); } }
    const streamOpened = vi.fn();
    class FakeStream { constructor(url: string) { streamOpened(url); } }
    const realBeacon = vi.fn(() => true);
    const target = {
        location: { href: PAGE },
        fetch: realFetch as unknown as typeof fetch,
        XMLHttpRequest: FakeXhr as unknown as typeof XMLHttpRequest,
        WebSocket: FakeSocket as unknown,
        EventSource: FakeStream as unknown,
        navigator: { sendBeacon: realBeacon as (url: string | URL) => boolean },
    };
    installHostedNetworkGuard(target);
    return { target, realFetch, xhrOpen, socketOpened, streamOpened, realBeacon };
}

describe('installHostedNetworkGuard', () => {
    it('rejects a cross-origin fetch before the real fetch is called', async () => {
        const { target, realFetch } = makeTarget();
        await expect(target.fetch('https://api.openai.com/v1/models')).rejects.toBeInstanceOf(HostedNetworkError);
        await expect(target.fetch(new URL('http://127.0.0.1:11434/api/tags'))).rejects.toBeInstanceOf(HostedNetworkError);
        await expect(target.fetch(new Request('https://api.github.com/repos/a/b'))).rejects.toBeInstanceOf(HostedNetworkError);
        expect(realFetch).not.toHaveBeenCalled();
    });

    it('passes data, blob and same-origin fetches through', async () => {
        const { target, realFetch } = makeTarget();
        await target.fetch('data:text/plain,hello');
        await target.fetch('./locales/en.json');
        expect(realFetch).toHaveBeenCalledTimes(2);
    });

    it('refuses XMLHttpRequest.open to another host', () => {
        const { target, xhrOpen } = makeTarget();
        const xhr = new target.XMLHttpRequest();
        expect(() => xhr.open('GET', 'https://civitai.com/api/v1/models')).toThrow(HostedNetworkError);
        expect(xhrOpen).not.toHaveBeenCalled();
        xhr.open('GET', './favicon.svg');
        expect(xhrOpen).toHaveBeenCalledTimes(1);
    });

    it('refuses WebSocket and EventSource to another host before they connect', () => {
        const { target, socketOpened, streamOpened } = makeTarget();
        const Socket = target.WebSocket as new (url: string) => object;
        const Stream = target.EventSource as new (url: string) => object;
        expect(() => new Socket('wss://example.com/socket')).toThrow(HostedNetworkError);
        expect(() => new Stream('https://example.com/stream')).toThrow(HostedNetworkError);
        expect(socketOpened).not.toHaveBeenCalled();
        expect(streamOpened).not.toHaveBeenCalled();
        expect(new Stream('./events')).toBeInstanceOf(Stream);
        expect(streamOpened).toHaveBeenCalledWith('./events');
    });

    it('drops a beacon to another host', () => {
        const { target, realBeacon } = makeTarget();
        expect(target.navigator.sendBeacon('https://example.com/collect')).toBe(false);
        expect(realBeacon).not.toHaveBeenCalled();
    });
});
