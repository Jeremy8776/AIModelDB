/**
 * Optional local web server: serves the built app and mirrors the Vite dev
 * proxies so the browser build can reach provider APIs without CORS problems.
 * Not part of the packaged desktop app (Electron proxies requests itself).
 *
 * Binds to 127.0.0.1 by default. Set HOST=0.0.0.0 only on a trusted network:
 * there is no authentication, and the proxies forward whatever API keys the
 * client sends.
 */
import express from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import path from 'path';
import { fileURLToPath } from 'url';
import { createApiProxy } from './api-proxy.js';
import { createRequire } from 'module';
import { registerWebhooks } from './webhooks.js';
import { registerScrape } from './scrape.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);
const { proxyValidationMiddleware, getClientIp } = require('./proxy-middleware.js');

const app = express();
const PORT = process.env.PORT || 5173;
const HOST = process.env.HOST || '127.0.0.1';

// Static assets from dist
const distDir = path.resolve(__dirname, '..', 'dist');
app.use(express.static(distDir));

// Global rate limiting to prevent DOS and resource exhaustion
const globalRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 1000, // per client per window
  standardHeaders: false,
  legacyHeaders: false,
  keyGenerator: req => ipKeyGenerator(getClientIp(req)),
  handler: (req, res) => res.status(429).json({ error: 'Too many requests, please try again later.' }),
});
app.use(globalRateLimiter);

// Webhooks need the raw body, so they register before the JSON parser.
registerWebhooks(app);

// JSON parser for the rest of the app
app.use(express.json({ limit: '1mb' }));
app.use(proxyValidationMiddleware());

// Mirror Vite dev proxies for production
// `credentials` lists the secret headers this upstream expects. Everything else is dropped.
const proxy = (route, target, rewrite, credentials = []) =>
  app.use(route, ...createApiProxy(route, target, rewrite, credentials));

proxy('/aa-api', 'https://artificialanalysis.ai', { to: '/api' }, ['x-api-key']);
proxy('/huggingface-api', 'https://huggingface.co', { to: '/api' }, ['authorization']);
proxy('/huggingface-web', 'https://huggingface.co', { to: '' });
proxy('/github-web', 'https://github.com', { to: '' });
proxy('/aa-web', 'https://artificialanalysis.ai', { to: '' });
proxy('/openai-api', 'https://api.openai.com', { to: '/v1' }, ['authorization']);
proxy('/github-api', 'https://api.github.com', { to: '' }, ['authorization']);

// New data source proxies
proxy('/roboflow-api', 'https://api.roboflow.com', { to: '' }, ['authorization']);
proxy('/kaggle-api', 'https://www.kaggle.com', { to: '/api/v1' }, ['authorization']);
proxy('/tensorart-api', 'https://tensor.art', { to: '/api' });
proxy('/civitai-api', 'https://civitai.com', { to: '/api/v1' }, ['authorization']);
proxy('/runcomfy-api', 'https://runcomfy.com', { to: '' });
proxy('/prompthero-api', 'https://prompthero.com', { to: '' });
proxy('/liblib-api', 'https://www.liblib.ai', { to: '' });
proxy('/shakker-api', 'https://www.shakker.ai', { to: '' });
proxy('/openmodeldb-api', 'https://raw.githubusercontent.com', { to: '' });
proxy('/civitasbay-api', 'https://civitasbay.org', { to: '' });

registerScrape(app);

// SPA fallback
app.get(/.*/, (req, res) => { // Express 5: a bare '*' path no longer parses, so match everything with a regex
  res.sendFile(path.join(distDir, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});
