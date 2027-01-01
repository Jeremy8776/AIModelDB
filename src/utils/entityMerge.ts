/**
 * Merges MCP server and skill records, and the list operations built on that:
 * sync pages (append*), untrusted lists (merge*Lists) and the startup load
 * (restore*). Which MCP records belong together is decided in ./mcpMatch.
 */
import { MCPPackage, MCPServer, Skill } from '../types';
import { MCPMatchIndex, isSelfDeclaredMCP, mcpSources } from './mcpMatch';
import { withTellingName } from './mcpName';
import { setFirst } from './modelMatch';
import { knownIds, withMergedIds } from './recordIds';
import {
    isUnsafeObjectKey,
    mergeSafeMeta,
    mergeSourceStrings,
    normalizeRepoUrl,
    packageKey,
    sanitizeMeta,
} from './sourceHelpers';
import { validateMCPServers, validateSkills } from '../services/api/schemas';
import { repairLicense } from '../services/api/utils/license-repair';
import { withoutClosedServices, withoutRemovedSkills } from './storedServerRepair';

export { isSelfDeclaredMCP, matchMCPIndex } from './mcpMatch';

const hasValue = <T>(value: T): boolean => value !== null && value !== undefined && value !== '';

const MCP_EDITABLE_FIELDS = new Set<keyof MCPServer>([
    'name',
    'description',
    'version',
    'repository',
    'websiteUrl',
    'packages',
    'remotes',
    'capabilities',
    'publishedAt',
    'updatedAt',
    'license',
    'tags',
    'downloads',
]);

const SKILL_EDITABLE_FIELDS = new Set<keyof Skill>([
    'name',
    'description',
    'type',
    'origin',
    'family',
    'triggers',
    'capabilities',
    'requires',
    'install_command',
    'source_repo',
    'redistributable',
    'license',
    'tags',
    'updated_at',
]);

function safeEditedFields<T extends string>(fields: string[] | undefined, allowed: Set<T>): T[] {
    const out: T[] = [];
    const seen = new Set<string>();
    for (const field of fields || []) {
        if (isUnsafeObjectKey(field)) continue;
        if (!allowed.has(field as T)) continue;
        if (seen.has(field)) continue;
        seen.add(field);
        out.push(field as T);
    }
    return out;
}

/** One package from two records. Blanks are filled; stored facts only change when `replace` is set. */
function mergePackage(stored: MCPPackage, incoming: MCPPackage, replace: boolean): MCPPackage {
    const given = (pkg: MCPPackage) => Object.fromEntries(Object.entries(pkg).filter(([, value]) => hasValue(value)));
    const merged = (replace ? { ...stored, ...given(incoming) } : { ...incoming, ...given(stored) }) as MCPPackage;
    return { ...merged, registryType: stored.registryType === 'other' ? incoming.registryType : stored.registryType };
}

