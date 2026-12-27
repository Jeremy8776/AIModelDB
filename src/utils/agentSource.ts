/**
 * Source used for facts an agent wrote over MCP. It is a credit, not a data
 * source: it never becomes a record's primary source, so download counts and
 * link labels stay with the real sources.
 */
export const AGENT_SOURCE = 'mcp-agent';

/** The record's sources without the agent credit, in stored order. */
export const realSources = (source: string | null | undefined): string[] =>
    (source || '').split(',').map(s => s.trim()).filter(s => s && s !== AGENT_SOURCE);

/** First real source of a record ('' when the agent is its only source). */
export const primarySource = (source: string | null | undefined): string => realSources(source)[0] ?? '';
