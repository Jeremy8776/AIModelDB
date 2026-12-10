import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { rewriteCspForHosted } from './src/utils/hostedCsp'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

// index.html carries one CSP for dev and production. The dev server needs any localhost port
// (HTTP and the hot reload websocket). A built app does not: it only talks to Ollama on its
// fixed port. Narrow the policy at build time so the shipped app cannot reach other local services.
const productionCsp = (): Plugin => ({
  name: 'production-csp',
  apply: 'build',
  transformIndexHtml(html) {
    const narrowed = html
      .replace(' http://localhost:* ', ' http://localhost:11434 ')
      .replace(' ws://localhost:* ', ' ')
    if (narrowed.includes('localhost:*')) throw new Error('production-csp: localhost wildcard still in the CSP')
    return narrowed
  },
})

// The GitHub Pages build (VITE_HOSTED=true, set only in .github/workflows/deploy.yml) is an
// offline app. Lock connect-src to 'self' so the browser blocks every API call. Runs after
// production-csp. `src/utils/hosted.ts` reads the same variable for the app code.
const hosted = process.env.VITE_HOSTED === 'true' || process.env.VITE_HOSTED === '1'
const hostedCsp = (): Plugin => ({
  name: 'hosted-csp',
  apply: 'build',
  transformIndexHtml: html => rewriteCspForHosted(html),
})

export default defineConfig({
  plugins: [react(), productionCsp(), ...(hosted ? [hostedCsp()] : [])],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  base: './',
  server: {
    // Use localhost by default for security. Set VITE_HOST=0.0.0.0 to expose to network.
    host: process.env.VITE_HOST || 'localhost',
    port: 5173,
    proxy: {
      '/aa-api': {
        target: 'https://artificialanalysis.ai',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/aa-api/, '/api'),
      },
      '/modelscope-api': {
        target: 'https://modelscope.cn',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/modelscope-api/, ''),
      },

      '/huggingface-api': {
        target: 'https://huggingface.co',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/huggingface-api/, '/api'),
      },
      '/huggingface-web': {
        target: 'https://huggingface.co',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/huggingface-web/, ''),
      },
      '/openai-api': {
        target: 'https://api.openai.com',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/openai-api/, '/v1'),
      },
      '/anthropic-api': {
        target: 'https://api.anthropic.com',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/anthropic-api/, ''),
      },
      '/cohere-api': {
        target: 'https://api.cohere.ai',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/cohere-api/, ''),
      },
      '/google-api': {
        target: 'https://generativelanguage.googleapis.com',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/google-api/, ''),
      },
      '/deepseek-api': {
        target: 'https://api.deepseek.com',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/deepseek-api/, ''),
      },
      '/perplexity-api': {
        target: 'https://api.perplexity.ai',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/perplexity-api/, ''),
      },
      '/openrouter-api': {
        target: 'https://openrouter.ai/api',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/openrouter-api/, ''),
      },
      '/together-api': {
        target: 'https://api.together.xyz',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/together-api/, ''),
      },
      '/stability-api': {
        target: 'https://api.stability.ai',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/stability-api/, ''),
      },
      '/groq-api': {
        target: 'https://api.groq.com',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/groq-api/, ''),
      },
      '/mistral-api': {
        target: 'https://api.mistral.ai',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/mistral-api/, ''),
      },
      '/fireworks-api': {
        target: 'https://api.fireworks.ai',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/fireworks-api/, ''),
      },
      '/ai21-api': {
        target: 'https://api.ai21.com',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/ai21-api/, ''),
      },

      '/github-api': {
        target: 'https://api.github.com',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/github-api/, ''),
      },
      '/civitai-api': {
        target: 'https://civitai.com',
        changeOrigin: true,
        secure: true,
        rewrite: path => path.replace(/^\/civitai-api/, '/api/v1'),
      },

    },
  },
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 1000,
    reportCompressedSize: false, // Disable gzip size reporting to speed up build
    rolldownOptions: {
      output: {
        // Split large dependencies into separate chunks for better caching
        codeSplitting: {
          groups: [
            { name: 'react-vendor', test: /node_modules[\/](react|react-dom|scheduler)[\/]/ },
            { name: 'icons', test: /node_modules[\/]lucide-react[\/]/ },
          ],
        },
      },
    },
  },
})