export function mergeMCPRecords(existing: MCPServer, incoming: MCPServer): MCPServer {
    const existingEdited = safeEditedFields(existing.editedFields, MCP_EDITABLE_FIELDS);
    const incomingEdited = safeEditedFields(incoming.editedFields, MCP_EDITABLE_FIELDS);
    const editedFields = Array.from(new Set([...existingEdited, ...incomingEdited]));
    const isProtected = (field: keyof MCPServer) => existingEdited.includes(field);
    // A self-declared registry that is not yet credited on this record may add
    // to it and fill blanks, but may not replace what the record already says.
    const credited = new Set(mcpSources(existing));
    const fillOnly = isSelfDeclaredMCP(incoming) && !mcpSources(incoming).some(s => credited.has(s));
    const pick = <K extends keyof MCPServer>(field: K, existingVal: MCPServer[K], incomingVal: MCPServer[K]): MCPServer[K] => {
        if (isProtected(field)) return existingVal;
        if (fillOnly && hasValue(existingVal)) return existingVal;
        return hasValue(incomingVal) ? incomingVal : existingVal;
    };

    const merged: MCPServer = { ...existing };
    merged.id = existing.id;
    merged.name = isProtected('name') ? existing.name : existing.name || incoming.name;
    merged.source = mergeSourceStrings(existing.source, incoming.source);
    merged.description = pick('description', existing.description, incoming.description);
    merged.version = pick('version', existing.version, incoming.version);
    merged.websiteUrl = pick('websiteUrl', existing.websiteUrl, incoming.websiteUrl);
    merged.repository = isProtected('repository') ? existing.repository : (existing.repository || incoming.repository);
    merged.publishedAt = pick('publishedAt', existing.publishedAt, incoming.publishedAt);
    merged.updatedAt = pick('updatedAt', existing.updatedAt, incoming.updatedAt);

    if (!isProtected('downloads')) {
        const maxDownloads = Math.max(existing.downloads ?? 0, incoming.downloads ?? 0);
        merged.downloads = maxDownloads > 0 ? maxDownloads : (existing.downloads ?? incoming.downloads ?? null);
    }

    if (!isProtected('license')) {
        const existingKnown = existing.license?.name && existing.license.name !== 'Unknown';
        merged.license = existingKnown ? existing.license : (incoming.license || existing.license);
    }

    if (!isProtected('tags')) {
        merged.tags = Array.from(new Set([...(existing.tags || []), ...(incoming.tags || [])]));
    }
    if (!isProtected('capabilities')) {
        const capabilities = Array.from(new Set([...(existing.capabilities || []), ...(incoming.capabilities || [])]));
        merged.capabilities = capabilities.length > 0 ? capabilities : undefined;
    }
    if (!isProtected('packages')) {
        // The publisher's own entry, sent again: what it says now replaces what it said before.
        const fromPublisher = existing.id.toLowerCase() === incoming.id.toLowerCase() && mcpSources(incoming).includes('mcp-registry');
        const packages = new Map<string, MCPPackage>();
        for (const pkg of [...(existing.packages || []), ...(incoming.packages || [])]) {
            const key = packageKey(pkg);
            const stored = packages.get(key);
            packages.set(key, stored ? mergePackage(stored, pkg, fromPublisher) : pkg);
        }
        merged.packages = packages.size > 0 ? Array.from(packages.values()) : undefined;
    }
    if (!isProtected('remotes')) {
        type Remote = NonNullable<MCPServer['remotes']>[number];
        const remotes = new Map<string, Remote>();
        // The sources behind the stored record sent the same entry again, so their new list replaces the
        // old one. Otherwise an address that the publisher changed would stay beside the new one for ever.
        // An entry without addresses, or another entry of the same source, says nothing about the stored ones.
        const resent = !!incoming.remotes?.length && existing.id.toLowerCase() === incoming.id.toLowerCase()
            && mcpSources(existing).length > 0 && mcpSources(existing).every(source => mcpSources(incoming).includes(source));
        for (const remote of [...(resent ? [] : existing.remotes || []), ...(incoming.remotes || [])]) {
            const key = `${remote.type}|${normalizeRepoUrl(remote.url)}`;
            if (!remotes.has(key)) remotes.set(key, remote);
        }
        merged.remotes = remotes.size > 0 ? Array.from(remotes.values()) : undefined;
    }

    merged.namespaceVerified = Boolean(existing.namespaceVerified || incoming.namespaceVerified);
    merged.imageVerified = Boolean(existing.imageVerified || incoming.imageVerified);
    merged.directoryVerified = Boolean(existing.directoryVerified || incoming.directoryVerified);
    merged._meta = mergeSafeMeta(existing._meta, incoming._meta);
    merged.isFavorite = existing.isFavorite || incoming.isFavorite;
    merged.editedFields = editedFields;
    return withMergedIds(merged, existing, incoming);
}

/**
 * Collapse exact repeats of an id and nothing else. The stored list was already
 * matched when it was written, and a record the user put back must stay apart.
 */
