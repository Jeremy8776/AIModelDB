import { expect, it } from 'vitest';
import { isDeadEndpoint } from './deadHosts';

it.each([
    ['https://server.smithery.ai/@acme/search/mcp', true],
    ['https://search--acme.run.tools', true],
    ['https://mcp.example.com/run.tools', false],
    ['https://notrun.tools/mcp', false],
    ['https://{tenant}.example.com/mcp', false],
    [null, false],
])('%s is closed: %s', (url, dead) => {
    expect(isDeadEndpoint(url)).toBe(dead);
});
