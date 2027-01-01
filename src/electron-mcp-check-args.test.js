import { describe, expect, it, vi } from 'vitest';
import { checkArgs } from '../electron/mcp/check-args.js';
import { handleMessage } from '../electron/mcp/protocol.js';
import { TOOLS, WRITE_TOOLS } from '../electron/mcp/tools.js';

const tool = (name) => TOOLS.find(t => t.name === name);
const check = (name, args) => checkArgs(tool(name), args);

describe('arguments of read tools', () => {
    it('refuses an unknown argument and names the allowed ones', () => {
        expect(() => check('search_models', { max_price: 1 })).toThrow(/no argument "max_price".*max_input_price/);
        expect(() => check('db_stats', { x: 1 })).toThrow(/takes no arguments/);
    });

    it('refuses an unknown value and lists the allowed ones', () => {
        expect(() => check('search_models', { domain: 'Language' })).toThrow(/domain cannot be "Language".*"LLM"/);
        expect(() => check('search_models', { commercial_use: 'maybe' })).toThrow(/true or false/);
        expect(() => check('search_models', { min_downloads: 'many' })).toThrow(/must be a number/);
        expect(() => check('search_models', { capabilities: ['tools', 'vision'] })).toThrow(/"structured"/);
    });

    it('corrects a value whose meaning is clear', () => {
        expect(check('search_models', { domain: 'llm', commercial_use: 'true', limit: 9999, min_context: '200k', capabilities: 'Tools', provider: '', source: null }))
            .toEqual({ domain: 'LLM', commercial_use: true, limit: 200, min_context: 200000, capabilities: ['tools'] });
    });

    it('every read tool says that it takes no other arguments', () => {
        for (const t of TOOLS.filter(t => !WRITE_TOOLS.has(t.name))) expect(t.inputSchema.additionalProperties, t.name).toBe(false);
    });

    it('an agent gets the message as a tool error, and the call does not run', async () => {
        const callTool = vi.fn();
        const ctx = { serverInfo: { name: 'x', version: '1' }, tools: TOOLS, callTool };
        const answer = await handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search_skills', arguments: { kind: 'skill' } } }, ctx);
        expect(answer.result.isError).toBe(true);
        expect(answer.result.content[0].text).toMatch(/no argument "kind"/);
        expect(callTool).not.toHaveBeenCalled();
    });
});
