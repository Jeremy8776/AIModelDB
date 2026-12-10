/**
 * One upstream API proxy route for the optional local web server.
 *
 * `createApiProxy` returns the two middlewares for a route, mounted with
 * `app.use(route, ...createApiProxy(route, target, rewrite, credentials))`.
 *
 * Invariants:
 *  - Only the credential headers listed for the route reach the upstream;
 *    every other secret header is dropped before the proxy copies headers.
 *  - Headers are changed in the first middleware, never in a proxy hook: with
 *    followRedirects the outgoing request is already flushed when the hook
 *    runs, so setHeader() there throws and kills the process.
 *  - Routes that forward a credential a redirect would replay do not follow
 *    redirects.
 *  - The rewrite sees the path WITHOUT the mount prefix ("/models", not
 *    "/aa-api/models"), so the upstream path is `rewrite.to` + that path.
 *    Query strings are kept, and never logged.
 */
import { createProxyMiddleware } from 'http-proxy-middleware';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { stripCredentialHeaders, canFollowRedirects } = require('./proxy-middleware.js');

export const PROXY_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

/** A path that is safe to log: the query string can hold API keys. */
export function redactPath(rawPath) {
  let logPath = rawPath || '';
  try {
    const parsedPath = new URL(logPath, 'http://localhost');
    logPath = parsedPath.pathname + (parsedPath.search ? '?<redacted>' : '');
  } catch (e) {
    logPath = logPath.split('?')[0] + (logPath.includes('?') ? '?<redacted>' : '');
  }
  return logPath;
}

/**
 * @param {string} route - Mount path, used in logs and error bodies
 * @param {string} target - Upstream origin
 * @param {{ to: string } | undefined} rewrite - `to` is put in front of the path after the mount prefix
 * @param {string[]} credentials - Secret headers this upstream expects
 */
export function createApiProxy(route, target, rewrite, credentials = []) {
  const prepareHeaders = (req, res, next) => {
    stripCredentialHeaders(req.headers, credentials);
    req.headers['user-agent'] = PROXY_USER_AGENT;
    if (req.method === 'POST') req.headers['content-type'] = 'application/json';
    next();
  };

  const proxy = createProxyMiddleware({
    target,
    changeOrigin: true,
    secure: true,
    timeout: 60000,
    proxyTimeout: 60000,
    // A redirect would replay x-api-key style headers to the new host, so those routes do not follow.
    followRedirects: canFollowRedirects(credentials),
    pathRewrite: rewrite ? pathStr => `${rewrite.to}${pathStr}` : undefined,
    on: {
      proxyReq: (proxyReq, req) => {
        console.log(`[Proxy] ${req.method} ${route} -> ${target}${redactPath(proxyReq.path || req.url)}`);
      },
      error: (err, req, res) => {
        try {
          console.error(`[Proxy Error] ${route}:`, err.code || err.message);
          // On a WebSocket upgrade `res` is a socket, with no headers to write.
          if (typeof res.writeHead === 'function' && !res.headersSent) {
            res.writeHead(504, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                error: 'proxy_error',
                code: err.code,
                message: `Proxy connection failed: ${err.message}`,
                route: route,
              })
            );
          }
        } catch (e) {
          console.error('[Proxy Error Handler Failed]:', e);
        }
      },
    },
  });

  return [prepareHeaders, proxy];
}
