/**
 * Sorts parsed import data into models, MCP servers and skills.
 *
 * Accepts the "full database" bundle, a plain list (each tab's own export or a
 * spreadsheet), or one record. In a list the data decides which kind a record
 * is; only when a list gives no clue does the tab it was opened from decide.
 *
 * Records come out validated and ready for the merge helpers. What could not be
 * read is counted in `skipped`, never dropped in silence.
 */
import { EntityType, MCPServer, Model, Skill } from '../types';
import { SkillOriginSchema, SkillTypeSchema } from '../services/api/schemas';
import { pick } from './format';
import { isNativeModel, REPO_SCHEMES, safeImportUrl, sanitizeMcpServer, sanitizeSkill } from './importNative';
import { recordName, splitTags, toNormalizedModel } from './importNormalization';
import { ImportError } from './importParse';
import { isObject } from './typeGuards';

const MAX_RECORDS = 200_000;

export interface ImportBatch {
    models: Model[];
    mcpServers: MCPServer[];
    skills: Skill[];
    /** Records that had no name or failed validation. */
    skipped: number;
}

type Row = Record<string, unknown>;

const has = (row: Row, keys: string[]) => keys.some(key => row[key] !== undefined && row[key] !== null && row[key] !== '');

const MCP_FLAGS = ['namespaceVerified', 'imageVerified', 'directoryVerified'];
const MODEL_COLUMNS = ['domain', 'parameters', 'context_window', 'license_name', 'pricing', 'Model Name', 'Model Type', 'Params', 'Context Window'];

/** The kind a record shows by its own fields, or null when it could be any of them. */
export function detectKind(row: Row): EntityType | null {
    if (isNativeModel(row)) return 'models';
    if (SkillTypeSchema.safeParse(row.type).success && SkillOriginSchema.safeParse(row.origin).success) return 'skills';
    if (Array.isArray(row.packages) || Array.isArray(row.remotes) || (isObject(row.repository) && !!row.repository.url)
        || MCP_FLAGS.some(key => typeof row[key] === 'boolean')) return 'mcp';
    return has(row, MODEL_COLUMNS) ? 'models' : null;
}

function importedId(kind: string, name: string): string {
    return `import/${kind}/${name.toLowerCase().replace(/[^\p{L}\p{N}._-]+/gu, '-')}`;
}

/** Text from the first filled column. An exported null stays null. */
function textFrom(row: Row, columns: string[]): string | null | undefined {
    const value = pick(row, columns);
    if (value !== undefined) return String(value);
    return row[columns[0]] === null ? null : undefined;
}

/** Fields the MCP and skill records share. An exported record keeps its own values. */
function rowBasics(row: Row, kind: string, name: string) {
    return {
        ...row,
        id: String(row.id || importedId(kind, name)),
        name,
        source: String(row.source || 'Import'),
        description: textFrom(row, ['description', 'Description']),
        tags: splitTags(row.tags ?? row.Tags),
        license: isObject(row.license) ? row.license : undefined,
        editedFields: Array.isArray(row.editedFields) ? row.editedFields.map(String) : [],
    };
}

// shortcut: a row for these two lists reads name, description, links, version and
// tags; add columns when someone keeps richer spreadsheets of servers or skills.
function toMcpServer(row: Row): MCPServer | null {
    const name = recordName(row);
    if (!name) return null;
    const repoUrl = isObject(row.repository) ? undefined
        : safeImportUrl(pick(row, ['repository', 'repo', 'Repository', 'Repo', 'GitHub']), REPO_SCHEMES);
    return sanitizeMcpServer({
        ...rowBasics(row, 'mcp', name),
        version: textFrom(row, ['version', 'Version']),
        websiteUrl: textFrom(row, ['websiteUrl', 'url', 'homepage', 'URL', 'Homepage', 'Website', 'Link']),
        repository: repoUrl ? { url: repoUrl, source: /github\.com/i.test(repoUrl) ? 'github' : 'other' }
            : isObject(row.repository) ? row.repository : undefined,
    });
}

function toSkill(row: Row): Skill | null {
    const name = recordName(row);
    if (!name) return null;
    return sanitizeSkill({
        ...rowBasics(row, 'skill', name),
        type: SkillTypeSchema.catch('skill').parse(row.type),
        origin: SkillOriginSchema.catch('third-party').parse(row.origin),
        redistributable: ['yes', 'metadata-only', 'no'].includes(String(row.redistributable)) ? row.redistributable : 'metadata-only',
    });
}

const LIST_KEYS: Record<EntityType, string> = { models: 'models', mcp: 'mcpServers', skills: 'skills' };

export function collectImport(data: unknown, openedFrom: EntityType = 'models'): ImportBatch {
    const batch: ImportBatch = { models: [], mcpServers: [], skills: [], skipped: 0 };
    let total = 0;

    const add = (records: unknown[], kindOf: (row: Row) => EntityType) => {
        total += records.length;
        if (total > MAX_RECORDS) throw new ImportError('tooMany', MAX_RECORDS.toLocaleString());
        records.forEach((record, index) => {
            if (!isObject(record)) {
                batch.skipped++;
                return;
            }
            const kind = kindOf(record);
            if (kind === 'models') {
                if (recordName(record) || record.id) batch.models.push(toNormalizedModel(record, index));
                else batch.skipped++;
                return;
            }
            const item = kind === 'mcp' ? toMcpServer(record) : toSkill(record);
            if (!item) batch.skipped++;
            else if (kind === 'mcp') batch.mcpServers.push(item as MCPServer);
            else batch.skills.push(item as Skill);
        });
    };

    const kinds = Object.keys(LIST_KEYS) as EntityType[];
    if (isObject(data) && kinds.some(kind => Array.isArray(data[LIST_KEYS[kind]]))) {
        for (const kind of kinds) {
            const list = data[LIST_KEYS[kind]];
            if (Array.isArray(list)) add(list, () => kind);
        }
    } else if (Array.isArray(data) || (isObject(data) && recordName(data))) {
        const records: unknown[] = Array.isArray(data) ? data : [data];
        // A sparse record takes the kind of the first one in its list that is clear.
        let listKind: EntityType | null = null;
        for (const record of records) {
            listKind = isObject(record) ? detectKind(record) : null;
            if (listKind) break;
        }
        const fallback = listKind ?? openedFrom;
        add(records, row => detectKind(row) ?? fallback);
    } else {
        throw new ImportError('unrecognised');
    }

    if (total === 0) throw new ImportError('empty');
    if (batch.models.length + batch.mcpServers.length + batch.skills.length === 0) throw new ImportError('noNames', String(total));
    return batch;
}
