/**
 * Validation by agents: get_validation_queue picks records worth checking and
 * says what to check; submit_validation records the agent's verdict.
 *
 * A record's last validation lives in a separate store (ValidationEntry, keyed
 * "<kind>:<id>"), not on the record: the record schemas strip unknown fields
 * on every sync, and a separate store keeps sync and validation independent.
 *
 * Invariants:
 * - Pure functions of their inputs. The caller (the bridge) stores the entry,
 *   applies corrections and raises flags.
 * - Corrections run through the same enrich tools as any agent write, so hand
 *   edits stay protected and the review setting applies.
 * - evidence_url is required for every verdict.
 */
import { z } from 'zod';
import { MCPServer, Model, Skill } from '../../types';
import { httpUrl, parseArgs } from './agentWrites';
import { missingModelFields } from './agentRows';
import { isPlaceholderLicense } from '../../utils/mergeLogic';
import { commercialUseOf } from '../api/utils/license-utils';

export type RecordKind = 'model' | 'mcp_server' | 'skill';
export type Verdict = 'confirmed' | 'corrected' | 'flagged';

export interface ValidationEntry {
    key: string;
    kind: RecordKind;
    id: string;
    name: string;
    verdict: Verdict;
    at: string;
    client?: string;
    notes?: string;
    evidence_url: string;
    /** For flags: set once the user kept or removed the record. */
    resolved?: boolean;
}

export type ValidationMap = ReadonlyMap<string, ValidationEntry>;

export const validationKey = (kind: RecordKind, id: string) => `${kind}:${id}`;

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_STALE_DAYS = 180;
const MAX_QUEUE = 100;

/** Reasons a record is in the queue, and their weight in the ranking. */
const WEIGHTS = { flagged: 6, conflict: 5, gaps: 2, stale: 3, never_validated: 1 } as const;
type Reason = keyof typeof WEIGHTS;

interface Candidate {
    kind: RecordKind;
    id: string;
    name: string;
    /** Where the facts can be checked, if the record knows. */
    url: string | null;
    popularity: number;
    reasons: Reason[];
    checks: string[];
}

const COMMERCIAL_OK_TYPES = new Set(['OSI', 'Copyleft']);

function licenceChecks(licence: Model['license'] | undefined): string[] {
    if (!licence || isPlaceholderLicense(licence)) return [];
    const checks: string[] = [];
    if (COMMERCIAL_OK_TYPES.has(licence.type) && licence.commercial_use === false) {
        checks.push(`license: "${licence.name}" is typed ${licence.type} but marked no commercial use. Confirm which is right.`);
    }
    if (licence.type === 'Non-Commercial' && licence.commercial_use === true) {
        checks.push(`license: "${licence.name}" is typed Non-Commercial but marked commercial use allowed. Confirm which is right.`);
    }
    return checks;
}

function futureDateCheck(field: string, value: string | null | undefined, now: number): string[] {
    if (!value) return [];
    const time = Date.parse(value);
    return Number.isFinite(time) && time > now + DAY_MS ? [`${field}: ${value} is in the future. Check the real date.`] : [];
}

function modelCandidate(m: Model, now: number): Candidate {
    const reasons: Reason[] = [];
    const missing = missingModelFields(m);
    const conflicts = [...licenceChecks(m.license), ...futureDateCheck('release_date', m.release_date, now)];
    const checks: string[] = [...conflicts];
    if (missing.length > 0) {
        reasons.push('gaps');
        checks.push(`missing: ${missing.join(', ')}. Fill what a primary source states.`);
    }
    if (conflicts.length > 0) reasons.push('conflict');
    if (m.isNSFWFlagged) {
        reasons.push('flagged');
        checks.push('flagged NSFW in this app. Confirm the flag is right.');
    }
    if (m.license?.name && !isPlaceholderLicense(m.license) && conflicts.length === 0) {
        const commercial = commercialUseOf(m.license);
        checks.push(`license: confirm "${m.license.name}" (${m.license.type}, commercial use ${commercial === null ? 'not known' : commercial ? 'yes' : 'no'}).`);
    }
    return { kind: 'model', id: m.id, name: m.name, url: m.url || m.repo || null, popularity: m.downloads ?? 0, reasons, checks };
}

function serverCandidate(s: MCPServer): Candidate {
    const missing = [
        !s.description && 'description',
        !s.repository?.url && 'repository_url',
        isPlaceholderLicense(s.license) && 'license',
        !s.version && 'version',
    ].filter((f): f is string => Boolean(f));
    const conflicts = licenceChecks(s.license);
    const reasons: Reason[] = [];
    const checks = [...conflicts];
    if (missing.length > 0) { reasons.push('gaps'); checks.push(`missing: ${missing.join(', ')}.`); }
    if (conflicts.length > 0) reasons.push('conflict');
    if (s.repository?.url) checks.push(`repository: confirm ${s.repository.url} is this server's real source.`);
    return { kind: 'mcp_server', id: s.id, name: s.name, url: s.repository?.url || s.websiteUrl || null, popularity: s.downloads ?? 0, reasons, checks };
}

function skillCandidate(s: Skill): Candidate {
    const missing = [
        !s.description && 'description',
        isPlaceholderLicense(s.license) && 'license',
        !s.install_command && 'install_command',
    ].filter((f): f is string => Boolean(f));
    const conflicts = licenceChecks(s.license);
    const reasons: Reason[] = [];
    const checks = [...conflicts];
    if (missing.length > 0) { reasons.push('gaps'); checks.push(`missing: ${missing.join(', ')}.`); }
    if (conflicts.length > 0) reasons.push('conflict');
    const repo = s.source_repo ? `https://github.com/${s.source_repo.owner}/${s.source_repo.repo}` : null;
    return { kind: 'skill', id: s.id, name: s.name, url: repo, popularity: 0, reasons, checks };
}

