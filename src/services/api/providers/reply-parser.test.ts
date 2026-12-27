import { describe, expect, it } from 'vitest';
import { parseProviderReply } from './reply-parser';
import type { ProviderProtocol } from './request-builder';

const google = (finishReason: string) => ({ candidates: [{ content: { parts: [{ text: 'hmm', thought: true }, { text: 'answer' }] }, finishReason }] });
const REPLIES: [ProviderProtocol, unknown, unknown][] = [
    ['openai', { choices: [{ message: { content: 'answer' }, finish_reason: 'stop' }] }, { choices: [{ message: { content: 'answer' }, finish_reason: 'length' }] }],
    ['anthropic',
        { content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'answer' }], stop_reason: 'end_turn' },
        { content: [{ type: 'text', text: 'answer' }], stop_reason: 'max_tokens' }],
    ['google', google('STOP'), google('MAX_TOKENS')],
    ['cohere',
        { message: { content: [{ type: 'thinking', thinking: 'hmm' }, { type: 'text', text: 'answer' }] }, finish_reason: 'COMPLETE' },
        { message: { content: [{ type: 'text', text: 'answer' }] }, finish_reason: 'MAX_TOKENS' }],
    ['ollama', { message: { content: 'answer' }, done_reason: 'stop' }, { message: { content: 'answer' }, done_reason: 'length' }],
];

describe('parseProviderReply', () => {
    it.each(REPLIES)('%s: reads the answer and notices a cut-off one', (protocol, whole, cut) => {
        expect(parseProviderReply(protocol, whole)).toEqual({ text: 'answer', truncated: false, refused: false });
        expect(parseProviderReply(protocol, cut)).toEqual({ text: 'answer', truncated: true, refused: false });
    });

    it.each(REPLIES)('%s: reads junk as an empty answer', protocol => {
        for (const junk of [null, undefined, 'text', [], { choices: 'x', content: 5, candidates: [null], message: 1 }]) {
            expect(parseProviderReply(protocol, junk)).toMatchObject({ text: '', truncated: false });
        }
    });

    it('notices refusals and errors sent as a success', () => {
        expect(parseProviderReply('anthropic', { content: [], stop_reason: 'refusal' }).refused).toBe(true);
        expect(parseProviderReply('google', { promptFeedback: { blockReason: 'SAFETY' } }).refused).toBe(true);
        expect(parseProviderReply('openai', { choices: [{ message: { refusal: 'no' } }] }).refused).toBe(true);
        expect(parseProviderReply('openai', { error: { message: 'busy', code: 502 } }).error).toEqual({ message: 'busy', status: 502 });
    });
});
