/**
 * The hosted build flag.
 *
 * The GitHub Pages build is an offline app: it must not call any API. That build sets
 * `VITE_HOSTED=true` (see `.github/workflows/deploy.yml`). Electron, `npm run dev` and
 * `npm run serve` never set it, so they behave as before.
 *
 * Invariant: this is the only module that reads the flag from `import.meta.env`.
 * Everything else calls `isHostedBuild()`.
 */

/** Where the hosted notice sends people who want sync, validation and API features. */
export const DESKTOP_DOWNLOAD_URL = 'https://github.com/Jeremy8776/AIModelDB/releases';

/** Pure reader, so tests can pass any env object. Only the exact strings 'true' and '1' turn it on. */
export function readHostedFlag(env: { VITE_HOSTED?: string } | undefined): boolean {
    const value = env?.VITE_HOSTED;
    return value === 'true' || value === '1';
}

/** True only in the hosted (GitHub Pages) build. */
export function isHostedBuild(): boolean {
    return readHostedFlag(import.meta.env);
}
