/**
 * Compact row shapes the read tools return, and the user's output settings
 * (Settings > Agent Access > Output) that trim them.
 *
 * Invariants:
 * - id and name are always present, whatever fields the user picked, so an
 *   agent can always follow up with get_* or a resource link.
 * - Every key a row can carry is declared in electron/mcp/output-schemas.js;
 *   a test checks the two stay in step.
 */
import { MCPServer, Model, Skill } from '../../types';
import { commercialUseOf } from '../api/utils/license-utils';
import { getRuntimeLabel, getSetupRequirement } from '../../utils/mcpDisplay';
import { isDeprecated, verifiedBy } from '../../utils/mcpStatus';
import { capabilitiesOf } from '../../utils/modelCapabilities';
import { tokenPrices } from '../../utils/priceFormat';
import { nextRetirement } from '../../utils/retirement';
import { skillInstallCommand } from '../../utils/skillInstall';

export interface OutputOptions {
    /** compact: short rows. full: rows also carry description, tags and last validation. */
    detail?: 'compact' | 'full';
    /** Model row fields to keep beyond id and name. Empty or absent means all. */
    fields?: string[];
}

export interface LastValidated { at: string; verdict: string }

/** Model row fields a user may choose from (id and name are always kept). */
export const MODEL_ROW_FIELDS = [
    'provider', 'domain', 'parameters', 'context_window', 'price_usd_per_1m', 'capabilities', 'license', 'downloads', 'release_date', 'retires', 'source', 'url',
    'description', 'tags', 'last_validated',
] as const;

const FULL_ONLY = new Set(['description', 'tags', 'last_validated']);
const SHORT_DESCRIPTION = 300;

const short = (text: string | null | undefined) =>
    (text && text.length > SHORT_DESCRIPTION ? `${text.slice(0, SHORT_DESCRIPTION - 1)}…` : text ?? null);

export function modelRow(m: Model, options: OutputOptions = {}, lastValidated?: LastValidated | null) {
    const all: Record<string, unknown> = {
        id: m.id,
        name: m.name,
        provider: m.provider ?? null,
        domain: m.domain,
        parameters: m.parameters ?? null,
        context_window: m.context_window ?? null,
        price_usd_per_1m: tokenPrices(m),
        capabilities: capabilitiesOf(m), // what a source confirms; a missing one is not known, not absent
        license: m.license ? { name: m.license.name, type: m.license.type, commercial_use: commercialUseOf(m.license) } : null,
        downloads: m.downloads ?? null,
        release_date: m.release_date ?? null,
        retires: nextRetirement(m)?.date ?? null, // the first host to switch it off; get_model names each host
        source: m.source,
        url: m.url ?? null,
        description: short(m.description),
        tags: m.tags ?? [],
        last_validated: lastValidated ?? null,
    };
    const chosen = options.fields && options.fields.length > 0 ? new Set(options.fields) : null;
    const full = options.detail === 'full';
    return Object.fromEntries(Object.entries(all).filter(([key]) => {
        if (key === 'id' || key === 'name') return true;
        if (chosen) return chosen.has(key);
        return full || !FULL_ONLY.has(key);
    }));
}

export function serverRow(s: MCPServer, options: OutputOptions = {}) {
    const runtime = getRuntimeLabel(s);
    const row: Record<string, unknown> = {
        id: s.id, name: s.name, description: short(s.description), version: s.version ?? null,
        downloads: s.downloads ?? null, source: s.source, repository: s.repository?.url ?? null,
        runs: runtime.kind, runtime: runtime.detail || null, setup: getSetupRequirement(s), verified: verifiedBy(s),
        ...(isDeprecated(s) ? { deprecated: true } : {}),
    };
    if (options.detail === 'full') {
        row.license = s.license?.name ?? null;
        row.tags = s.tags ?? [];
    }
    return row;
}

export function skillRow(s: Skill, options: OutputOptions = {}) {
    const row: Record<string, unknown> = {
        id: s.id, name: s.name, type: s.type, origin: s.origin, description: short(s.description), source: s.source,
        install_command: skillInstallCommand(s), updated_at: s.updated_at ?? null,
    };
    if (options.detail === 'full') {
        row.license = s.license?.name ?? null;
        row.tags = s.tags ?? [];
    }
    return row;
}

/** Sanitise settings that arrive over IPC: unknown values fall back to defaults. */
export function readOutputOptions(raw: unknown): OutputOptions {
    if (!raw || typeof raw !== 'object') return {};
    const value = raw as Record<string, unknown>;
    const allowed = new Set<string>(MODEL_ROW_FIELDS);
    return {
        detail: value.detail === 'full' ? 'full' : 'compact',
        fields: Array.isArray(value.fields) ? value.fields.filter((f): f is string => typeof f === 'string' && allowed.has(f)) : [],
    };
}
