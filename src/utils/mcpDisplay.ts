import type { TFunction } from 'i18next';
import { MCPServer } from '../types';

/**
 * How a user actually runs an MCP server. Folds package + remote metadata
 * into a single Local/Remote split with a friendly runtime/protocol detail.
 *
 * Local takes precedence when both are present — the install is the action
 * the user takes; remote endpoints are implementation detail of the package.
 */
export type RuntimeKind = 'local' | 'remote' | 'unknown';

export interface RuntimeLabel {
    kind: RuntimeKind;
    detail: string; // 'node' | 'python' | 'docker' | 'HTTP' | 'SSE' | ...
}

const RUNTIME_HINT_FROM_REGISTRY: Record<string, string> = {
    npm: 'node',
    pypi: 'python',
    oci: 'docker',
    nuget: '.NET',
    cargo: 'rust',
    mcpb: 'bundle',
};

const REMOTE_PROTOCOL_LABEL: Record<string, string> = {
    'stdio': 'stdio',
    'sse': 'SSE',
    'streamable-http': 'HTTP',
    'websocket': 'WebSocket',
};

export function getRuntimeLabel(server: MCPServer): RuntimeLabel {
    const pkg = server.packages?.[0];
    if (pkg) {
        const detail = pkg.runtimeHint
            || RUNTIME_HINT_FROM_REGISTRY[pkg.registryType]
            || 'package';
        return { kind: 'local', detail };
    }
    const remote = server.remotes?.[0];
    if (remote) {
        const detail = REMOTE_PROTOCOL_LABEL[remote.type] || remote.type;
        return { kind: 'remote', detail };
    }
    return { kind: 'unknown', detail: '' };
}

/** Every transport on the record: of its endpoints and of its packages. */
export const transportsOf = (server: MCPServer): string[] => [
    ...(server.remotes || []).map(remote => remote.type),
    ...(server.packages || []).flatMap(pkg => (pkg.transport?.type ? [pkg.transport.type] : [])),
];

/**
 * Whether the user has to plug anything in before this server will run.
 * "none" means that it has an install or an endpoint and lists no keys. Without either,
 * nothing is known about its setup: "unknown".
 * Required > optional > none. Folds env vars (local packages) and headers
 * (remote endpoints) together because both are "stuff the user must supply".
 */
export type SetupRequirement = 'required' | 'optional' | 'none' | 'unknown';

export function getSetupRequirement(server: MCPServer): SetupRequirement {
    const envVars = (server.packages || []).flatMap(p => p.environmentVariables || []);
    const headers = (server.remotes || []).flatMap(r => r.headers || []);

    if (envVars.some(v => v.isRequired) || headers.some(h => h.isRequired)) return 'required';
    if (envVars.length > 0 || headers.length > 0) return 'optional';
    return server.packages?.length || server.remotes?.length ? 'none' : 'unknown';
}

/**
 * Human-readable tooltip listing the env vars / headers behind a Setup badge.
 * Empty string when nothing is needed.
 */
export function getSetupTooltip(t: TFunction, server: MCPServer): string {
    const envVars = (server.packages || []).flatMap(p => p.environmentVariables || []);
    const headers = (server.remotes || []).flatMap(r => r.headers || []);

    const nameOf = ({ name, isRequired }: { name: string; isRequired?: boolean }) =>
        isRequired ? name : t('mcpRow.optionalName', { defaultValue: '{{name}} (optional)', name });
    const parts: string[] = [];
    if (envVars.length) {
        parts.push(t('mcpRow.envVars', { defaultValue: 'Env vars: {{names}}', names: envVars.map(nameOf).join(', ') }));
    }
    if (headers.length) {
        parts.push(t('mcpRow.headers', { defaultValue: 'Headers: {{names}}', names: headers.map(nameOf).join(', ') }));
    }
    return parts.join(' · ');
}

// Sort weights — used by table column sort to produce a stable ordering.
export const RUNTIME_SORT_WEIGHT: Record<RuntimeKind, number> = {
    local: 0,
    remote: 1,
    unknown: 2,
};

export const SETUP_SORT_WEIGHT: Record<SetupRequirement, number> = {
    none: 0,
    optional: 1,
    required: 2,
    unknown: 3,
};
