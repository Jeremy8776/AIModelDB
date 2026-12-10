/**
 * Network choke point for the hosted (GitHub Pages) build.
 *
 * The CSP (`connect-src 'self'`, see `hostedCsp.ts`) is the real lock. This guard is defence
 * in depth: it refuses a request in app code before the browser is asked, so no call site
 * can reach an API even if the CSP were loosened by mistake. It wraps the browser's own
 * entry points once, at start-up, so every fetcher, provider call, Ollama check and webhook
 * stream is covered without a check at each call site.
 *
 * Allowed in the hosted build: `data:` and `blob:` URLs (local file import, export, image
 * copy) and same-origin URLs (the app's own static files). Everything else is refused.
 *
 * `main.tsx` installs it only when `isHostedBuild()` is true. Electron and dev never run it.
 */

export class HostedNetworkError extends Error {
    constructor(url: string) {
        super(`Network requests are turned off in the offline web version (${url || 'unknown URL'})`);
        this.name = 'HostedNetworkError';
    }
}

/** True when the hosted build may load `url`. `base` is the page URL, used for relative paths. */
export function isAllowedInHostedBuild(url: string, base: string): boolean {
    try {
        const target = new URL(url, base);
        if (target.protocol === 'data:' || target.protocol === 'blob:') return true;
        return target.origin === new URL(base).origin;
    } catch {
        return false; // unparseable: refuse
    }
}

function urlOf(input: unknown): string {
    if (typeof input === 'string') return input;
    if (input && typeof (input as { url?: unknown }).url === 'string') return (input as { url: string }).url; // Request
    return String(input); // URL
}

interface GuardTarget {
    location?: { href: string };
    fetch?: typeof fetch;
    XMLHttpRequest?: typeof XMLHttpRequest;
    WebSocket?: unknown;
    EventSource?: unknown;
    navigator?: { sendBeacon?: (url: string | URL, data?: BodyInit | null) => boolean };
}

/** A constructor wrapper that throws before the real constructor can open a connection. */
function guardConstructor<T extends new (...args: any[]) => object>(Real: T, base: () => string): T {
    return new Proxy(Real, {
        construct(target, args, newTarget) {
            const url = urlOf(args[0]);
            if (!isAllowedInHostedBuild(url, base())) throw new HostedNetworkError(url);
            return Reflect.construct(target, args, newTarget);
        },
    });
}

/**
 * Wraps fetch, XMLHttpRequest, WebSocket, EventSource and sendBeacon on `target`.
 * Call once. Calling it again would only wrap the wrappers, which still refuse.
 */
export function installHostedNetworkGuard(target: GuardTarget = globalThis as unknown as GuardTarget): void {
    const base = () => target.location?.href ?? 'http://localhost/';
    const allowed = (url: string) => isAllowedInHostedBuild(url, base());

    const realFetch = target.fetch;
    if (realFetch) {
        target.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
            const url = urlOf(input);
            if (!allowed(url)) return Promise.reject(new HostedNetworkError(url));
            return realFetch.call(target, input, init);
        }) as typeof fetch;
    }

    const xhrProto = target.XMLHttpRequest?.prototype;
    if (xhrProto) {
        const realOpen = xhrProto.open;
        xhrProto.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
            if (!allowed(urlOf(url))) throw new HostedNetworkError(urlOf(url));
            return (realOpen as (...args: unknown[]) => void).call(this, method, url, ...rest);
        } as typeof xhrProto.open;
    }

    if (typeof target.WebSocket === 'function') target.WebSocket = guardConstructor(target.WebSocket as typeof WebSocket, base);
    if (typeof target.EventSource === 'function') target.EventSource = guardConstructor(target.EventSource as typeof EventSource, base);

    const nav = target.navigator;
    if (nav && typeof nav.sendBeacon === 'function') {
        const realBeacon = nav.sendBeacon;
        const guarded = (url: string | URL, data?: BodyInit | null) =>
            allowed(urlOf(url)) ? realBeacon.call(nav, url, data) : false;
        try {
            Object.defineProperty(nav, 'sendBeacon', { value: guarded, configurable: true, writable: true });
        } catch {
            // A locked navigator cannot be patched. The CSP still blocks the beacon.
        }
    }
}
