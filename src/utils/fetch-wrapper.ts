/**
 * Plain fetch behind the global rate limiter, for callers outside Electron's proxy.
 */

import { globalRateLimiter } from '../services/rateLimiter';

export async function fetchWrapper(url: string, options?: RequestInit): Promise<Response> {
    await globalRateLimiter.waitForSlot();
    return fetch(url, options);
}
