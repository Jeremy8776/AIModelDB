/**
 * What the search box offers while the user types: the best records from every tab, and help
 * with filters. A filter value is completed at the cursor, so the rest of the query stays.
 */
import type { EntityType, MCPServer, Model, Skill } from '../types';
import { bestMatches, compileSearch } from './searchMatch';
import { MODEL_CAPABILITIES } from './modelCapabilities';
import { FLAGS, filterText, QUERY_TOKEN, SEARCH_OPERATORS, type SearchOperator } from './searchQuery';

interface SuggestionText {
    label: string;
    detail?: string;
}

export type SearchSuggestion =
    /** Opens the record. */
    | ({ kind: 'result'; entity: EntityType; id: string } & SuggestionText)
    /** Writes `query` in the box and puts the cursor at `cursor`. No label: the box names the operator in the app language. */
    | ({ kind: 'hint'; operator: SearchOperator; query: string; cursor: number } & Partial<SuggestionText>);

export interface SearchSuggestionInput {
    /** The text in the box, and where the cursor is. */
    query: string;
    cursor: number;
    /** All records: the values for filters come from here. */
    models: Model[];
    mcp: MCPServer[];
    skills: Skill[];
    /** The records that match, per tab, as the tables have them. */
    matches: { models: Model[]; mcp: MCPServer[]; skills: Skill[] };
}

const RESULTS_PER_TAB = 3;
const MAX_HINTS = 8;

/** The word at the cursor, with its place in the query. */
function tokenAt(query: string, cursor: number): { text: string; start: number; end: number } {
    for (const match of query.matchAll(QUERY_TOKEN)) {
        const end = match.index + match[0].length;
        if (cursor >= match.index && cursor <= end) return { text: match[0], start: match.index, end };
    }
    return { text: '', start: cursor, end: cursor };
}

const splitSources = (source?: string | null): string[] => (source ?? '').split(',').map(s => s.trim());

const VALUES: Partial<Record<SearchOperator, (input: SearchSuggestionInput) => Iterable<string | null | undefined>>> = {
    provider: ({ models }) => models.map(m => m.provider),
    domain: ({ models }) => models.map(m => m.domain),
    source: ({ models, mcp, skills }) => [...models, ...mcp, ...skills].flatMap(r => splitSources(r.source)),
    license: ({ models, mcp, skills }) => [...models, ...mcp, ...skills].map(r => r.license?.name),
    tag: ({ models, mcp, skills }) => [...models, ...mcp, ...skills].flatMap(r => r.tags ?? []),
    is: () => FLAGS,
    has: () => MODEL_CAPABILITIES,
};

/** The values of each filter, the most used first. Counted once for the current lists. */
let counted: { lists: unknown[]; values: Map<SearchOperator, string[]> } = { lists: [], values: new Map() };

function valuesOf(operator: SearchOperator, input: SearchSuggestionInput): string[] {
    const lists = [input.models, input.mcp, input.skills];
    if (lists.some((list, i) => list !== counted.lists[i])) counted = { lists, values: new Map() };
    let values = counted.values.get(operator);
    if (!values) {
        const counts = new Map<string, number>();
        for (const value of VALUES[operator]?.(input) ?? []) {
            const text = value?.trim();
            if (text) counts.set(text, (counts.get(text) ?? 0) + 1);
        }
        values = [...counts].sort((a, b) => b[1] - a[1]).map(([value]) => value);
        counted.values.set(operator, values);
    }
    return values;
}

function valueHints(token: string, replace: (text: string) => { query: string; cursor: number }, input: SearchSuggestionInput): SearchSuggestion[] {
    const match = /^(-?)([a-z]+):(.*)$/i.exec(token);
    const operator = match && SEARCH_OPERATORS.find(o => o === match[2].toLowerCase());
    if (!match || !operator || !VALUES[operator]) return [];
    const typed = match[3].replace(/"/g, '').toLowerCase();
    const values = valuesOf(operator, input).filter(value => value.toLowerCase().includes(typed));
    return values
        .filter(value => value.toLowerCase() !== typed)
        // A value that starts with the typed text comes before one that only contains it.
        .sort((a, b) => Number(b.toLowerCase().startsWith(typed)) - Number(a.toLowerCase().startsWith(typed)))
        .slice(0, MAX_HINTS)
        .map(value => ({ kind: 'hint', operator, label: value, ...replace(`${match[1]}${filterText(operator, value)} `) }));
}

function results(input: SearchSuggestionInput): SearchSuggestion[] {
    const { query, matches } = input;
    const best = <K extends EntityType>(kind: K, records: Parameters<typeof bestMatches<K>>[1]) =>
        (compileSearch(kind, query).active ? bestMatches(kind, records, query, RESULTS_PER_TAB) : []);
    return [
        ...best('models', matches.models).map(m => ({ kind: 'result' as const, entity: 'models' as const, id: m.id, label: m.name, detail: [m.provider, m.domain].filter(Boolean).join(' - ') })),
        ...best('mcp', matches.mcp).map(s => ({ kind: 'result' as const, entity: 'mcp' as const, id: s.id, label: s.name, detail: s.id })),
        ...best('skills', matches.skills).map(s => ({ kind: 'result' as const, entity: 'skills' as const, id: s.id, label: s.name, detail: s.family || s.source })),
    ];
}

export function buildSearchSuggestions(input: SearchSuggestionInput): SearchSuggestion[] {
    const { query, cursor } = input;
    const token = tokenAt(query, cursor);
    const replace = (text: string) => {
        const before = query.slice(0, token.start) + text;
        return { query: before + query.slice(token.end).trimStart(), cursor: before.length };
    };
    const operatorHints = (typed: string): SearchSuggestion[] => SEARCH_OPERATORS
        .filter(operator => operator.startsWith(typed.toLowerCase()))
        .slice(0, MAX_HINTS)
        .map(operator => ({ kind: 'hint', operator, ...replace(`${operator}:`) }));

    if (!query.trim()) return operatorHints('');
    const values = valueHints(token.text, replace, input);
    if (values.length > 0) return values;
    return [...results(input), ...(token.text ? operatorHints(token.text) : [])];
}
