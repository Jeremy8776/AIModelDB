/**
 * Goose extensions fetcher.
 *
 * Source: documentation/static/servers.json in github.com/block/goose, the
 * list behind Goose's extensions directory (public, no key).
 * Shape: [{ id, name, description, command, link, installation_notes,
 *          is_builtin, endorsed, environmentVariables: [{ name, required }] }].
 *
 * Each entry becomes a Skill of type "plugin" for the `goose` runtime. The
 * launch command goes in `install_command`. Required environment variables are
 * listed by name only in `requires.api_keys`. No values are ever read.
 */

import { Skill } from '../../../../types';
import { UNKNOWN_LICENSE } from '../../utils/license-utils';
import { fetchSourceJson } from '../../utils/source-http';
import { requireList } from '../../utils/source-result';

export const GOOSE_SERVERS_URL = 'https://raw.githubusercontent.com/block/goose/main/documentation/static/servers.json';
const SOURCE_KEY = 'goose-extensions';

export interface GooseExtension {
    id: string;
    name?: string;
    description?: string | null;
    command?: string | null;
    url?: string | null;
    link?: string | null;
    installation_notes?: string | null;
    is_builtin?: boolean;
    endorsed?: boolean;
    environmentVariables?: Array<{ name: string; description?: string; required?: boolean }>;
}

export function mapGooseExtension(raw: GooseExtension): Skill {
    const requiredKeys = (raw.environmentVariables || []).filter(v => v?.name && v.required !== false).map(v => v.name);
    const tags = ['goose', 'extension'];
    if (raw.is_builtin) tags.push('built-in');
    if (raw.endorsed) tags.push('endorsed');

    return {
        id: `block/goose/${raw.id}`.toLowerCase(),
        name: raw.name || raw.id,
        description: raw.description ?? null,
        type: 'plugin',
        origin: 'community-curated',
        family: SOURCE_KEY,
        triggers: undefined,
        capabilities: undefined,
        requires: { runtimes: ['goose'], api_keys: requiredKeys.length ? requiredKeys : undefined },
        install_command: raw.command || null,
        source: SOURCE_KEY,
        source_repo: { owner: 'block', repo: 'goose', path: 'documentation/static/servers.json' },
        redistributable: 'metadata-only',
        license: UNKNOWN_LICENSE,
        tags,
        updated_at: null,
        isFavorite: false,
        editedFields: [],
        _meta: {
            [SOURCE_KEY]: {
                link: raw.link,
                url: raw.url,
                installation_notes: raw.installation_notes,
                is_builtin: raw.is_builtin,
                endorsed: raw.endorsed,
            },
        },
    };
}

export async function fetchGooseExtensions(options: { abortSignal?: AbortSignal } = {}): Promise<Skill[]> {
    const data = await fetchSourceJson<unknown>(GOOSE_SERVERS_URL, { signal: options.abortSignal });
    return requireList<GooseExtension>(data, 'The Goose extension list').filter(e => e?.id).map(mapGooseExtension);
}