function collapseSameIds<T extends { id: string }>(records: T[], merge: (existing: T, incoming: T) => T): T[] {
    const byId = new Map<string, T>();
    for (const record of records) {
        const key = record.id.toLowerCase();
        const existing = byId.get(key);
        byId.set(key, existing ? merge(existing, record) : record);
    }
    return Array.from(byId.values());
}

function mergeCleanMCP(base: MCPServer[], incoming: MCPServer[]): MCPServer[] {
    const index = new MCPMatchIndex(base);
    for (const server of incoming) {
        const cleanServer: MCPServer = withTellingName({ ...server, editedFields: safeEditedFields(server.editedFields, MCP_EDITABLE_FIELDS), _meta: sanitizeMeta(server._meta) });
        const idx = index.find(base, cleanServer);
        if (idx === -1) {
            base.push(cleanServer);
            index.add(cleanServer, base.length - 1);
        } else {
            base[idx] = mergeMCPRecords(base[idx], cleanServer);
            index.add(base[idx], idx);
        }
    }
    return base;
}

const arrayOr = <T>(value: unknown, fallback: T[] | undefined): T[] | undefined => (Array.isArray(value) ? (value as T[]) : fallback);

/** Re-assert the array fields the UI maps over, which the schema normally guarantees. */
function cleanStoredMCP(server: MCPServer): MCPServer {
    return {
        ...server,
        tags: arrayOr<string>(server.tags, []) as string[],
        packages: arrayOr(server.packages, undefined),
        remotes: arrayOr(server.remotes, undefined),
        capabilities: arrayOr(server.capabilities, undefined),
        editedFields: safeEditedFields(arrayOr<string>(server.editedFields, []), MCP_EDITABLE_FIELDS),
        _meta: sanitizeMeta(server._meta),
    };
}

/** Merge two untrusted lists: both sides are schema-validated. Used for imports and tests. */
export function mergeMCPServerLists(existing: MCPServer[], incoming: MCPServer[]): MCPServer[] {
    return mergeCleanMCP(validateMCPServers(existing).map(cleanStoredMCP), validateMCPServers(incoming));
}

/**
 * Merge freshly fetched servers into a list that already went through this module
 * (state is always the output of one of these functions), so only the incoming side
 * is re-validated. Validating thousands of existing records per page was the main
 * cost of an MCP sync.
 */
export function appendMCPServers(trustedExisting: MCPServer[], incoming: MCPServer[]): MCPServer[] {
    return mergeCleanMCP([...trustedExisting], validateMCPServers(incoming));
}

/**
 * Load the persisted list at startup. Each record was schema-validated before it
 * was saved, so this only applies the structural guards that matter if the blob was
 * tampered with (shape, `_meta` and `editedFields` sanitising, duplicate ids)
 * instead of running the full schema over every record on the first render.
 */
export function restoreMCPServers(stored: unknown): MCPServer[] {
    if (!Array.isArray(stored)) return [];
    const records = stored.filter((item): item is MCPServer =>
        !!item && typeof item === 'object' && typeof (item as MCPServer).id === 'string' && typeof (item as MCPServer).name === 'string');
    return collapseSameIds(withoutClosedServices(records.map(cleanStoredMCP)).map(repairLicense).map(withTellingName), mergeMCPRecords);
}

/**
 * Where a skill lives, as a lookup key. Empty when that place does not stand for one skill:
 *  - a list file (Goose's servers.json, prompts.csv) holds hundreds of them;
 *  - a repository without a path is only the identity of the record of the repository itself.
 */
function skillRepoKey(skill: Skill): string {
    const repo = skill.source_repo;
    if (!repo?.owner || !repo.repo) return '';
    const path = (repo.path || '').replace(/^\/+|\/+$/g, '');
    if (/\.(json|csv)$/i.test(path)) return '';
    if (!path && !knownIds(skill).some(id => id.toLowerCase() === `${repo.owner}/${repo.repo}`.toLowerCase())) return '';
    return `${repo.owner}/${repo.repo}/${path}`.toLowerCase();
}

