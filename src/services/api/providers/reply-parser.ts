/**
 * Reads the answer text out of a provider's reply, and whether it is complete.
 *
 * `protocol` must be the one the request was built with. A reply is untrusted: anything
 * missing or of the wrong type reads as an empty answer, never as an exception.
 */
import type { ProviderProtocol } from "./request-builder";

export interface ProviderReply {
    text: string;
    /** The model ran out of output tokens, so the end is missing. */
    truncated: boolean;
    /** The provider declined to answer, or a filter stopped the answer. */
    refused: boolean;
    /** An error sent with a success status (OpenRouter and Ollama do this). */
    error?: { message: string; status?: number };
}

type Json = Record<string, unknown>;
const obj = (value: unknown): Json => (value && typeof value === 'object' ? value as Json : {});
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.map(obj) : []);
const str = (value: unknown): string => (typeof value === 'string' ? value : '');

const GOOGLE_REFUSALS = new Set(['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII']);

function errorIn(value: unknown): ProviderReply['error'] {
    if (typeof value === 'string') return { message: value };
    const { message, code } = obj(value);
    return { message: str(message), status: typeof code === 'number' ? code : undefined };
}

export function parseProviderReply(protocol: ProviderProtocol, data: unknown): ProviderReply {
    const body = obj(data);
    const reply = (text: string, reason: unknown, cutOff: string[], refusals: string[], refused = false): ProviderReply => ({
        text,
        truncated: cutOff.includes(str(reason)),
        refused: refused || refusals.includes(str(reason)),
        ...(body.error ? { error: errorIn(body.error) } : {}),
    });

    switch (protocol) {
        case 'anthropic': {
            // Thinking blocks can come first, so the first block is often not the answer.
            const text = list(body.content).find(block => block.type === 'text')?.text;
            return reply(str(text), body.stop_reason, ['max_tokens', 'model_context_window_exceeded'], ['refusal']);
        }
        case 'google': {
            const candidate = list(body.candidates)[0] ?? {};
            const text = list(obj(candidate.content).parts).filter(part => part.thought !== true).map(part => str(part.text)).join('');
            return reply(text, candidate.finishReason, ['MAX_TOKENS'], [...GOOGLE_REFUSALS], !!obj(body.promptFeedback).blockReason);
        }
        case 'cohere': {
            const text = list(obj(body.message).content).filter(part => part.type === 'text').map(part => str(part.text)).join('');
            return reply(text, body.finish_reason, ['MAX_TOKENS'], []);
        }
        case 'ollama':
            return reply(str(obj(body.message).content), body.done_reason, ['length'], []);
        default: {
            const choice = list(body.choices)[0] ?? {};
            const message = obj(choice.message);
            const text = typeof message.content === 'string'
                ? message.content
                : list(message.content).map(part => str(part.text)).join('');
            const parsed = reply(text, choice.finish_reason, ['length'], ['content_filter'], !!str(message.refusal));
            return !parsed.error && choice.error ? { ...parsed, error: errorIn(choice.error) } : parsed;
        }
    }
}
