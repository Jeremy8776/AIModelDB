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
import { isLanguageDomain, MCPServer, Model, Skill } from '../../types';
import { isPlaceholderLicense } from '../../utils/mergeLogic';
import { isVisionOnly } from '../api/utils/domain-utils';
import { commercialUseOf } from '../api/utils/license-utils';
import { nextRetirement } from '../../utils/retirement';

export interface OutputOptions {
    /** compact: short rows. full: rows also carry description, tags and last validation. */
    detail?: 'compact' | 'full';
    /** Model row fields to keep beyond id and name. Empty or absent means all. */
    fields?: string[];
}

export interface LastValidated { at: string; verdict: string }

/** Every field name missingModelFields can report (find_incomplete_models' field values). */
export const MISSING_MODEL_FIELDS = ['provider', 'description', 'license', 'parameters', 'context_window', 'release_date', 'tags'] as const;

/**
 * Field names a model is missing. Close to the app's isModelIncomplete
 * (useModels.ts), with these deliberate differences: name and domain are not
 * listed (every agent-visible record has both), description is listed (agents
 * can fill it), and a placeholder licence ("Unknown", "Open Weights", "other")
 * counts as missing, because it says nothing about the terms. Parameters and
 * context window are expected of every chat-style domain, not only LLM, but a
 * computer vision model filed under VLM (ResNet) has no context window to find.
 */
export function missingModelFields(model: Model): string[] {
    const missing: string[] = [];
    if (!model.provider) missing.push('provider');
    if (!model.description) missing.push('description');
    if (isPlaceholderLicense(model.license)) missing.push('license');
    if (!model.parameters && (isLanguageDomain(model.domain) || model.domain === 'ImageGen')) missing.push('parameters');
    if (!model.context_window && isLanguageDomain(model.domain)
        && !(model.domain === 'VLM' && isVisionOnly(model.name, model.tags))) missing.push('context_window');
    if (!model.release_date && !model.updated_at) missing.push('release_date');
    if (!model.tags || model.tags.length === 0) missing.push('tags');
    return missing;
}

/** Model row fields a user may choose from (id and name are always kept). */
export const MODEL_ROW_FIELDS = [
    'provider', 'domain', 'parameters', 'context_window', 'license', 'downloads', 'release_date', 'retires', 'source', 'url',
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
    const row: Record<string, unknown> = {
        id: s.id, name: s.name, description: short(s.description), version: s.version ?? null,
        downloads: s.downloads ?? null, source: s.source, repository: s.repository?.url ?? null,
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
