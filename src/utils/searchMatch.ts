/**
 * Decides which records match the search box, and which of them come first.
 *
 * Invariants:
 *  - This is the only place that decides it. The tables, the tab counts, the suggestions and
 *    the agent tools all use it, so they always agree.
 *  - Every word must be found, in any order. A filter that a kind of record does not have
 *    (`domain:` for an MCP server) matches none of them.
 *  - The text of a record is prepared once and kept for as long as the record object lives.
 *    Records are never changed in place, so it cannot go stale.
 */
import { commercialUseOf } from '../services/api/utils/license-utils';
import type { EntityType, MCPServer, Model, Skill } from '../types';
import { dateValue } from './compare';
import { isOfficial, trustRank } from './mcpTrust';
import { hasCapability, sameTags } from './modelCapabilities';
import { contextTokens, parameterCount, passesNumber, type NumberTest } from './modelNumbers';
import { priceSortValue } from './priceFormat';
import { nextRetirement } from './retirement';
import { parseSearch, type SearchFilter, type SearchIssue } from './searchQuery';

/** The record type of each tab. */
export type Records = { models: Model; mcp: MCPServer; skills: Skill };
type AnyRecord = Model | MCPServer | Skill;

/** What the search needs from a record, in lower case. */
interface SearchText {
    /** The name without the maker in front: "OpenAI: GPT-5" and "openai/gpt-5" are both "gpt-5". */
    name: string;
    /** `name` without spaces and hyphens, so "gpt5" finds "GPT-5". */
    compactName: string;
    /** The maker, or the owner of the repository, without spaces and hyphens. */
    owner: string;
    tags: string;
    all: string;
}

const lower = (value?: string | null): string => (value ?? '').toLowerCase();
const compact = (text: string): string => text.replace(/[\s_-]+/g, '');

/** "io.github." stands in front of thousands of ids and says nothing about the server. */
const withoutGitHubPrefix = (text: string): string => text.replace(/io\.github\./g, '');

const ownName = (name: string): string => name.replace(/^[^:/]{1,40}:\s+/, '').replace(/^.*\/(?=[^/\s]+$)/, '');

/** "io.github.acme/search" -> "acme", "com.microsoft.mcp/github" -> "microsoft". */
function idOwner(id: string): string {
    const parts = withoutGitHubPrefix(lower(id)).split('/')[0].split('.');
    return parts.length > 1 ? parts[1] : parts[0];
}

function prepare(name: string, owner: string, tags: string[] | undefined, rest: string): SearchText {
    const own = ownName(lower(name));
    const tagText = lower((tags ?? []).join(' '));
    return { name: own, compactName: compact(own), owner: compact(lower(owner)), tags: tagText, all: `${lower(name)} ${lower(rest)} ${tagText}` };
}

const PREPARE: { [K in EntityType]: (record: Records[K]) => SearchText } = {
    models: m => prepare(m.name ?? '', m.provider ?? '', m.tags, `${m.provider ?? ''} ${m.source ?? ''} ${m.license?.name ?? ''} ${m.description ?? ''}`),
    mcp: s => prepare(withoutGitHubPrefix(s.name ?? ''), idOwner(s.id), s.tags, `${withoutGitHubPrefix(s.id)} ${s.description ?? ''}`),
    skills: s => prepare(s.name ?? '', s.source_repo?.owner ?? '', s.tags, `${s.id} ${s.description ?? ''}`),
};

const prepared = new WeakMap<object, SearchText>();
function textOf<K extends EntityType>(kind: K, record: Records[K]): SearchText {
    let text = prepared.get(record);
    if (!text) {
        text = PREPARE[kind](record);
        prepared.set(record, text);
    }
    return text;
}

// Words that say what the user wants done, not which record. They only go when another word is left.
const FILLER = new Set('a an and any are best can do find for from get give how i in is it me my need of on or please show that the there to use using want what which with'.split(' '));
const KIND_WORDS: Record<EntityType, Set<string>> = {
    models: new Set(['model', 'models']),
    mcp: new Set(['mcp', 'server', 'servers']),
    skills: new Set(['skill', 'skills']),
};