export function matchSkillIndex(arr: Skill[], incoming: Skill): number {
    if (incoming.id) {
        const incomingId = incoming.id.toLowerCase();
        const idMatch = arr.findIndex(existing => existing.id?.toLowerCase() === incomingId);
        if (idMatch !== -1) return idMatch;
        // An id that was merged into the stored record earlier (see recordIds.ts).
        const mergedMatch = arr.findIndex(existing => knownIds(existing).some(id => id.toLowerCase() === incomingId));
        if (mergedMatch !== -1) return mergedMatch;
    }

    const incomingRepo = skillRepoKey(incoming);
    if (incomingRepo) {
        const repoMatch = arr.findIndex(existing => skillRepoKey(existing) === incomingRepo);
        if (repoMatch !== -1) return repoMatch;
    }

    return -1;
}

export function mergeSkillRecords(existing: Skill, incoming: Skill): Skill {
    const existingEdited = safeEditedFields(existing.editedFields, SKILL_EDITABLE_FIELDS);
    const incomingEdited = safeEditedFields(incoming.editedFields, SKILL_EDITABLE_FIELDS);
    const editedFields = Array.from(new Set([...existingEdited, ...incomingEdited]));
    const isProtected = (field: keyof Skill) => existingEdited.includes(field);
    const pick = <K extends keyof Skill>(field: K, existingVal: Skill[K], incomingVal: Skill[K]): Skill[K] =>
        isProtected(field) ? existingVal : (hasValue(incomingVal) ? incomingVal : existingVal);

    const merged: Skill = { ...existing };
    merged.id = existing.id;
    merged.name = isProtected('name') ? existing.name : existing.name || incoming.name;
    merged.source = mergeSourceStrings(existing.source, incoming.source);
    merged.description = pick('description', existing.description, incoming.description);
    merged.type = pick('type', existing.type, incoming.type);
    merged.origin = pick('origin', existing.origin, incoming.origin);
    merged.family = pick('family', existing.family, incoming.family);
    merged.install_command = pick('install_command', existing.install_command, incoming.install_command);
    merged.redistributable = pick('redistributable', existing.redistributable, incoming.redistributable);
    merged.updated_at = pick('updated_at', existing.updated_at, incoming.updated_at);
    merged.source_repo = isProtected('source_repo') ? existing.source_repo : (existing.source_repo || incoming.source_repo);

    if (!isProtected('license')) {
        const existingKnown = existing.license?.name && existing.license.name !== 'Unknown';
        merged.license = existingKnown ? existing.license : (incoming.license || existing.license);
    }
    if (!isProtected('tags')) {
        merged.tags = Array.from(new Set([...(existing.tags || []), ...(incoming.tags || [])]));
    }
    if (!isProtected('capabilities')) {
        const capabilities = Array.from(new Set([...(existing.capabilities || []), ...(incoming.capabilities || [])]));
        merged.capabilities = capabilities.length > 0 ? capabilities : undefined;
    }
    if (!isProtected('triggers')) {
        const triggers = Array.from(new Set([...(existing.triggers || []), ...(incoming.triggers || [])]));
        merged.triggers = triggers.length > 0 ? triggers : undefined;
    }
    if (!isProtected('requires')) {
        const existingRequires = existing.requires || {};
        const incomingRequires = incoming.requires || {};
        const union = <T>(a?: T[], b?: T[]): T[] | undefined => {
            const value = Array.from(new Set([...(a || []), ...(b || [])]));
            return value.length > 0 ? value : undefined;
        };
        const requires: NonNullable<Skill['requires']> = {
            mcps: union(existingRequires.mcps, incomingRequires.mcps),
            plugins: union(existingRequires.plugins, incomingRequires.plugins),
            api_keys: union(existingRequires.api_keys, incomingRequires.api_keys),
            runtimes: union(existingRequires.runtimes, incomingRequires.runtimes),
        };
        merged.requires = requires.mcps || requires.plugins || requires.api_keys || requires.runtimes ? requires : undefined;
    }

    merged._meta = mergeSafeMeta(existing._meta, incoming._meta);
    merged.isFavorite = existing.isFavorite || incoming.isFavorite;
    merged.editedFields = editedFields;
    return withMergedIds(merged, existing, incoming);
}

