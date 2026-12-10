/**
 * Rewrites the Content Security Policy in `index.html` for the hosted (GitHub Pages) build.
 *
 * The hosted build is an offline app. The CSP is the real lock: with `connect-src 'self'`
 * the browser itself blocks fetch, XHR, WebSocket, EventSource and sendBeacon to any other
 * host, whatever the app code does. Styles, fonts and images keep their directives.
 *
 * Pure and free of `import.meta`, because `vite.config.mts` imports it at build time.
 * Invariant: it throws rather than return a page whose CSP it could not lock, so a change
 * to the meta tag fails the build instead of shipping an open policy.
 */

const CSP_META = /(<meta\s+http-equiv="Content-Security-Policy"\s+content=")([^"]*)(")/i;

/** Replaces the `connect-src` directive of one policy string with `connect-src 'self'`. */
export function lockConnectSrc(policy: string): string {
    const directives = policy.split(';').map(d => d.trim()).filter(Boolean);
    const index = directives.findIndex(d => /^connect-src(\s|$)/i.test(d));
    if (index === -1) throw new Error('hosted-csp: the policy has no connect-src directive');
    directives[index] = "connect-src 'self'";
    return directives.join('; ') + ';';
}

/** Returns `html` with the CSP meta tag locked to same-origin connections. */
export function rewriteCspForHosted(html: string): string {
    const match = CSP_META.exec(html);
    if (!match) throw new Error('hosted-csp: no Content-Security-Policy meta tag in index.html');
    const locked = lockConnectSrc(match[2]);
    const out = html.replace(CSP_META, (_all, open: string, _policy: string, close: string) => open + locked + close);
    const check = CSP_META.exec(out);
    if (!check || !/(^|;)\s*connect-src 'self'\s*(;|$)/.test(check[2])) {
        throw new Error('hosted-csp: connect-src is not locked after the rewrite');
    }
    return out;
}
