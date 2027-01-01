/**
 * Reads the text of the search box: words, "quoted phrases" and filters such as
 * `license:mit`. One syntax for models, MCP servers and skills, in the tables and for agents.
 *
 * A filter that the app does not know, or cannot read, becomes an issue for the user to see.
 * It never filters in silence.
 */
import { parseNumberTest, type NumberTest } from './modelNumbers';
import { MODEL_CAPABILITIES, type ModelCapability } from './modelCapabilities';

export type TextOperator = 'provider' | 'source' | 'domain' | 'tag' | 'license';
export type NumberOperator = 'downloads' | 'context' | 'price' | 'size';
export type SearchOperator = TextOperator | NumberOperator | 'is' | 'has';
export type Flag = 'favorite' | 'commercial' | 'open' | 'retiring';

export type SearchFilter = { negated: boolean } & (
    | { operator: TextOperator; text: string }
    | { operator: NumberOperator; test: NumberTest }
    | { operator: 'is'; flag: Flag }
    | { operator: 'has'; capability: ModelCapability }
);

/** unknown: no such filter. value: the filter exists, and the value after the colon cannot be read. */
export interface SearchIssue {
    kind: 'unknown' | 'value';
    /** As the user typed it. */
    text: string;
    operator: string;
}

export interface SearchQuery {
    words: string[];
    filters: SearchFilter[];
    issues: SearchIssue[];
}

export const SEARCH_OPERATORS: SearchOperator[] = ['provider', 'source', 'domain', 'tag', 'license', 'context', 'price', 'size', 'downloads', 'is', 'has'];
export const FLAGS: Flag[] = ['favorite', 'commercial', 'open', 'retiring'];

const OPERATOR_ALIASES: Record<string, SearchOperator> = {
    licence: 'license', tags: 'tag', params: 'size', parameters: 'size', ctx: 'context', supports: 'has',
};
const FLAG_ALIASES: Record<string, Flag> = { fav: 'favorite', favourite: 'favorite', favorites: 'favorite', favourites: 'favorite', 'open-weights': 'open' };
const CAPABILITY_ALIASES: Record<string, ModelCapability> = { tool: 'tools', 'tool-calling': 'tools', thinking: 'reasoning', json: 'structured', 'structured-output': 'structured' };

/** What a number means without a sign: at least for a count, at most for a price or a size. */
const DEFAULT_TEST: Record<NumberOperator, NumberTest['op']> = { downloads: '>=', context: '>=', price: '<=', size: '<=' };

/** A word, a "quoted phrase", or a filter whose value may be quoted. */
export const QUERY_TOKEN = /(?:[^\s"]+|"[^"]*"?)+/g;
/** Letters, a colon and a value. Not a URL. */
const LOOKS_LIKE_FILTER = /^(-?)([a-z]+):(?!\/\/)(.*)$/i;

const isOneOf = <T extends string>(list: readonly T[], value: string): value is T => (list as readonly string[]).includes(value);

export function parseSearch(query: string): SearchQuery {
    const result: SearchQuery = { words: [], filters: [], issues: [] };
    for (const token of query.match(QUERY_TOKEN) ?? []) {
        const match = token.startsWith('"') ? null : LOOKS_LIKE_FILTER.exec(token);
        if (!match) {
            const word = token.replace(/"/g, '').trim().toLowerCase();
            if (word) result.words.push(word);
            continue;
        }
        const name = match[2].toLowerCase();
        const operator = isOneOf(SEARCH_OPERATORS, name) ? name : OPERATOR_ALIASES[name];
        const value = match[3].replace(/"/g, '').trim().toLowerCase();
        const negated = match[1] === '-';
        if (!operator) {
            // It may still be part of a name, such as "qwen:7b", so it also counts as a word.
            if (value) result.issues.push({ kind: 'unknown', text: token, operator: name });
            result.words.push(token.replace(/"/g, '').toLowerCase());
            continue;
        }
        if (/^[<>=$]*$/.test(value)) continue; // still being typed

        const filter = readFilter(operator, value, negated);
        if (filter) result.filters.push(filter);
        else result.issues.push({ kind: 'value', text: token, operator });
    }
    return result;
}

function readFilter(operator: SearchOperator, value: string, negated: boolean): SearchFilter | null {
    switch (operator) {
        case 'is': {
            const flag = isOneOf(FLAGS, value) ? value : FLAG_ALIASES[value];
            return flag ? { operator, flag, negated } : null;
        }
        case 'has': {
            const capability = isOneOf(MODEL_CAPABILITIES, value) ? value : CAPABILITY_ALIASES[value];
            return capability ? { operator, capability, negated } : null;
        }
        case 'downloads':
        case 'context':
        case 'price':
        case 'size': {
            const test = parseNumberTest(value, DEFAULT_TEST[operator]);
            return test ? { operator, test, negated } : null;
        }
        default:
            return { operator, text: value, negated };
    }
}

/** A filter with its value, in quotes when it holds a space. */
export const filterText = (operator: string, value: string): string => `${operator}:${/\s/.test(value) ? `"${value}"` : value}`;