/**
 * Hash lookups equivalent to `matchSkillIndex` (id, merged id, then repo). Repo
 * keys can change when two records merge, so a hit is checked against the live
 * record and, on the rare mismatch, we fall back to the linear scan.
 */
class SkillMatchIndex {
    private byId = new Map<string, number>();
    private byKnownId = new Map<string, number>();
    private byRepo = new Map<string, number>();

    constructor(skills: Skill[]) {
        skills.forEach((skill, index) => this.add(skill, index));
    }

    add(skill: Skill, index: number) {
        setFirst(this.byId, skill.id?.toLowerCase(), index);
        knownIds(skill).forEach(id => setFirst(this.byKnownId, id.toLowerCase(), index));
        setFirst(this.byRepo, skillRepoKey(skill), index);
    }

    find(base: Skill[], incoming: Skill): number {
        if (incoming.id) {
            const id = incoming.id.toLowerCase();
            const hit = this.byId.get(id) ?? this.byKnownId.get(id);
            if (hit !== undefined) return hit;
        }
        const incomingRepo = skillRepoKey(incoming);
        if (incomingRepo) {
            const hit = this.byRepo.get(incomingRepo);
            if (hit !== undefined) {
                if (skillRepoKey(base[hit]) === incomingRepo) return hit;
                return matchSkillIndex(base, incoming);
            }
        }
        return -1;
    }
}

function mergeCleanSkills(base: Skill[], incoming: Skill[]): Skill[] {
    const index = new SkillMatchIndex(base);
    for (const skill of incoming) {
        const cleanSkill: Skill = { ...skill, editedFields: safeEditedFields(skill.editedFields, SKILL_EDITABLE_FIELDS), _meta: sanitizeMeta(skill._meta) };
        const idx = index.find(base, cleanSkill);
        if (idx === -1) {
            base.push(cleanSkill);
            index.add(cleanSkill, base.length - 1);
        } else {
            base[idx] = mergeSkillRecords(base[idx], cleanSkill);
            index.add(base[idx], idx);
        }
    }
    return base;
}

function cleanStoredSkill(skill: Skill): Skill {
    return {
        ...skill,
        tags: arrayOr<string>(skill.tags, []) as string[],
        triggers: arrayOr(skill.triggers, undefined),
        capabilities: arrayOr(skill.capabilities, undefined),
        editedFields: safeEditedFields(arrayOr<string>(skill.editedFields, []), SKILL_EDITABLE_FIELDS),
        _meta: sanitizeMeta(skill._meta),
    };
}

/** Merge fetched skills into state that already went through this module (see appendMCPServers). */
export function appendSkills(trustedExisting: Skill[], incoming: Skill[]): Skill[] {
    return mergeCleanSkills([...trustedExisting], validateSkills(incoming));
}

/** Load the persisted list at startup with structural guards only (see restoreMCPServers). */
export function restoreSkills(stored: unknown): Skill[] {
    if (!Array.isArray(stored)) return [];
    const records = stored.filter((item): item is Skill =>
        !!item && typeof item === 'object' && typeof (item as Skill).id === 'string' && typeof (item as Skill).name === 'string'
        && typeof (item as Skill).type === 'string' && typeof (item as Skill).origin === 'string');
    return collapseSameIds(withoutRemovedSkills(records.map(cleanStoredSkill)).map(repairLicense), mergeSkillRecords);
}