function usefulWords(words: string[], kind: EntityType): string[] {
    const useful = words.filter(word => !FILLER.has(word) && !KIND_WORDS[kind].has(word));
    return (useful.length > 0 ? useful : words).map(singular);
}

/** "messages" also has to find "message". Only the last s goes, so the rest is still part of the word. */
const singular = (word: string): string => (/^[a-z-]{4,}[^s]s$/.test(word) ? word.slice(0, -1) : word);

const hasWord = (text: SearchText, word: string): boolean =>
    text.all.includes(word) || (/[\d_-]/.test(word) && word.length > 2 && text.compactName.includes(compact(word)));

const hasTag = (record: AnyRecord, tag: string): boolean => {
    const wanted = sameTags(tag);
    return (record.tags ?? []).some(own => wanted.includes(String(own).toLowerCase()));
};

/** True or false, null when the record does not say, undefined when this kind of record has no such fact at all. */
type Answer = boolean | null | undefined;

const testNumber = (actual: number | null, filter: SearchFilter & { test: NumberTest }): Answer => (actual === null ? null : passesNumber(actual, filter.test));

function testFilter(kind: EntityType, record: AnyRecord, filter: SearchFilter): Answer {
    switch (filter.operator) {
        case 'source': return lower(record.source).includes(filter.text);
        case 'tag': return hasTag(record, filter.text);
        case 'license': return lower(record.license?.name).includes(filter.text) || lower(record.license?.type).includes(filter.text);
        case 'downloads': return kind === 'skills' ? undefined : passesNumber((record as Model | MCPServer).downloads ?? 0, filter.test);
        case 'is':
            if (filter.flag === 'favorite') return !!record.isFavorite;
            if (filter.flag === 'commercial') return !!record.license && commercialUseOf(record.license) === true;
    }
    if (kind !== 'models') return undefined;
    const model = record as Model;
    switch (filter.operator) {
        case 'provider': return lower(model.provider).includes(filter.text);
        case 'domain': return lower(model.domain) === filter.text;
        case 'context': return testNumber(contextTokens(model), filter);
        case 'size': return testNumber(parameterCount(model), filter);
        case 'price': return testNumber(priceSortValue(model), filter);
        case 'has': return hasCapability(model, filter.capability);
        case 'is': return filter.flag === 'open' ? model.hosting?.weights_available === true : nextRetirement(model) !== null;
    }
    return undefined;
}

export interface CompiledSearch<K extends EntityType> {
    /** False when the query is empty, or holds only filters that could not be read. */
    active: boolean;
    /** True when the query has words, so results can be ordered by how well they match. */
    ranked: boolean;
    matches: (record: Records[K]) => boolean;
    /** True when the record is only left out because it has no context, price or size to compare. */
    unknown: (record: Records[K]) => boolean;
    /** Higher is better. Only the order matters. */
    score: (record: Records[K]) => number;
    issues: SearchIssue[];
}

