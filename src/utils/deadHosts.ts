/**
 * Server addresses of services that closed, and that the registries still list.
 *
 * Smithery stopped server.smithery.ai and run.tools on 31/10/2026 (smithery.ai/future).
 */
const DEAD_HOSTS = ['server.smithery.ai', 'run.tools'];

export function isDeadEndpoint(url: string | null | undefined): boolean {
    if (!url) return false;
    try {
        const { hostname } = new URL(url);
        return DEAD_HOSTS.some(host => hostname === host || hostname.endsWith(`.${host}`));
    } catch {
        return false; // a template such as https://{tenant}.example.com is not a closed address
    }
}