const QueueInput = z.object({
    kind: z.enum(['model', 'mcp_server', 'skill']).default('model'),
    reason: z.enum(['gaps', 'conflict', 'stale', 'flagged', 'never_validated']).optional(),
    stale_days: z.number().int().min(1).max(3650).default(DEFAULT_STALE_DAYS),
    limit: z.number().int().min(1).max(MAX_QUEUE).default(20),
    offset: z.number().int().min(0).default(0),
});

export interface QueueData {
    models: Model[];
    servers: MCPServer[];
    skills: Skill[];
    validations: ValidationMap;
}

export function getValidationQueue(data: QueueData, args: unknown, now = Date.now()) {
    const input = parseArgs(QueueInput, args ?? {});
    const staleMs = input.stale_days * DAY_MS;
    const base: Candidate[] = input.kind === 'model' ? data.models.map(m => modelCandidate(m, now))
        : input.kind === 'mcp_server' ? data.servers.map(serverCandidate)
            : data.skills.map(skillCandidate);

    const ranked = base.map(candidate => {
        const last = data.validations.get(validationKey(candidate.kind, candidate.id));
        const reasons = [...candidate.reasons];
        if (!last) reasons.push('never_validated');
        else if (last.verdict === 'flagged' && !last.resolved && !reasons.includes('flagged')) reasons.push('flagged');
        else if (now - Date.parse(last.at) > staleMs) reasons.push('stale');
        const score = reasons.reduce((sum, r) => sum + WEIGHTS[r], 0);
        return { candidate, reasons, last, score };
    })
        .filter(row => (input.reason ? row.reasons.includes(input.reason) : row.reasons.length > 0))
        .sort((a, b) => b.score - a.score || b.candidate.popularity - a.candidate.popularity);

    const pageRows = ranked.slice(input.offset, input.offset + input.limit);
    return {
        kind: input.kind,
        // Echoed so a view's "Load more" asks for the same filter.
        reason: input.reason ?? null,
        stale_days: input.stale_days,
        total: ranked.length,
        offset: input.offset,
        limit: input.limit,
        items: pageRows.map(({ candidate, reasons, last, score }) => ({
            kind: candidate.kind,
            id: candidate.id,
            name: candidate.name,
            url: candidate.url,
            score,
            reasons,
            checks: candidate.checks.length > 0 ? candidate.checks : ['Confirm the core facts against the official page.'],
            last_validated: last ? { at: last.at, verdict: last.verdict } : null,
        })),
        how_to_submit: 'Call submit_validation with kind, id, verdict (confirmed | corrected | flagged) and evidence_url. For corrected, pass corrections in the enrich tool\'s fields shape.',
    };
}

const SubmitInput = z.object({
    kind: z.enum(['model', 'mcp_server', 'skill']),
    id: z.string().min(1),
    verdict: z.enum(['confirmed', 'corrected', 'flagged']),
    corrections: z.record(z.string(), z.unknown()).optional(),
    notes: z.string().trim().max(2000).optional(),
    evidence_url: httpUrl,
}).superRefine((value, ctx) => {
    if (value.verdict === 'corrected' && (!value.corrections || Object.keys(value.corrections).length === 0)) {
        ctx.addIssue({ code: 'custom', path: ['corrections'], message: 'Required when verdict is corrected' });
    }
    if (value.verdict !== 'corrected' && value.corrections && Object.keys(value.corrections).length > 0) {
        ctx.addIssue({ code: 'custom', path: ['corrections'], message: 'Only allowed when verdict is corrected' });
    }
    if (value.verdict === 'flagged' && !value.notes) {
        ctx.addIssue({ code: 'custom', path: ['notes'], message: 'Say what is wrong when verdict is flagged' });
    }
});

export type SubmitValidation = z.infer<typeof SubmitInput>;

/** The enrich tool that applies corrections for each kind. */
export const ENRICH_TOOL: Record<RecordKind, string> = { model: 'enrich_model', mcp_server: 'enrich_mcp_server', skill: 'enrich_skill' };

export function parseSubmitValidation(args: unknown): SubmitValidation {
    return parseArgs(SubmitInput, args);
}

export function findRecordName(data: Omit<QueueData, 'validations'>, kind: RecordKind, id: string): string {
    const list: { id: string; name: string }[] = kind === 'model' ? data.models : kind === 'mcp_server' ? data.servers : data.skills;
    const found = list.find(item => item.id === id);
    if (!found) {
        const tool = kind === 'model' ? 'search_models' : kind === 'mcp_server' ? 'search_mcp_servers' : 'search_skills';
        throw new Error(`No ${kind.replace('_', ' ')} with id "${id}". Use ${tool} to find the id.`);
    }
    return found.name;
}

export function buildValidationEntry(input: SubmitValidation, name: string, client: string | undefined, now = new Date()): ValidationEntry {
    return {
        key: validationKey(input.kind, input.id),
        kind: input.kind,
        id: input.id,
        name,
        verdict: input.verdict,
        at: now.toISOString(),
        client,
        notes: input.notes,
        evidence_url: input.evidence_url,
        resolved: input.verdict === 'flagged' ? false : undefined,
    };
}