function compile<K extends EntityType>(kind: K, query: string): CompiledSearch<K> {
    const { words: typed, filters, issues } = parseSearch(query);
    const words = usefulWords(kind === 'mcp' ? typed.map(withoutGitHubPrefix).filter(Boolean) : typed, kind);
    const phrases = Array.from(new Set([compact(typed.join('')), compact(words.join(''))])).filter(Boolean);
    const starts = words.map(word => new RegExp(`(^|[^a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));

    const evaluate = (record: Records[K]): boolean | null => {
        if (!record) return false;
        let answer: boolean | null = true;
        for (const filter of filters) {
            const passes = testFilter(kind, record, filter);
            if (passes === null) answer = null;
            else if (passes === undefined || passes === filter.negated) return false;
        }
        if (words.length === 0) return answer;
        const text = textOf(kind, record);
        return words.every(word => hasWord(text, word)) ? answer : false;
    };

    return {
        active: words.length > 0 || filters.length > 0,
        ranked: words.length > 0,
        issues,
        matches: record => evaluate(record) === true,
        unknown: record => evaluate(record) === null,
        score: record => scoreOf(textOf(kind, record), words, phrases, starts),
    };
}

/** The score when the query names the maker and the rest is in the name. */
const OWNER_IN_NAME = 70;

/** Exact name, then the maker, then a name that starts with the query, then words in the name, then tags, then the rest. */
function scoreOf(text: SearchText, words: string[], phrases: string[], starts: RegExp[]): number {
    if (phrases.some(phrase => text.compactName === phrase)) return 100;
    const isOwner = (word: string) => text.owner === compact(word) || singular(text.owner) === compact(word);
    if (words.every(isOwner)) return 85;
    if (phrases.some(phrase => text.compactName.startsWith(phrase))) return 80;
    const inName = words.filter(word => text.name.includes(word) || text.compactName.includes(compact(word)));
    if (words.some(isOwner) && words.every(word => inName.includes(word) || isOwner(word))) return OWNER_IN_NAME;
    if (inName.length === words.length) return starts.every(start => start.test(text.name)) ? 65 : 60;
    return 40 * (inName.length / words.length) + (words.some(word => text.tags.includes(word)) ? 10 : 0);
}

const lastSearch = new Map<EntityType, { query: string; search: CompiledSearch<EntityType> }>();

/** Callers test a whole list against one query, so each kind keeps its last one. */
export function compileSearch<K extends EntityType>(kind: K, query: string): CompiledSearch<K> {
    const last = lastSearch.get(kind);
    if (last?.query === query) return last.search as unknown as CompiledSearch<K>;
    const search = compile(kind, query);
    lastSearch.set(kind, { query, search: search as unknown as CompiledSearch<EntityType> });
    return search;
}

/** The records that match, in their own order. The same array when nothing was asked. */
export function searchRecords<K extends EntityType>(kind: K, records: Records[K][], query: string): Records[K][] {
    const search = compileSearch(kind, query);
    return search.active ? records.filter(search.matches) : records;
}

interface Ranked<T> {
    record: T;
    score: number;
    trust: number;
    downloads: number;
    released: number;
}

/** Best match first. Among equals: a model with a price, a server by the order of ./mcpTrust, the most downloaded, then the newest. */
const byRank = (a: Ranked<unknown>, b: Ranked<unknown>): number => b.score - a.score || b.trust - a.trust || b.downloads - a.downloads || b.released - a.released;

function ranker<K extends EntityType>(kind: K, query: string): (record: Records[K]) => Ranked<Records[K]> {
    const { score } = compileSearch(kind, query);
    return record => {
        const product = 'pricing' in record && record.pricing?.length ? 1 : 0;
        const own = score(record);
        // "figma" means Figma's own server, not one of the many others that are called "figma".
        const vendor = kind === 'mcp' && own >= OWNER_IN_NAME && isOfficial(record as MCPServer) ? 30 : 0;
        return {
            record,
            score: own + product + vendor,
            trust: kind === 'mcp' ? trustRank(record as MCPServer) : 0,
            downloads: ('downloads' in record && record.downloads) || 0,
            released: ('release_date' in record && dateValue(record.release_date)) || 0,
        };
    };
}

export function sortByMatch<K extends EntityType>(kind: K, records: Records[K][], query: string): Records[K][] {
    return records.map(ranker(kind, query)).sort(byRank).map(entry => entry.record);
}

/** The first `count` records of `sortByMatch`, without sorting the whole list. */
export function bestMatches<K extends EntityType>(kind: K, records: Records[K][], query: string, count: number): Records[K][] {
    const rank = ranker(kind, query);
    const best: Ranked<Records[K]>[] = [];
    for (const record of records) {
        const entry = rank(record);
        if (best.length === count && byRank(entry, best[count - 1]) >= 0) continue;
        const at = best.findIndex(other => byRank(entry, other) < 0);
        best.splice(at === -1 ? best.length : at, 0, entry);
        best.length = Math.min(best.length, count);
    }
    return best.map(entry => entry.record);
}

export const matchesModel = (model: Model, query: string): boolean => compileSearch('models', query).matches(model);
export const matchesMCP = (server: MCPServer, query: string): boolean => compileSearch('mcp', query).matches(server);
export const matchesSkill = (skill: Skill, query: string): boolean => compileSearch('skills', query).matches(skill);

/** How many records of each kind match, for the tabs. */
export interface CrossEntityCounts {
    models: number;
    mcp: number;
    skills: number;
}
